import { z } from 'zod';
import { configuration, duration, exception, group, id, kind, preferences, schedule, target, targets, type Session, type State } from '../storage/schema';
import type { Window } from '../background/scheduler';

export const draftSchema = z.object({
  kind, minutes: duration, targets: targets.optional(), group: id.optional(),
}).strict().refine(value => Boolean(value.targets) !== Boolean(value.group), 'Select websites or a group.');

const request = z.discriminatedUnion('type', [
  z.object({ type: z.literal('get') }).strict(),
  z.object({ type: z.literal('repair') }).strict(),
  z.object({ type: z.literal('start'), draft: draftSchema }).strict(),
  z.object({ type: z.literal('quote'), draft: draftSchema }).strict(),
  z.object({ type: z.literal('commit'), token: id, confirmed: z.literal(true) }).strict(),
  z.object({ type: z.literal('end'), id }).strict(),
  z.object({ type: z.literal('edit'), id, minutes: duration.optional(), targets: targets.optional() }).strict(),
  z.object({ type: z.literal('website'), previous: target.optional(), value: target.optional() }).strict(),
  z.object({ type: z.literal('group'), value: group }).strict(),
  z.object({ type: z.literal('removeGroup'), id }).strict(),
  z.object({ type: z.literal('schedule'), value: schedule }).strict(),
  z.object({ type: z.literal('removeSchedule'), id }).strict(),
  z.object({ type: z.literal('exception'), value: exception, remove: z.boolean() }).strict(),
  z.object({ type: z.literal('preferences'), value: preferences }).strict(),
  z.object({ type: z.literal('import'), value: configuration }).strict(),
]);

export type Request = z.input<typeof request>;
export type Command = z.output<typeof request>;
export type Draft = z.input<typeof draftSchema>;
export interface Quote { token: string; session: Session; minutes: number; groupName?: string }
export interface View {
  state: State;
  active: Window[];
  upcoming: Window[];
  wall: number;
  effective: number;
  error?: string;
}
export type Response = { ok: true; view: View; quote?: Quote } | { ok: false; error: string };

export function parseRequest(value: unknown): Command {
  const result = request.safeParse(value);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'Invalid FocusLock request.');
  return result.data;
}
