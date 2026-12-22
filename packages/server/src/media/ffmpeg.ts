import { spawn } from 'node:child_process';
import { open } from 'node:fs/promises';
import { HASH_HEIGHT, HASH_WIDTH, hashFrames, MAX_SECONDS } from '@investinder/core';

const TIMEOUT_MS = 10 * 60_000;
/** Reading stops soon after the longest allowed clip, so a huge file cannot keep a worker busy. */
const READ_SECONDS = MAX_SECONDS + 10;

/** Runs a tool without a shell. Rejects on a non-zero exit, and never puts its output in logs. */
export function run(tool: 'ffmpeg' | 'ffprobe', args: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, { stdio: ['ignore', 'pipe', 'ignore'], timeout: TIMEOUT_MS });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(Buffer.concat(chunks))
        : reject(new Error(`${tool} exited with ${code}`)),
    );
  });
}

type Kind = 'video' | 'jpeg' | 'png' | 'webp';

/** Looks at the first bytes. The name and the type sent by the app prove nothing. */
export async function sniff(path: string): Promise<Kind | null> {
  const file = await open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(12), 0, 12, 0);
    if (bytesRead < 12) return null;
    if (buffer.toString('latin1', 4, 8) === 'ftyp') return 'video';
    if (buffer.readUIntBE(0, 3) === 0xffd8ff) return 'jpeg';
    if (buffer.readUInt32BE(0) === 0x89504e47) return 'png';
    if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP')
      return 'webp';
    return null;
  } finally {
    await file.close();
  }
}

/**
 * Names the reader instead of letting FFmpeg guess. Some formats, such as playlists, can point at
 * other files and addresses, and a renamed one must never be opened.
 */
const input = (kind: Kind, path: string): string[] => [
  '-protocol_whitelist',
  'file',
  '-f',
  kind === 'video' ? 'mov' : `${kind}_pipe`,
  '-i',
  path,
];

export interface Inspected {
  seconds: number | null;
  width: number;
  height: number;
  hashes: Uint8Array[];
}

const quiet = ['-v', 'error', '-nostdin', '-y'];

async function size(kind: Kind, path: string) {
  const text = await run('ffprobe', [
    ...['-v', 'error', '-select_streams', 'v:0', '-of', 'json', '-show_entries'],
    'stream=width,height:stream_side_data=rotation:format=duration',
    ...input(kind, path),
  ]);
  const found = JSON.parse(text.toString('utf8')) as {
    streams?: { width?: number; height?: number; side_data_list?: { rotation?: number }[] }[];
    format?: { duration?: string };
  };
  const stream = found.streams?.[0];
  if (!stream?.width || !stream.height) return null;
  const turned =
    Math.abs(stream.side_data_list?.find((data) => data.rotation)?.rotation ?? 0) % 180;
  const [width, height] =
    turned === 90 ? [stream.height, stream.width] : [stream.width, stream.height];
  return { width, height, seconds: Number(found.format?.duration ?? NaN) };
}

/** Everything the server needs to know about a file, or null if it is not what it should be. */
export async function inspect(
  path: string,
  expected: 'video' | 'photo',
): Promise<Inspected | null> {
  const kind = await sniff(path);
  if (!kind || (kind === 'video') !== (expected === 'video')) return null;
  // A file that cannot be read is not a video or photo. Tools that are missing are our problem.
  const failed = (error: Error & { code?: string }) => {
    if (error.code) throw error;
    return null;
  };
  const found = await size(kind, path).catch(failed);
  if (!found) return null;
  const frames = await run('ffmpeg', [
    ...quiet,
    ...input(kind, path),
    ...['-map', '0:v:0', '-t', String(READ_SECONDS)],
    ...[
      '-vf',
      `${kind === 'video' ? 'fps=1,' : ''}scale=${HASH_WIDTH}:${HASH_HEIGHT}:flags=area,format=gray`,
    ],
    ...(kind === 'video' ? [] : ['-frames:v', '1']),
    ...['-f', 'rawvideo', 'pipe:1'],
  ]).catch(failed);
  const hashes = frames ? hashFrames(frames) : [];
  if (hashes.length === 0) return null;
  if (kind !== 'video') return { ...found, seconds: null, hashes };
  // The header says how long a clip is, and a header can lie. The decoded frames cannot: one a
  // second was counted above, so a large difference means the header is wrong.
  const honest = Math.abs(found.seconds - hashes.length) <= 2;
  return { ...found, seconds: honest ? found.seconds : hashes.length, hashes };
}

/** Pictures are written again from scratch, which also drops the place where they were taken. */
export async function writePicture(
  source: string,
  target: string,
  options: { from: 'video' | 'photo'; maxWidth: number },
): Promise<void> {
  const kind = options.from === 'video' ? 'video' : await sniff(source);
  if (!kind) throw new Error('Not a picture');
  await run('ffmpeg', [
    ...quiet,
    ...input(kind, source),
    ...['-map', '0:v:0', '-map_metadata', '-1', '-frames:v', '1'],
    ...['-vf', `scale='min(${options.maxWidth},iw)':-2`, '-q:v', '4', '-f', 'mjpeg', target],
  ]);
}

/** One 720p HLS version. MediaConvert makes several in production. */
export async function writeHls(source: string, folder: string): Promise<void> {
  await run('ffmpeg', [
    ...quiet,
    ...input('video', source),
    ...['-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1'],
    ...[
      '-vf',
      "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)',format=yuv420p",
    ],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-threads', '2'],
    ...['-force_key_frames', 'expr:gte(t,n_forced*2)', '-c:a', 'aac', '-b:a', '128k', '-ac', '2'],
    ...['-f', 'hls', '-hls_time', '2', '-hls_playlist_type', 'vod'],
    ...['-hls_segment_filename', `${folder}/part-%03d.ts`, `${folder}/index.m3u8`],
  ]);
}
