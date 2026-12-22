/** Design tokens from plan.md section 8. Light mode only. */
export const color = {
  background: '#FFFFFF',
  /** Large text, icons and controls only. Roughly 3.6:1 on white, so never body text. */
  accent: '#FF2D55',
  text: '#111114',
  textSecondary: '#5C5C66',
  hairline: '#E4E4E9',
  onReel: '#FFFFFF',
  reelBackground: '#000000',
} as const;

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const type = {
  /** The streak number is the largest type on the startup profile. */
  streak: { size: 88, line: 92, weight: '700' },
  title: { size: 28, line: 34, weight: '700' },
  heading: { size: 20, line: 26, weight: '600' },
  body: { size: 16, line: 23, weight: '400' },
  label: { size: 14, line: 19, weight: '500' },
  caption: { size: 13, line: 18, weight: '400' },
} as const;

export const layout = { hairline: 1, minTouchTarget: 44 } as const;
