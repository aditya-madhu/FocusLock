import { splitTarget, matchesTarget } from './targets';
import { LIMIT, type Session } from '../storage/schema';
import type { Window } from '../background/scheduler';

type Rule = chrome.declarativeNetRequest.Rule;

export const priority = { normal: 10, exception: 20, strict: 30 } as const;

// The redirect receives the actual scheme, host, port and path, minus query and fragment.
function pattern(target: string): string {
  const { host, path } = splitTarget(target);
  const escape = (value: string) => value.replace(/[.*+?^$()\[\]{}|\\]/g, '\\$&');
  const prefix = '(https?)://(?:[^/?#@]*@)?((?:[a-z0-9-]+\\.)*' + escape(host) + '\\.?(?::[0-9]+)?';
  const suffix = path ? escape(path) + '(?:/[^?#]*)?' : '/[^?#]*';
  return '^' + prefix + suffix + ')(?:[?#].*)?$';
}

export function planRules(sessions: Session[], windows: Window[], exceptions: string[], blockedPage: string): Rule[] {
  const effective = new Map<string, number>();
  for (const window of windows) for (const target of window.targets) effective.set(target, priority.normal);
  for (const session of sessions) {
    for (const target of session.targets) {
      effective.set(target, Math.max(effective.get(target) ?? 0, session.strict ? priority.strict : priority.normal));
    }
  }
  const entries = [...effective, ...exceptions.map(target => [target, priority.exception] as const)]
    .sort(([a, left], [b, right]) => left - right || (a < b ? -1 : Number(a > b)));
  if (entries.length > LIMIT) throw new Error('Too many combined blocking targets and exceptions. The limit is 200 rules.');
  return entries.map(([target, rank], index): Rule => ({
    id: index + 1,
    priority: rank,
    condition: { regexFilter: pattern(target), isUrlFilterCaseSensitive: true, resourceTypes: ['main_frame'] },
    action: rank === priority.exception ? { type: 'allow' } :
      { type: 'redirect', redirect: { regexSubstitution: blockedPage + '#\\1://\\2' } },
  }));
}

export function blockingMatches(sessions: Session[], windows: Window[], exceptions: string[], url: string) {
  const matching = sessions.filter(session => session.targets.some(target => matchesTarget(target, url)));
  const allowed = exceptions.some(target => matchesTarget(target, url));
  return {
    sessions: allowed ? matching.filter(session => session.strict) : matching,
    windows: allowed ? [] : windows.filter(window => window.targets.some(target => matchesTarget(target, url))),
  };
}

export interface NetworkRules {
  getDynamicRules(): Promise<Rule[]>;
  updateDynamicRules(options: { removeRuleIds: number[]; addRules: Rule[] }): Promise<void>;
}

export async function syncRules(api: NetworkRules, older: Rule[], desired: Rule[]) {
  const signature = (rule: Rule) => [
    rule.id, rule.priority ?? 1, rule.condition.regexFilter, rule.condition.isUrlFilterCaseSensitive ?? false,
    rule.condition.resourceTypes?.join(','), rule.action.type, rule.action.redirect?.regexSubstitution,
  ].join('\u0000');
  const old = new Map(older.map(rule => [rule.id, signature(rule)]));
  const next = new Map(desired.map(rule => [rule.id, signature(rule)]));
  const removeRuleIds = older.filter(rule => old.get(rule.id) !== next.get(rule.id)).map(rule => rule.id);
  const addRules = desired.filter(rule => next.get(rule.id) !== old.get(rule.id));
  if (!removeRuleIds.length && !addRules.length) return false;
  await api.updateDynamicRules({ removeRuleIds, addRules });
  return true;
}
