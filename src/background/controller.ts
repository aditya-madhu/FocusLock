import { planRules, syncRules, type NetworkRules } from '../blocking/rules';
import { parseRequest, type Command, type Quote, type Response, type View } from '../messaging/protocol';
import type { Repository } from '../storage/repository';
import { configuration, LIMIT, stateSchema, type Config, type Observation, type State } from '../storage/schema';
import { Clock } from './clock';
import { windowsAt, type Window } from './scheduler';
import { createSession, editSession, editableSession, expire, finish } from './sessions';
import { statistics } from './statistics';

interface Environment {
  store: Repository;
  rules: NetworkRules;
  wall(): number;
  mono(): number;
  blockedPage: string;
  notify(id: string, message: string): Promise<void>;
  checkHostAccess(): Promise<boolean>;
  wakeAfter(delay: number): Promise<void>;
  enforceOpenTabs?(view: Pick<View, 'state' | 'active'>): Promise<void>;
}

const describe = (error: unknown) => error instanceof Error ? error.message : String(error);

function protectStrictSchedules(previous: Config, next: Config, active: Window[], updated: Window[]) {
  for (const window of active) {
    if (!window.strict) continue;
    const [id] = window.id.split('@', 1);
    const before = previous.schedules.find(schedule => schedule.id === id);
    const after = next.schedules.find(schedule => schedule.id === id);
    const occurrence = updated.find(item => item.id === window.id);
    if (JSON.stringify(before) !== JSON.stringify(after) || !occurrence ||
        window.targets.length !== occurrence.targets.length ||
        window.targets.some(target => !occurrence.targets.includes(target))) {
      throw new Error('This Strict Mode schedule is locked until its current window ends.');
    }
  }
}

export class Controller {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly clock = new Clock();
  private readonly quotes = new Map<string, { quote: Quote; until: number }>();

  constructor(private readonly env: Environment) {}

  dispatch(input: unknown, checkOpenTabs = false): Promise<Response> {
    const run = this.queue.then(async () => {
      try {
        return await this.run(parseRequest(input), checkOpenTabs);
      } catch (error) {
        return { ok: false as const, error: describe(error) };
      }
    });
    this.queue = run;
    return run;
  }

  private async run(command: Command, checkOpenTabs: boolean): Promise<Response> {
    const { env } = this;
    const wall = env.wall();
    const actual = await env.rules.getDynamicRules();
    const state = await env.store.load(wall, actual.length > 0);
    const time = this.clock.sample(wall, env.mono(), state.clock);
    const holdRules = state.recovery?.holdRules === true && time.effective < state.recovery.deadline;
    for (const [token, item] of this.quotes) if (time.effective >= item.until) this.quotes.delete(token);
    const previousStats = statistics(state.history, wall);
    const completed = expire(state, time);
    const notices = completed.filter(item => item.kind !== 'break').map(item =>
      ({ id: 'end-' + item.id, message: 'Session complete. ' + item.targets.join(', ') }));
    let error: string | undefined;
    let quote: Quote | undefined;
    let proposed = structuredClone(state);
    const previousWindows = windowsAt(state.config, wall);
    let windows = previousWindows;
    if (!['get', 'repair'].includes(command.type)) {
      try {
        if (holdRules) throw new Error('Settings and sessions are read-only while damaged storage is being recovered.');
        quote = this.apply(proposed, command, time);
        proposed.config = configuration.parse(proposed.config);
        this.validateCapacity(proposed);
        if (['start', 'quote', 'commit'].includes(command.type) && !await env.checkHostAccess()) {
          throw new Error('Grant FocusLock access to all sites in Edge before starting a block.');
        }
        proposed = stateSchema.parse(proposed);
        const updatedWindows = windowsAt(proposed.config, wall);
        protectStrictSchedules(state.config, proposed.config, previousWindows.active, updatedWindows.active);
        windows = updatedWindows;
      } catch (failure) {
        quote = undefined;
        proposed = state;
        error = describe(failure);
      }
    }
    if (proposed.recovery?.holdRules && !holdRules) {
      proposed.recovery.holdRules = false;
      proposed.recovery.message = 'Recovery hold ended. Readable commitments and the current configuration determine blocking.';
    }
    proposed.clock = time;
    const { active, upcoming } = windows;
    const oldWindows = new Set(state.activeWindowIds ?? []);
    // Persist intent before updating DNR. A worker restart always reconciles from the durable intent.
    await env.store.save(proposed);
    let ruleError: string | undefined;
    let rulesChanged = false;
    const blocksExpected = active.length > 0 || proposed.sessions.some(session => session.targets.length > 0);
    try {
      if (!holdRules) {
        const desired = planRules(proposed.sessions, active, proposed.config.exceptions, env.blockedPage);
        rulesChanged = await syncRules(env.rules, actual, desired);
      }
      if (blocksExpected && !await env.checkHostAccess()) {
        ruleError = 'Edge has restricted FocusLock site access. Restore access to all sites to enforce these blocks.';
      }
    } catch (failure) {
      ruleError = 'Saved locally, but Edge could not update blocking rules. FocusLock will retry. ' + describe(failure);
    }
    const sessionChanged = !error && ['start', 'commit', 'edit'].includes(command.type);
    if (blocksExpected && !ruleError && !holdRules && (rulesChanged || sessionChanged || checkOpenTabs)) {
      await env.enforceOpenTabs?.({ state: proposed, active }).catch(failure => {
        console.warn('FocusLock could not redirect open tabs:', describe(failure));
      });
    }

    const deadlines = [
      ...proposed.sessions.map(session => session.end - (session.strict ? time.effective : wall)),
      ...active.map(window => window.end - wall),
      ...upcoming.slice(0, 1).map(window => window.start - wall),
      ...(holdRules && proposed.recovery ? [proposed.recovery.deadline - time.effective] : []),
    ];
    await env.wakeAfter(ruleError ? 30_000 : Math.max(30_000, Math.min(60_000, ...deadlines)));
    if (!ruleError) {
      const windowIds = active.map(window => window.id);
      if (JSON.stringify(windowIds) !== JSON.stringify(proposed.activeWindowIds ?? [])) {
        proposed.activeWindowIds = windowIds;
        await env.store.save(proposed);
      }
    }
    if (error) return { ok: false, error };
    if (quote) {
      if (this.quotes.size >= 32) {
        const oldest = this.quotes.keys().next().value;
        if (oldest) this.quotes.delete(oldest);
      }
      this.quotes.set(quote.token, { quote, until: Math.min(quote.session.end, time.effective + 120_000) });
    }

    if (proposed.config.preferences.notifications) {
      if (['start', 'commit'].includes(command.type) && !ruleError) {
        const started = proposed.sessions.find(item => !state.sessions.some(previous => previous.id === item.id));
        if (started) notices.push({ id: 'start-' + started.id, message: 'FocusLock session started.' });
      }
      for (const window of active) {
        if (!oldWindows.has(window.id) && !ruleError) {
          notices.push({ id: 'schedule-' + window.id, message: window.name + ' is now active.' });
        }
      }
      statistics(proposed.history, wall).milestones.forEach(([label, earned], index) => {
        if (earned && !previousStats.milestones[index][1]) notices.push({ id: 'milestone-' + index, message: 'Focus milestone · ' + label });
      });
      await Promise.allSettled(notices.map(item => env.notify(item.id, item.message)));
    }
    return { ok: true, quote, view: { state: proposed, active, upcoming, wall, effective: time.effective,
      error: ruleError ?? (holdRules ? proposed.recovery?.message : undefined) } };
  }

