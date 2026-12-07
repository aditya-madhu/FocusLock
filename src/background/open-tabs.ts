import { blockingMatches } from '../blocking/rules';
import { splitTarget } from '../blocking/targets';
import type { State } from '../storage/schema';
import type { Window } from './scheduler';

interface TabAccess {
  query(query: chrome.tabs.QueryInfo): Promise<chrome.tabs.Tab[]>;
  get(id: number): Promise<chrome.tabs.Tab>;
  update(id: number, properties: chrome.tabs.UpdateProperties): Promise<chrome.tabs.Tab | undefined>;
}

export async function redirectOpenTabs(
  tabs: TabAccess,
  state: State,
  active: Window[],
  blockedPage: string,
) {
  const hosts = new Set(
    [...state.sessions, ...active].flatMap(block => block.targets.map(target => splitTarget(target).host)),
  );
  if (!hosts.size) return;
  const candidates = await tabs.query({ url: [...hosts].map(host => '*://*.' + host + '/*') });
  await Promise.allSettled(candidates.map(async tab => {
    if (tab.id === undefined) return;
    // The tab may have closed or started a different navigation since the query.
    const current = await tabs.get(tab.id);
    const url = current.pendingUrl ?? current.url;
    if (!url) return;
    const { sessions, windows } = blockingMatches(state.sessions, active, state.config.exceptions, url);
    if (!sessions.length && !windows.length) return;
    const destination = new URL(url);
    await tabs.update(tab.id, { url: blockedPage + '#' + destination.origin + destination.pathname });
  }));
}
