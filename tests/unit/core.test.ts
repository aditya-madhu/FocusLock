import { describe, expect, it, vi } from 'vitest';
import { normalizeTarget, matchesTarget } from '../../src/blocking/targets';
import { blockingMatches, planRules, priority } from '../../src/blocking/rules';
import { Controller } from '../../src/background/controller';
import { redirectOpenTabs } from '../../src/background/open-tabs';
import { Clock } from '../../src/background/clock';
import { windowsAt } from '../../src/background/scheduler';
import { statistics } from '../../src/background/statistics';
import { Repository } from '../../src/storage/repository';
import { defaults, MINUTE } from '../../src/storage/schema';
import type { Request, View } from '../../src/messaging/protocol';

function fixture() {
  const db: Record<string, unknown> = {};
  let rules: chrome.declarativeNetRequest.Rule[] = [];
  let wall = new Date(2025, 5, 2, 10, 0).getTime();
  let mono = 0;
  const save = vi.fn(async (values: Record<string, unknown>) => Object.assign(db, structuredClone(values)));
  const repository = new Repository({
    get: async () => structuredClone(db),
    set: async values => { await save(values); },
  });
  const update = vi.fn(async (change: { removeRuleIds: number[]; addRules: typeof rules }) => {
    rules = [...rules.filter(rule => !change.removeRuleIds.includes(rule.id)), ...change.addRules];
  });
  const enforceOpenTabs = vi.fn<(view: Pick<View, 'state' | 'active'>) => Promise<void>>(async () => {});
  const create = () => new Controller({
    store: repository, rules: { getDynamicRules: async () => structuredClone(rules), updateDynamicRules: update },
    wall: () => wall, mono: () => mono, blockedPage: 'chrome-extension://abcdefghijklmnop/blocked.html',
    notify: async () => {}, wakeAfter: async () => {}, checkHostAccess: async () => true, enforceOpenTabs,
  });
  return {
    db, create, save, update, enforceOpenTabs, rules: () => rules, clearRules: () => { rules = []; },
    advance(minutes: number) { wall += minutes * MINUTE; mono += minutes * MINUTE; },
  };
}

async function get(controller: Controller, request: Request = { type: 'get' }) {
  const result = await controller.dispatch(request);
  if (!result.ok) throw new Error(result.error);
  return result;
}
const draft = (targets = ['example.com'], minutes = 15) => ({ kind: 'block' as const, targets, minutes });
const started = (view: View) => view.state.sessions[0];

