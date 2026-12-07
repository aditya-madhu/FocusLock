import type { SessionRecord } from '../storage/schema';

const midnight = (now: number, offset = 0) => {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
};
const overlap = (start: number, end: number, left: number, right: number) =>
  Math.max(0, Math.min(end, right) - Math.max(start, left));

export function statistics(history: SessionRecord[], now: number) {
  const focus = history.filter(({ session }) => session.kind === 'focus' || session.kind === 'pomodoro');
  const completed = focus.filter(record => record.completed).length;
  const intervals = focus.map(({ session, ended }) => {
    const start = session.wallStart ?? session.start;
    return { start, end: start + ended - session.start };
  }).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const interval of intervals) {
    const previous = merged.at(-1);
    if (previous && interval.start <= previous.end) previous.end = Math.max(previous.end, interval.end);
    else merged.push(interval);
  }
  const total = merged.reduce((sum, interval) => sum + interval.end - interval.start, 0);
  function dayTotal(offset: number) {
    const start = midnight(now, offset);
    const end = midnight(now, offset + 1);
    return merged.reduce((sum, interval) => sum + overlap(interval.start, interval.end, start, end), 0);
  }
  const daily = Array.from({ length: 7 }, (_, index) => ({
    date: midnight(now, index - 6), duration: dayTotal(index - 6),
  }));
  let streak = 0;
  for (let offset = dayTotal(0) ? 0 : -1; dayTotal(offset) > 0; offset--) streak++;
  const sites = new Map<string, number>();
  for (const { session } of history) for (const target of session.targets) sites.set(target, (sites.get(target) ?? 0) + 1);
  const milestones = [
    ['First focus session', completed > 0], ['5 hours', total >= 18_000_000], ['10 hours', total >= 36_000_000],
    ['7-day streak', streak >= 7], ['30-day streak', streak >= 30],
  ] as const;
  return {
    total, completed, daily, streak, milestones, today: daily[6].duration,
    week: daily.reduce((sum, day) => sum + day.duration, 0),
    sites: [...sites].sort(([a, left], [b, right]) => right - left || a.localeCompare(b)).slice(0, 8),
  };
}
