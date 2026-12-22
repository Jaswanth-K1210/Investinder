import { describe, expect, it } from 'vitest';
import { contrast } from './contrast';
import { color, layout, type } from './index';

describe('tokens', () => {
  it('keeps body text readable on white (WCAG AA)', () => {
    expect(contrast(color.text, color.background)).toBeGreaterThanOrEqual(7);
    expect(contrast(color.textSecondary, color.background)).toBeGreaterThanOrEqual(4.5);
  });
  it('accent passes for large text only', () => {
    const ratio = contrast(color.accent, color.background);
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeLessThan(4.5);
  });
  it('makes the streak number the largest type', () => {
    const { streak, ...rest } = type;
    expect(streak.size).toBeGreaterThan(Math.max(...Object.values(rest).map((t) => t.size)));
  });
  it('keeps touch targets at 44pt or more', () => {
    expect(layout.minTouchTarget).toBeGreaterThanOrEqual(44);
  });
});
