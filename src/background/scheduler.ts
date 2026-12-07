import type { Config, Schedule } from '../storage/schema';

export interface Window {
  id: string;
  name: string;
  start: number;
  end: number;
  strict: boolean;
  targets: string[];
}

function localTime(day: Date, hhmm: string, offset: number) {
  const [hours, minutes] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, hours, minutes).getTime();
}

function occurrence(schedule: Schedule, day: Date, offset: number, config: Config): Window | undefined {
  const startDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset, 12);
  if (!schedule.days.includes(startDay.getDay())) return;
  const start = localTime(startDay, schedule.start, 0);
  const end = localTime(startDay, schedule.end, Number(schedule.end < schedule.start));
  if (end <= start) return;
  const targets = [...new Set([
    ...schedule.targets,
    ...config.groups.filter(group => schedule.groups.includes(group.id)).flatMap(group => group.targets),
  ])];
  if (targets.length) return { id: schedule.id + '@' + start, name: schedule.name, start, end, strict: schedule.strict, targets };
}

export function windowsAt(config: Config, now: number) {
  const day = new Date(now);
  const windows = config.schedules.filter(item => item.enabled)
    .flatMap(item => [-1, 0, 1, 2, 3, 4, 5, 6, 7].flatMap(offset => occurrence(item, day, offset, config) ?? []))
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  return {
    active: windows.filter(item => item.start <= now && now < item.end),
    upcoming: windows.filter(item => now < item.start),
  };
}
