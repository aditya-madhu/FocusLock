import { MAX_MINUTES, MINUTE, type Observation, type Session, type State } from '../storage/schema';
import type { Draft } from '../messaging/protocol';

export function createSession(state: State, draft: Draft, strict: boolean, time: Observation): Session {
  const group = state.config.groups.find(item => item.id === draft.group);
  const targets = group?.targets ?? draft.targets;
  if (!targets) throw new Error('That website group no longer exists.');
  if (draft.kind === 'pomodoro' && state.sessions.some(item => ['pomodoro', 'break'].includes(item.kind))) {
    throw new Error('Finish the current Pomodoro phase first.');
  }
  const start = strict ? time.effective : time.wall;
  return {
    id: crypto.randomUUID(), kind: draft.kind, strict, targets: [...targets], start,
    end: start + draft.minutes * MINUTE, wallStart: time.wall, wallEnd: time.wall + draft.minutes * MINUTE, group: group?.id,
  };
}

export function sessionNow(session: Session, time: Observation) {
  return session.strict ? time.effective : time.wall;
}

export function editableSession(state: State, id: string): Session {
  const session = state.sessions.find(item => item.id === id);
  if (!session) throw new Error('That session is no longer active.');
  if (session.strict) throw new Error('This Strict Mode commitment is locked until expiration.');
  return session;
}

export function editSession(session: Session, wall: number, minutes?: number, targets?: string[]) {
  if (session.kind === 'break') throw new Error('End this break to start another focus period.');
  const end = minutes === undefined ? session.end : wall + minutes * MINUTE;
  if (end <= session.start || end - session.start > MAX_MINUTES * MINUTE) {
    throw new Error('The new end time must be within seven days of the original start time.');
  }
  return { ...session, targets: targets ?? session.targets, end, wallEnd: end };
}

export function finish(state: State, session: Session, completed: boolean, ended: number) {
  state.sessions = state.sessions.filter(item => item.id !== session.id);
  state.history = [...state.history, {
    session, ended: Math.min(session.end, Math.max(ended, session.start)), completed,
  }].slice(-1500);
}

export function expire(state: State, time: Observation): Session[] {
  const completed = state.sessions.filter(session => sessionNow(session, time) >= session.end);
  for (const session of completed) {
    finish(state, session, true, session.end);
    if (session.kind !== 'pomodoro') continue;
    state.pomodoroCount = (state.pomodoroCount + 1) % 4;
    const period = state.pomodoroCount === 0 ? state.config.preferences.longBreak : state.config.preferences.shortBreak;
    const start = time.wall - Math.max(0, sessionNow(session, time) - session.end);
    const end = start + period * MINUTE;
    const next: Session = { id: crypto.randomUUID(), kind: 'break', strict: false, targets: [], start, end, wallStart: start, wallEnd: end };
    if (end > time.wall) state.sessions.push(next);
    else finish(state, next, true, end);
  }
  return completed;
}