describe('websites and rule planning', () => {
  it('normalizes valid domains and URLs and rejects malformed input', async () => {
    const controller = fixture().create();
    expect(normalizeTarget('https://EXAMPLE.com/shorts/?id=123#fragment')).toBe('example.com/shorts');
    expect(normalizeTarget('https://bücher.example/')).toBe('xn--bcher-kva.example');
    for (const input of ['javascript:alert(1)', 'file:///C:/foo', '*.example.com', 'https://x:y@example.com', 'bad host', 'http://[::1]']) {
      expect(() => normalizeTarget(input), input).toThrow();
    }
    expect((await get(controller, { type: 'website', value: 'ExAmPlE.com' })).view.state.config.websites).toEqual(['example.com']);
    expect(await controller.dispatch({ type: 'website', value: '*' })).toMatchObject({ ok: false });
  });

  it('matches root domains, subdomains and path boundaries', () => {
    const [rule] = planRules([], [{ id: 'a', name: 'a', start: 0, end: 10, strict: false, targets: ['example.com/shorts'] }], [], 'chrome-extension://example/blocked.html');
    const pattern = new RegExp(rule.condition.regexFilter!);
    expect(pattern.exec('https://m.example.com:123/shorts/watch?private=1')?.slice(1)).toEqual(['https', 'm.example.com:123/shorts/watch']);
    expect(pattern.test('http://example.com/shorts')).toBe(true);
    for (const site of ['http://notexample.com/shorts', 'http://example.com.evil/shorts', 'http://example.com/shortstory', 'http://example.com/Shorts']) {
      expect(pattern.test(site)).toBe(false);
      expect(matchesTarget('example.com/shorts', site)).toBe(false);
    }
    const [domain] = planRules([], [{ id: 'b', name: 'b', start: 0, end: 10, strict: false, targets: ['example.com'] }], [], '');
    expect(new RegExp(domain.condition.regexFilter!).test('https://example.com/')).toBe(true);
    expect(new RegExp(domain.condition.regexFilter!).test('https://m.example.com/path')).toBe(true);
  });

  it('gives allows precedence only over normal rules and shows the matching strict timers', async () => {
    const f = fixture();
    const controller = f.create();
    await get(controller, { type: 'start', draft: draft() });
    await get(controller, { type: 'exception', value: 'learn.example.com', remove: false });
    const { quote } = await get(controller, { type: 'quote', draft: draft(['example.com/shorts']) });
    const { view } = await get(controller, { type: 'commit', token: quote!.token, confirmed: true });
    expect(f.rules().map(rule => rule.priority)).toEqual([priority.normal, priority.exception, priority.strict]);
    const match = (url: string) => blockingMatches(view.state.sessions, [], view.state.config.exceptions, url).sessions;
    expect(match('https://learn.example.com/')).toHaveLength(0);
    expect(match('https://learn.example.com/shorts')).toMatchObject([{ strict: true }]);
    expect(match('https://other.example.com/shorts')).toHaveLength(2);
  });

  it('redirects open x.com tabs on activation, respecting allows, new navigations and private URL parts', async () => {
    const f = fixture();
    const controller = f.create();
    const blockedPage = 'chrome-extension://example/blocked.html';
    const candidates = [
      { id: 1, url: 'https://x.com/home?private=yes#fragment' },
      { id: 2, url: 'https://www.x.com/explore' },
      { id: 3, url: 'https://allowed.x.com/explore' },
      { id: 4, url: 'https://x.com/home', pendingUrl: 'https://example.org/' },
      { id: 5, url: 'https://notx.com/home' },
    ] as chrome.tabs.Tab[];
    const query = vi.fn(async () => candidates);
    const read = vi.fn(async (id: number) => candidates.find(tab => tab.id === id)!);
    const update = vi.fn(async () => undefined);
    f.enforceOpenTabs.mockImplementation(({ state, active }) =>
      redirectOpenTabs({ query, get: read, update }, state, active, blockedPage));

    await get(controller, { type: 'website', value: 'x.com' });
    await get(controller, { type: 'exception', value: 'allowed.x.com', remove: false });
    const { quote } = await get(controller, { type: 'quote', draft: draft(['x.com']) });
    expect(query).not.toHaveBeenCalled();

    await get(controller, { type: 'start', draft: draft(['x.com']) });
    expect(query).toHaveBeenCalledExactlyOnceWith({ url: ['*://*.x.com/*'] });
    expect(update.mock.calls).toEqual([
      [1, { url: blockedPage + '#https://x.com/home' }],
      [2, { url: blockedPage + '#https://www.x.com/explore' }],
    ]);

    await get(controller);
    expect(query).toHaveBeenCalledTimes(1);
    await get(controller, { type: 'commit', token: quote!.token, confirmed: true });
    expect(update).toHaveBeenCalledWith(3, { url: blockedPage + '#https://allowed.x.com/explore' });
    expect(update).toHaveBeenCalledTimes(5);
  });
});

