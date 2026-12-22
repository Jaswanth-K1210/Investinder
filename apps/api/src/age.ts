/** Whole years on the calendar, so a birthday counts from the day itself. */
export function isAdult(birthDate: string, now: Date): boolean {
  const [year, month, day] = birthDate.split('-').map(Number) as [number, number, number];
  // The latest calendar day anywhere is behind UTC+14, so nobody is let in early by using UTC-12.
  const today = new Date(now.getTime() - 12 * 3_600_000);
  const turns18 = Date.UTC(year + 18, month - 1, day);
  return Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) >= turns18;
}
