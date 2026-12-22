/**
 * Duplicate detection by perceptual hash. One frame a second is reduced to a 17 by 16 grey image,
 * and each bit says whether a pixel is brighter than its right neighbour. Re-encoding, resizing and
 * recolouring barely change that. Different footage does.
 */
export const HASH_WIDTH = 17;
export const HASH_HEIGHT = 16;
export const HASH_BYTES = ((HASH_WIDTH - 1) * HASH_HEIGHT) / 8;

/** Bits that may differ between two copies of one frame, out of 256. */
const SAME_FRAME_BITS = 24;
/** Share of compared frames that must match. */
const SAME_CLIP_SHARE = 0.85;
/** A trimmed copy can start a little later than the original. */
const MAX_SHIFT = 5;
/** Neighbouring pixels closer than this count as equal, so noise on a flat wall is not detail. */
const MIN_STEP = 4;
/** Frames with fewer raised bits than this are nearly blank and prove nothing. */
const MIN_DETAIL_BITS = 12;

/** `grey` holds one byte per pixel, frames one after another. */
export function hashFrames(grey: Uint8Array): Uint8Array[] {
  const frameSize = HASH_WIDTH * HASH_HEIGHT;
  const hashes: Uint8Array[] = [];
  for (let start = 0; start + frameSize <= grey.length; start += frameSize) {
    const hash = new Uint8Array(HASH_BYTES);
    for (let y = 0; y < HASH_HEIGHT; y += 1) {
      for (let x = 0; x < HASH_WIDTH - 1; x += 1) {
        const pixel = start + y * HASH_WIDTH + x;
        if (grey[pixel]! < grey[pixel + 1]! + MIN_STEP) continue;
        const bit = y * (HASH_WIDTH - 1) + x;
        hash[bit >> 3]! |= 1 << (bit & 7);
      }
    }
    hashes.push(hash);
  }
  return hashes;
}

function bits(byte: number): number {
  let count = 0;
  for (let rest = byte; rest; rest &= rest - 1) count += 1;
  return count;
}
export function distance(a: Uint8Array, b: Uint8Array): number {
  let total = 0;
  for (let i = 0; i < HASH_BYTES; i += 1) total += bits(a[i]! ^ b[i]!);
  return total;
}
const detail = (hash: Uint8Array): number => hash.reduce((sum, byte) => sum + bits(byte), 0);

/** True if one clip, or photo, is a copy of the other. Order does not matter. */
export function isDuplicate(a: Uint8Array[], b: Uint8Array[]): boolean {
  const shorter = Math.min(a.length, b.length);
  if (shorter === 0) return false;
  // A photo and a clip are different posts even if they show the same thing.
  if ((a.length === 1) !== (b.length === 1)) return false;
  const shifts = shorter === 1 ? 0 : MAX_SHIFT;
  for (let shift = -shifts; shift <= shifts; shift += 1) {
    let compared = 0;
    let same = 0;
    for (let i = 0; i < a.length; i += 1) {
      const [left, right] = [a[i], b[i + shift]];
      if (!left || !right) continue;
      if (detail(left) < MIN_DETAIL_BITS && detail(right) < MIN_DETAIL_BITS) continue;
      compared += 1;
      if (distance(left, right) <= SAME_FRAME_BITS) same += 1;
    }
    const enough = compared >= Math.max(1, Math.ceil(shorter * 0.5));
    if (enough && same / compared >= SAME_CLIP_SHARE) return true;
  }
  return false;
}