describe('sessions and persistence', () => {
  it('reconciles independent deadlines and simultaneous serialized writes', async () => {
    const f = fixture();
    const controller = f.create();
    const durations = [15, 30, 60, 93];
    await Promise.all(durations.map((minutes, index) => get(controller, { type: 'start', draft: draft(['example' + index + '.com'], minutes) })));
    expect(f.rules()).toHaveLength(4);
    const initial = await get(controller);
    expect(initial.view.state.sessions.map(session => (session.end - session.start) / MINUTE)).toEqual(durations);
    f.advance(15);
    expect((await get(controller)).view.state.sessions).toHaveLength(3);
    expect(f.rules()).toHaveLength(3);
    f.advance(78);
    expect((await get(controller)).view.state.history).toHaveLength(4);
    expect(f.rules()).toHaveLength(0);
  });

  it('requires a current quote and rejects every session mutation while strict', async () => {
    const f = fixture();
    const controller = f.create();
    const { quote } = await get(controller, { type: 'quote', draft: draft() });
    expect(f.rules()).toHaveLength(0);
    const { view } = await get(controller, { type: 'commit', token: quote!.token, confirmed: true });
    const item = started(view);
    expect(item).toEqual(quote!.session);
    for (const payload of [{ type: 'end', id: item.id }, { type: 'edit', id: item.id, minutes: 1 },
      { type: 'edit', id: item.id, targets: ['other.example'] }, { type: 'edit', id: item.id, targets: [] },
      { type: 'edit', id: item.id, strict: false }, { type: 'deleteSession', id: item.id }]) {
      expect(await controller.dispatch(payload)).toMatchObject({ ok: false });
    }
    await get(controller, { type: 'import', value: defaults().config });
    expect(started((await get(controller)).view)).toEqual(item);
    f.advance(15);
    expect((await get(controller)).view.state.sessions).toHaveLength(0);
    expect(f.rules()).toHaveLength(0);
  });

  it('keeps a group snapshot after group edit and supports normal edits and cancellation', async () => {
    const f = fixture();
    const controller = f.create();
    const id = crypto.randomUUID();
    await get(controller, { type: 'group', value: { id, name: 'Group', description: '', minutes: 25, targets: ['example.com'] } });
    const { quote } = await get(controller, { type: 'quote', draft: { kind: 'block', minutes: 25, group: id } });
    await get(controller, { type: 'commit', token: quote!.token, confirmed: true });
    await get(controller, { type: 'removeGroup', id });
    const next = await get(controller, { type: 'start', draft: draft(['normal.example']) });
    const normal = next.view.state.sessions.find(item => !item.strict)!;
    await get(controller, { type: 'edit', id: normal.id, targets: ['changed.example'], minutes: 30 });
    expect(f.rules()).toHaveLength(2);
    const ended = await get(controller, { type: 'end', id: normal.id });
    expect(ended.view.state.sessions.map(item => item.targets)).toEqual([['example.com']]);
  });

  it('recovers a valid mirror, restores lost DNR rules and prunes expired sessions after downtime', async () => {
    const f = fixture();
    const controller = f.create();
    const { quote } = await get(controller, { type: 'quote', draft: draft() });
    await get(controller, { type: 'commit', token: quote!.token, confirmed: true });
    f.db.focuslock = { broken: true };
    f.clearRules();
    const restarted = f.create();
    expect((await get(restarted)).view.state.sessions).toHaveLength(1);
    expect(f.rules()).toHaveLength(1);
    expect(f.db.focuslockQuarantine).toBeDefined();
    f.advance(16);
    expect((await get(f.create())).view.state.sessions).toHaveLength(0);
  });

  it('reports network errors, persists intent and retries without duplicate rules', async () => {
    const f = fixture();
    f.update.mockRejectedValueOnce(new Error('API error'));
    const controller = f.create();
    const { view } = await get(controller, { type: 'start', draft: draft() });
    expect(view.error).toContain('could not update');
    expect(view.state.sessions).toHaveLength(1);
    expect(f.rules()).toHaveLength(0);
    expect((await get(f.create())).view.error).toBeUndefined();
    await get(controller);
    expect(f.update).toHaveBeenCalledTimes(2);
    expect(f.rules()).toHaveLength(1);
  });

  it('advances automatic breaks and counts a completed focus milestone', async () => {
    const f = fixture();
    const controller = f.create();
    for (let index = 0; index < 4; index++) {
      await get(controller, { type: 'start', draft: { ...draft(), kind: 'pomodoro' } });
      f.advance(15);
      const { view } = await get(controller);
      const item = started(view);
      expect(item.kind).toBe('break');
      expect((item.end - item.start) / MINUTE).toBe(index === 3 ? 15 : 5);
      expect(f.rules()).toHaveLength(0);
      f.advance(15);
    }
    const { view } = await get(controller);
    const stats = statistics(view.state.history, view.wall);
    expect(stats.completed).toBe(4);
    expect(stats.total).toBe(60 * MINUTE);
    expect(stats.streak).toBe(1);
  });

  it('uses conservative elapsed time after clock changes', () => {
    const first = new Clock();
    first.sample(1_000_000, 0);
    const backward = first.sample(800_000, 1000);
    expect(backward.effective).toBe(1_001_000);
    expect(backward.warning).toBeDefined();
    const forward = first.sample(4_000_000, 2000);
    expect(forward.effective).toBe(1_002_000);
    expect(new Clock().sample(3_000_000, 0, forward).effective).toBe(forward.effective);
  });
});

