import { describe, expect, it } from 'vitest';
import { distance, HASH_HEIGHT, HASH_WIDTH, hashFrames, isDuplicate } from './index';

/** Repeatable noise, so a failure can be reproduced. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}
function clip(seed: number, frames: number): Uint8Array {
  const next = random(seed);
  return Uint8Array.from({ length: frames * HASH_WIDTH * HASH_HEIGHT }, () =>
    Math.floor(next() * 256),
  );
}
const encodeAgain = (pixels: Uint8Array, seed: number): Uint8Array => {
  const next = random(seed);
  return pixels.map((value) => Math.max(0, Math.min(255, value * 0.94 + 6 + (next() - 0.5) * 8)));
};
const frameBytes = HASH_WIDTH * HASH_HEIGHT;

describe('duplicates', () => {
  const original = clip(1, 40);
  it('finds the same clip, also after re-encoding', () => {
    expect(isDuplicate(hashFrames(original), hashFrames(original))).toBe(true);
    expect(isDuplicate(hashFrames(original), hashFrames(encodeAgain(original, 9)))).toBe(true);
  });
  it('finds a copy with the first 3 seconds or the end cut off, in either order', () => {
    const trimmed = encodeAgain(original.slice(3 * frameBytes, 35 * frameBytes), 5);
    expect(isDuplicate(hashFrames(original), hashFrames(trimmed))).toBe(true);
    expect(isDuplicate(hashFrames(trimmed), hashFrames(original))).toBe(true);
  });
  it('does not flag different clips, or ones that share only a short intro', () => {
    expect(isDuplicate(hashFrames(original), hashFrames(clip(2, 40)))).toBe(false);
    const sharedIntro = clip(3, 40);
    sharedIntro.set(original.slice(0, 6 * frameBytes));
    expect(isDuplicate(hashFrames(original), hashFrames(sharedIntro))).toBe(false);
  });
  it('never flags blank footage, because it proves nothing', () => {
    const blank = new Uint8Array(40 * frameBytes).fill(20);
    expect(isDuplicate(hashFrames(blank), hashFrames(blank))).toBe(false);
  });
  it('compares photos with photos only', () => {
    const photo = hashFrames(clip(7, 1));
    expect(isDuplicate(photo, hashFrames(encodeAgain(clip(7, 1), 4)))).toBe(true);
    expect(isDuplicate(photo, hashFrames(clip(8, 1)))).toBe(false);
    expect(isDuplicate(photo, hashFrames(clip(7, 30)))).toBe(false);
    expect(isDuplicate([], [])).toBe(false);
  });
  it('measures distance in bits', () => {
    expect(distance(new Uint8Array(32), new Uint8Array(32).fill(255))).toBe(256);
  });
});
