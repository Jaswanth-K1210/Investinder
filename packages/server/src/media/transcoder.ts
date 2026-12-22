import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CreateJobCommand,
  GetJobCommand,
  MediaConvertClient,
  type Output,
} from '@aws-sdk/client-mediaconvert';
import type { Storage } from '../storage/types';
import { writeHls } from './ffmpeg';

export interface TranscodeInput {
  /** Same id for the same file, so starting twice does not pay twice. */
  id: string;
  sourceKey: string;
  /** Ends with a slash. The playlist is written there as index.m3u8. */
  outputPrefix: string;
  width: number;
  height: number;
}
export type TranscodeStatus = 'running' | 'done' | 'failed';
export interface Transcoder {
  start(input: TranscodeInput): Promise<string>;
  status(reference: string): Promise<TranscodeStatus>;
}

/** Stand-in for MediaConvert that runs FFmpeg here. */
export function createLocalTranscoder(storage: Storage): Transcoder {
  return {
    async start({ sourceKey, outputPrefix }) {
      const folder = await mkdtemp(join(tmpdir(), 'investinder-hls-'));
      const out = await mkdtemp(join(tmpdir(), 'investinder-out-'));
      try {
        const source = join(folder, 'source');
        await storage.download(sourceKey, source);
        await writeHls(source, out.replaceAll('\\', '/'));
        for (const name of await readdir(out))
          await storage.put(
            `${outputPrefix}${name}`,
            join(out, name),
            name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
          );
      } finally {
        await rm(folder, { recursive: true, force: true });
        await rm(out, { recursive: true, force: true });
      }
      return 'local';
    },
    status: async () => 'done',
  };
}

const RENDITIONS = [
  { side: 360, bitrate: 700_000 },
  { side: 540, bitrate: 1_600_000 },
  { side: 720, bitrate: 3_000_000 },
];

export function createMediaConvertTranscoder(options: {
  region: string;
  bucket: string;
  /** The role MediaConvert uses to read originals and write outputs. */
  roleArn: string;
  client?: Pick<MediaConvertClient, 'send'>;
}): Transcoder {
  const client = options.client ?? new MediaConvertClient({ region: options.region });
  const even = (value: number): number => Math.round(value / 2) * 2;
  return {
    async start({ id, sourceKey, outputPrefix, width, height }) {
      const short = Math.min(width, height);
      // Never larger than the original, but always at least one version.
      const sizes = RENDITIONS.filter((item, index) => index === 0 || item.side <= short);
      const outputs: Output[] = sizes.map(({ side, bitrate }) => {
        const scale = Math.min(1, side / short);
        return {
          NameModifier: `-${side}`,
          ContainerSettings: { Container: 'M3U8' },
          VideoDescription: {
            Width: even(width * scale),
            Height: even(height * scale),
            CodecSettings: {
              Codec: 'H_264',
              H264Settings: {
                RateControlMode: 'QVBR',
                MaxBitrate: bitrate,
                GopSize: 2,
                GopSizeUnits: 'SECONDS',
                SceneChangeDetect: 'TRANSITION_DETECTION',
              },
            },
          },
          AudioDescriptions: [
            {
              CodecSettings: {
                Codec: 'AAC',
                AacSettings: { Bitrate: 96_000, CodingMode: 'CODING_MODE_2_0', SampleRate: 48_000 },
              },
            },
          ],
        };
      });
      const { Job } = await client.send(
        new CreateJobCommand({
          ClientRequestToken: id,
          Role: options.roleArn,
          Settings: {
            TimecodeConfig: { Source: 'ZEROBASED' },
            Inputs: [
              {
                FileInput: `s3://${options.bucket}/${sourceKey}`,
                VideoSelector: { Rotate: 'AUTO' },
                AudioSelectors: { 'Audio Selector 1': { DefaultSelection: 'DEFAULT' } },
                TimecodeSource: 'ZEROBASED',
              },
            ],
            OutputGroups: [
              {
                Name: 'HLS',
                OutputGroupSettings: {
                  Type: 'HLS_GROUP_SETTINGS',
                  HlsGroupSettings: {
                    Destination: `s3://${options.bucket}/${outputPrefix}index`,
                    SegmentLength: 2,
                    MinSegmentLength: 0,
                  },
                },
                Outputs: outputs,
              },
            ],
          },
        }),
      );
      return Job!.Id!;
    },
    async status(reference) {
      const { Job } = await client.send(new GetJobCommand({ Id: reference }));
      if (Job?.Status === 'COMPLETE') return 'done';
      return Job?.Status === 'ERROR' || Job?.Status === 'CANCELED' ? 'failed' : 'running';
    },
  };
}
