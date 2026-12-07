import { z } from 'zod';
import { normalizeTarget, splitTarget } from '../blocking/targets';
import { blockedTemplateIds } from '../blocked-templates';

export const MINUTE = 60_000;
export const MAX_MINUTES = 7 * 24 * 60;
export const LIMIT = 200;
export const duration = z.number().int().min(1).max(MAX_MINUTES);
export const id = z.string().uuid();
export const timestamp = z.number().int().nonnegative().max(8_640_000_000_000_000);
export const target = z.string().transform((value, ctx) => {
  try {
    return normalizeTarget(value);
  } catch (error) {
    ctx.addIssue({ code: 'custom', message: (error as Error).message });
    return z.NEVER;
  }
});
export const targets = z.array(target).min(1).max(40).transform(values => [...new Set(values)]);
export const group = z.object({
  id, name: z.string().trim().min(1).max(60), description: z.string().trim().max(240),
  targets, minutes: duration,
}).strict();
const timeOfDay = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const schedule = z.object({
  id, name: z.string().trim().min(1).max(60), enabled: z.boolean(), strict: z.boolean().default(false),
  days: z.array(z.number().int().min(0).max(6)).min(1).max(7).transform(days => [...new Set(days)]),
  start: timeOfDay, end: timeOfDay, targets: z.array(target).max(40).transform(values => [...new Set(values)]),
  groups: z.array(id).max(20).transform(values => [...new Set(values)]),
}).strict().refine(value => value.start !== value.end && (value.targets.length > 0 || value.groups.length > 0),
  'Select websites or groups and choose different start and end times.');
export const kind = z.enum(['block', 'focus', 'pomodoro']);
export const session = z.object({
  id, kind: z.enum(['block', 'focus', 'pomodoro', 'break']), strict: z.boolean(),
  targets: z.array(target).max(40).transform(values => [...new Set(values)]),
  start: timestamp, end: timestamp, wallStart: timestamp.optional(), wallEnd: timestamp, group: id.optional(),
}).strict().refine(value => value.end > value.start && value.end - value.start <= MAX_MINUTES * MINUTE &&
  (value.kind === 'break' ? !value.strict && value.targets.length === 0 : value.targets.length > 0),
  'Invalid session interval or targets.');
export const record = z.object({
  session, ended: timestamp, completed: z.boolean(),
}).strict().refine(value => value.ended >= value.session.start && value.ended <= value.session.end);
export const preferences = z.object({
  theme: z.enum(['system', 'light', 'dark']), minutes: duration, strict: z.boolean(), notifications: z.boolean(),
  blockedTemplate: z.enum(blockedTemplateIds).default('one-more-pyq'),
  focus: duration, shortBreak: duration, longBreak: duration,
}).strict();
export const exception = target.refine(value => !splitTarget(value).path, 'Enter a domain for the exception.');
const uniqueIds = <T extends { id: string }>(values: T[]) => new Set(values.map(value => value.id)).size === values.length;
export const configuration = z.object({
  websites: z.array(target).max(LIMIT).transform(values => [...new Set(values)]),
  groups: z.array(group).max(30).refine(uniqueIds),
  schedules: z.array(schedule).max(40).refine(uniqueIds),
  exceptions: z.array(exception).max(50).transform(values => [...new Set(values)]),
  preferences,
}).strict().refine(value => value.schedules.every(item => item.groups.every(key => value.groups.some(g => g.id === key))),
  'A schedule refers to a missing group.');

export const observation = z.object({
  wall: timestamp, effective: timestamp, warning: z.string().max(200).optional(),
}).strict();
export const stateSchema = z.object({
  version: z.literal(1), config: configuration, sessions: z.array(session).max(50).refine(uniqueIds),
  history: z.array(record).max(1500), pomodoroCount: z.number().int().nonnegative().max(3),
  clock: observation.optional(),
  activeWindowIds: z.array(z.string().max(75)).max(80).optional(),
  recovery: z.object({ deadline: timestamp, message: z.string().max(250), holdRules: z.boolean().optional() }).optional(),
}).strict();

export type Config = z.infer<typeof configuration>;
export type State = z.infer<typeof stateSchema>;
export type Session = z.infer<typeof session>;
export type SessionRecord = z.infer<typeof record>;
export type Schedule = z.infer<typeof schedule>;
export type Preferences = z.infer<typeof preferences>;
export type Observation = z.infer<typeof observation>;

export function defaults(): State {
  return {
    version: 1,
    config: {
      websites: [], groups: [], schedules: [], exceptions: [],
      preferences: { theme: 'system', minutes: 30, strict: false, notifications: false,
        blockedTemplate: 'one-more-pyq', focus: 25, shortBreak: 5, longBreak: 15 },
    },
    sessions: [], history: [], pomodoroCount: 0,
  };
}
