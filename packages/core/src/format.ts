/** "daily", "weekly" or "every 3 days". Always shown beside a streak number. */
export function cadenceLabel(days: number): string {
  if (days === 1) return 'daily';
  if (days === 7) return 'weekly';
  return `every ${days} days`;
}

/** The badge from plan.md section 5, such as "🔥 62 · daily". */
export function streakText(streak: { current: number; cadenceDays: number }): string {
  return `🔥 ${streak.current} · ${cadenceLabel(streak.cadenceDays)}`;
}

/** The same thing for screen readers, which read an emoji and a dot badly. */
export function streakSpoken(streak: { current: number; cadenceDays: number }): string {
  return `Streak of ${streak.current}, ${cadenceLabel(streak.cadenceDays)}`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;
}

/** plan.md section 5: "Used 2 shields in 8 months". */
export function shieldText(used: number, months: number): string {
  return `Used ${plural(used, 'shield')} in ${plural(months, 'month')}`;
}

/** "25 Dec 2026", whatever the time zone or language of the phone. */
export const dayText = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Every change of pace or time zone stays on the profile. `today` is a local day. */
export function cadenceChangeText(
  change: { day: string; cadenceDays: number; timeZone: string; what: string },
  today: string,
): string {
  const verb = change.day > today ? 'Changes' : 'Changed';
  const pace = cadenceLabel(change.cadenceDays);
  const zone = `${change.timeZone.replace(/_/g, ' ')} time`;
  const to = change.what === 'both' ? `${pace}, ${zone}` : change.what === 'cadence' ? pace : zone;
  return `${verb} to ${to} on ${dayText(change.day)}`;
}

/** plan.md section 6: "4 new updates, streak 12 to 26". */
export function sinceLastSeenText(change: {
  newPosts: number;
  streakThen: number;
  streakNow: number;
}): string {
  return `${plural(change.newPosts, 'new update')}, streak ${change.streakThen} to ${change.streakNow}`;
}

export function timeAgo(from: Date, now: Date): string {
  const minutes = Math.floor((now.getTime() - from.getTime()) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h`;
  const days = Math.floor(minutes / (60 * 24));
  return days < 60 ? `${days}d` : `${Math.floor(days / 30)}mo`;
}

/** "5 days left", "3 hours left", "Less than an hour left". */
export function timeLeft(until: Date, now: Date): string {
  const hours = Math.floor((until.getTime() - now.getTime()) / 3_600_000);
  if (hours < 1) return 'Less than an hour left';
  if (hours < 48) return `${plural(hours, 'hour')} left`;
  return `${plural(Math.floor(hours / 24), 'day')} left`;
}

export function metricText(metric: { value: number; currency: string | null }): string {
  if (!metric.currency) return metric.value.toLocaleString('en-IN');
  return metric.value.toLocaleString(metric.currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency: metric.currency,
    maximumFractionDigits: 0,
  });
}

/** How far through a period we are, from 0 to 1. */
export function progress(start: Date, end: Date, now: Date): number {
  const share = (now.getTime() - start.getTime()) / (end.getTime() - start.getTime());
  return Math.min(1, Math.max(0, share));
}