describe('local schedules', () => {
  it('handles weekdays, weekend overnight windows, overlap and wake reconciliation', async () => {
    const f = fixture();
    const controller = f.create();
    const add = async (name: string, days: number[], start: string, end: string) =>
      get(controller, { type: 'schedule', value: { id: crypto.randomUUID(), enabled: true, name, days, start, end,
        targets: ['example.com'], groups: [] } });
    const weekday = await add('Weekday', [1, 2, 3, 4, 5], '09:00', '12:00');
    expect(weekday.view.active[0].strict).toBe(false);
    expect((await add('Monday', [1], '10:00', '11:00')).view.active).toHaveLength(2);
    await add('Weekend', [6], '23:00', '02:00');
    expect(f.rules()).toHaveLength(1);
    f.advance(150);
    expect((await get(f.create())).view.active).toHaveLength(0);
    f.advance((5 * 24 + 12) * 60);
    expect((await get(f.create())).view.active.map(item => item.name)).toEqual(['Weekend']);
  });

  it('keeps a running strict schedule locked across restarts and gives it precedence over allows', async () => {
    const f = fixture();
    const controller = f.create();
    const group = { id: crypto.randomUUID(), name: 'Social', description: '', targets: ['x.com'], minutes: 30 };
    const strict = { id: crypto.randomUUID(), enabled: true, strict: true, name: 'Study',
      days: [1], start: '10:00', end: '11:00', targets: [], groups: [group.id] };
    await get(controller, { type: 'group', value: group });
    await get(controller, { type: 'exception', value: 'x.com', remove: false });
    await get(controller, { type: 'schedule', value: strict });
    await get(controller, { type: 'start', draft: draft(['x.com'], 90) });
    const restarted = f.create();
    const { view } = await get(restarted);
    expect(f.rules().map(rule => rule.priority)).toEqual([priority.exception, priority.strict]);
    expect(blockingMatches(view.state.sessions, view.active, view.state.config.exceptions, 'https://x.com/home'))
      .toMatchObject({ sessions: [], windows: [{ strict: true, name: 'Study' }] });

    for (const request of [
      { type: 'schedule', value: { ...strict, strict: false } },
      { type: 'schedule', value: { ...strict, enabled: false } },
      { type: 'removeSchedule', id: strict.id },
      { type: 'group', value: { ...group, targets: ['other.example'] } },
      { type: 'import', value: defaults().config },
    ]) {
      expect(await restarted.dispatch(request)).toMatchObject({ ok: false, error: expect.stringContaining('locked') });
    }
    f.advance(60);
    expect((await get(restarted, { type: 'removeSchedule', id: strict.id })).view.active).toEqual([]);
    expect(f.rules().map(rule => rule.priority)).toEqual([priority.normal, priority.exception]);
  });

  it('adjusts schedule boundaries for local time-zone and daylight-saving changes', () => {
    const original = process.env.TZ;
    try {
      const { config } = defaults();
      config.schedules.push({
        id: crypto.randomUUID(), name: 'Sunday', enabled: true, strict: false, days: [0], start: '02:30', end: '06:00',
        targets: ['example.com'], groups: [],
      });
      process.env.TZ = 'America/New_York';
      const spring = Date.parse('2025-03-09T09:00:00Z');
      expect(windowsAt(config, spring).active[0]?.start).toBe(Date.parse('2025-03-09T07:30:00Z'));
      config.schedules[0].start = '01:30';
      const autumn = Date.parse('2025-11-02T07:00:00Z');
      expect(windowsAt(config, autumn).active[0]?.start).toBe(Date.parse('2025-11-02T05:30:00Z'));

      process.env.TZ = 'Asia/Kolkata';
      expect(windowsAt(config, spring).active).toHaveLength(0);
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });

  it('constructs schedule times using the host local calendar', () => {
    const { config } = defaults();
    config.schedules.push({
      id: crypto.randomUUID(), name: 'Sunday', enabled: true, strict: false, days: [0], start: '02:30', end: '06:00',
      targets: ['example.com'], groups: [],
    });
    const date = new Date(2025, 2, 9, 5).getTime();
    const [window] = windowsAt(config, date).active;
    expect(window.start).toBe(new Date(2025, 2, 9, 2, 30).getTime());
    expect(window.end).toBe(new Date(2025, 2, 9, 6).getTime());
  });
});
