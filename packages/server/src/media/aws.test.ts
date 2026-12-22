import type { CreateJobCommand } from '@aws-sdk/client-mediaconvert';
import { describe, expect, it } from 'vitest';
import { createS3Storage } from '../storage/s3';
import { assertKey, partBytes, partCount, PART_SIZE } from '../storage/types';
import { createMediaConvertTranscoder } from './transcoder';

/** Tested with fakes: this shows what we would ask AWS, not that AWS accepts it. */
describe('MediaConvert', () => {
  const asked: CreateJobCommand[] = [];
  let status = 'PROGRESSING';
  const transcoder = createMediaConvertTranscoder({
    region: 'ap-south-1',
    bucket: 'videos',
    roleArn: 'arn:aws:iam::000000000000:role/convert',
    client: {
      send: async (command: { input: { Id?: string } }) => {
        if (command.input.Id) return { Job: { Status: status } };
        asked.push(command as unknown as CreateJobCommand);
        return { Job: { Id: 'job-1' } };
      },
    } as never,
  });
  const input = { id: 'asset-1', sourceKey: 'originals/p/0', outputPrefix: 'media/p/0/' };

  it('asks for sizes up to the original, in the same shape, once for each id', async () => {
    expect(await transcoder.start({ ...input, width: 1080, height: 1920 })).toBe('job-1');
    await transcoder.start({ ...input, width: 640, height: 360 });
    const sizes = asked.map((job) =>
      job.input.Settings!.OutputGroups![0]!.Outputs!.map(({ VideoDescription: video }) => [
        video!.Width,
        video!.Height,
      ]),
    );
    expect(sizes).toEqual([
      [
        [360, 640],
        [540, 960],
        [720, 1280],
      ],
      [[640, 360]],
    ]);
    expect(asked[0]!.input.ClientRequestToken).toBe('asset-1');
    expect(asked[0]!.input.Settings!.Inputs![0]!.FileInput).toBe('s3://videos/originals/p/0');
    expect(
      asked[0]!.input.Settings!.OutputGroups![0]!.OutputGroupSettings!.HlsGroupSettings!
        .Destination,
    ).toBe('s3://videos/media/p/0/index');
  });
  it('reads how a job is going', async () => {
    expect(await transcoder.status('job-1')).toBe('running');
    status = 'COMPLETE';
    expect(await transcoder.status('job-1')).toBe('done');
    status = 'ERROR';
    expect(await transcoder.status('job-1')).toBe('failed');
  });
});

describe('S3', () => {
  const storage = createS3Storage({
    region: 'ap-south-1',
    bucket: 'videos',
    publicBaseUrl: 'https://cdn.example.com',
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  });
  it('signs an address for one part of one size, for an hour', async () => {
    const url = new URL(
      await storage.partUrl({ key: 'originals/p/0', uploadId: 'upload-1' }, 2, 1234),
    );
    expect(url.pathname).toContain('originals/p/0');
    const query = Object.fromEntries(url.searchParams);
    expect(query).toMatchObject({
      partNumber: '2',
      uploadId: 'upload-1',
      'X-Amz-Expires': '3600',
      'X-Amz-SignedHeaders': 'content-length;host',
    });
  });
  it('never gives a public address for an original', () => {
    expect(storage.publicUrl('media/p/0/index.m3u8')).toBe(
      'https://cdn.example.com/media/p/0/index.m3u8',
    );
    expect(() => storage.publicUrl('originals/p/0')).toThrow();
  });
});

describe('keys and parts', () => {
  it('splits files so that every byte is in one part', () => {
    for (const size of [1, PART_SIZE - 1, PART_SIZE, PART_SIZE + 1, PART_SIZE * 5 + 3]) {
      const parts = Array.from({ length: partCount(size) }, (_, i) => partBytes(size, i + 1));
      expect(parts.reduce((sum, bytes) => sum + bytes, 0)).toBe(size);
      expect(Math.min(...parts)).toBeGreaterThan(0);
    }
  });
  it('refuses keys that could reach other files', () => {
    for (const key of ['', '/', 'media', '../x/y', 'media/../../x', 'media//x', 'C:/x/y'])
      expect(() => assertKey(key)).toThrow();
    expect(() => assertKey('media/0190-ab/0/part-001.ts')).not.toThrow();
  });
});
