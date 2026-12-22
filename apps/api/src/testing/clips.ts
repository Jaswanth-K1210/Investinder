import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const folder = join(import.meta.dirname, '../../node_modules/.cache/clips');

/** Real files made by FFmpeg once and kept, because making them takes longer than testing them. */
function make(name: string, args: string[]): Buffer {
  const path = join(folder, name);
  if (!existsSync(path)) {
    mkdirSync(folder, { recursive: true });
    const partial = join(folder, `${process.pid}-${name}`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, partial], { stdio: 'pipe' });
    renameSync(partial, path);
  }
  return readFileSync(path);
}
const encode = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-g', '24'];

/** Busy, moving pictures, so that frames have detail to compare. Each seed looks different. */
export const clip = (seconds: number, seed = 1): Buffer =>
  make(`clip-${seconds}-${seed}.mp4`, [
    ...['-f', 'lavfi', '-i'],
    `life=s=36x64:r=6:seed=${seed}:ratio=0.35:mold=8,scale=360:640:flags=neighbor,trim=duration=${seconds}`,
    ...['-f', 'lavfi', '-i', `sine=frequency=300:duration=${seconds}`],
    ...encode,
    ...['-c:a', 'aac', '-t', String(seconds)],
  ]);

/** The same clip saved again: smaller, other quality, other colours, another frame rate. */
export function reencoded(seconds: number, seed = 1): Buffer {
  clip(seconds, seed);
  return make(`again-${seconds}-${seed}.mov`, [
    ...['-i', join(folder, `clip-${seconds}-${seed}.mp4`)],
    ...['-vf', 'scale=270:480,eq=brightness=0.05:saturation=1.3', '-r', '10', '-crf', '32'],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-an'],
  ]);
}
/** Carries a comment, standing in for the place and phone details in a real photo. */
export function photo(seed = 1): Buffer {
  const file = make(`photo-${seed}.jpg`, [
    ...[
      '-f',
      'lavfi',
      '-i',
      `life=s=32x24:r=1:seed=${seed}:ratio=0.4,scale=1600:1200:flags=neighbor`,
    ],
    ...['-frames:v', '1', '-q:v', '3'],
  ]);
  const note = Buffer.from('home address');
  const header = Buffer.from([0xff, 0xfe, 0, note.length + 2]);
  return Buffer.concat([file.subarray(0, 2), header, note, file.subarray(2)]);
}

/** Writes another length into every header of an mp4, leaving the pictures alone. */
export function withFalseLength(file: Buffer, seconds: number): Buffer {
  const forged = Buffer.from(file);
  for (const [box, scaleAt] of [
    ['mvhd', 16],
    ['mdhd', 16],
  ] as const) {
    let at = forged.indexOf(box);
    while (at !== -1) {
      const scale = forged.readUInt32BE(at + scaleAt);
      forged.writeUInt32BE(scale * seconds, at + scaleAt + 4);
      at = forged.indexOf(box, at + 4);
    }
  }
  return forged;
}
