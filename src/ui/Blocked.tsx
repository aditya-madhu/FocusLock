import { blockingMatches } from '../blocking/rules';
import type { View } from '../messaging/protocol';
import { Badge, Brand, Notice } from './components';
import { countdown, dashboard, dateTime, remaining } from './client';

export function Blocked({ view, elapsed, error }: { view: View; elapsed: number; error?: string }) {
  const source = location.hash.slice(1);
  let host = '';
  try {
    const url = new URL(source);
    if (url.protocol === 'https:' || url.protocol === 'http:') host = url.hostname;
  } catch {
    // Opening the extension page directly does not provide a blocked destination.
  }
  const { sessions, windows } = blockingMatches(view.state.sessions, view.active, view.state.config.exceptions, source);
  const strict = sessions.some(item => item.strict);
  const left = Math.max(0, ...sessions.map(item => remaining(item, view, elapsed)), ...windows.map(item => item.end - view.wall - elapsed));
  return <main className="blocked card stack">
    <Brand />
    <Notice>{error || view.error}</Notice>
    <Badge tone={strict ? 'strict' : 'neutral'}>{strict ? 'Strict Mode' : left ? 'Website blocked' : 'No matching active block'}</Badge>
    <h1>{host || 'FocusLock'}</h1>
    <p>You're choosing your goals over distractions.</p>
    {left > 0 && <><time className="timer">{countdown(left)}</time><p>Blocking until {dateTime(view.wall + elapsed + left)}.</p></>}
    {!left && host && <p className="muted">If your session has ended, reopen the original address from your history or enter it again.</p>}
    <button onClick={dashboard}>Open dashboard</button>
  </main>;
}