  private validateCapacity(state: State) {
    const targets = new Set([
      ...state.sessions.flatMap(session => session.targets),
      ...state.config.schedules.filter(schedule => schedule.enabled).flatMap(schedule => [
        ...schedule.targets,
        ...state.config.groups.filter(group => schedule.groups.includes(group.id)).flatMap(group => group.targets),
      ]),
    ]);
    if (targets.size + state.config.exceptions.length > LIMIT) {
      throw new Error('Active commitments, enabled schedules, and exceptions exceed the combined 200-rule limit.');
    }
  }

  private apply(state: State, command: Command, time: Observation): Quote | undefined {
    const { config } = state;
    switch (command.type) {
      case 'get':
      case 'repair':
        return;
      case 'quote': {
        const session = createSession(state, command.draft, true, time);
        state.sessions.push(session);
        this.validateCapacity(state);
        state.sessions.pop();
        return { token: crypto.randomUUID(), session, minutes: command.draft.minutes,
          groupName: config.groups.find(group => group.id === session.group)?.name };
      }
      case 'commit': {
        const pending = this.quotes.get(command.token);
        if (!pending) throw new Error('This confirmation expired. Review a new Strict Mode commitment.');
        const { session } = pending.quote;
        if (session.kind === 'pomodoro' && state.sessions.some(item => item.kind === 'pomodoro' || item.kind === 'break')) {
          throw new Error('Finish the current Pomodoro phase first.');
        }
        if (state.sessions.some(item => item.id === session.id)) throw new Error('This commitment was already started.');
        state.sessions.push(session);
        return;
      }
      case 'start':
        state.sessions.push(createSession(state, command.draft, false, time));
        return;
      case 'end':
        finish(state, editableSession(state, command.id), false, time.wall);
        return;
      case 'edit': {
        const original = editableSession(state, command.id);
        state.sessions = state.sessions.map(item => item.id === original.id ?
          editSession(original, time.wall, command.minutes, command.targets) : item);
        return;
      }
      case 'website':
        if (command.previous) config.websites = config.websites.filter(item => item !== command.previous);
        if (command.value) config.websites.push(command.value);
        return;
      case 'group':
        config.groups = [...config.groups.filter(item => item.id !== command.value.id), command.value];
        return;
      case 'removeGroup':
        if (config.schedules.some(item => item.groups.includes(command.id))) {
          throw new Error('Remove this group from its schedules before deleting it.');
        }
        config.groups = config.groups.filter(item => item.id !== command.id);
        return;
      case 'schedule':
        config.schedules = [...config.schedules.filter(item => item.id !== command.value.id), command.value];
        return;
      case 'removeSchedule':
        config.schedules = config.schedules.filter(item => item.id !== command.id);
        return;
      case 'exception':
        config.exceptions = config.exceptions.filter(item => item !== command.value);
        if (!command.remove) config.exceptions.push(command.value);
        return;
      case 'preferences':
        config.preferences = command.value;
        return;
      case 'import':
        state.config = command.value;
    }
  }
}
