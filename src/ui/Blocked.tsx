import { blockingMatches } from '../blocking/rules';
import { blockedTemplates } from '../blocked-templates';
import type { View } from '../messaging/protocol';
import { Badge, Brand, Notice } from './components';
import { countdown, dashboard, dateTime, remaining } from './client';
import './blocked-page.css';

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
  const strict = sessions.some(item => item.strict && remaining(item, view, elapsed) > 0) ||
    windows.some(item => item.strict && item.end > view.wall + elapsed);
  const left = Math.max(0, ...sessions.map(item => remaining(item, view, elapsed)), ...windows.map(item => item.end - view.wall - elapsed));
  const templateId = view.state.config.preferences.blockedTemplate;
  const template = blockedTemplates[templateId];
  const deadline = new Date(view.wall + elapsed + left);
  const status = left ? strict ? 'Strict Mode active' : 'Website blocked' : 'No matching active block';

  return <main className="block-preview" data-template={templateId}>
    <header className="block-header">
      <Brand />
      <Badge tone={strict && left ? 'strict' : 'neutral'}>{status}</Badge>
    </header>
    <Notice>{error || view.error}</Notice>
    {left > 0 ? <div className="block-body">
      <section className="block-message">
        {template.gate && <span className="block-tag">GATE 2027 · CS &amp; IT</span>}
        <h1>{template.heading}</h1>
        {template.prompt && <p>{template.prompt}</p>}
        {template.choices && <ul className="block-choices">{template.choices.map(choice => <li key={choice}>{choice}</li>)}</ul>}
      </section>
      <section className="block-timing" aria-label="Block countdown">
        {template.task && <div className="block-task"><strong>After the question</strong><p>{template.task}</p></div>}
        {template.recall && <div className="block-task"><strong>Recall drill</strong>
          <ol>{template.recall.map(step => <li key={step}>{step}</li>)}</ol>
        </div>}
        <time className="block-countdown">{countdown(left)}</time>
        <span>Remaining</span>
      </section>
    </div> : <div className="block-body block-idle">
      <section className="block-message">
        <h1>{host ? 'This site is currently unblocked.' : 'FocusLock'}</h1>
        {host && <p>Reopen the original address from your history or enter it again.</p>}
      </section>
    </div>}
    <footer className="block-footer">
      <div>
        {host && <p>{left ? 'Blocked site' : 'Website'} <strong>{host}</strong></p>}
        {left > 0 && <p>Available at <time dateTime={deadline.toISOString()}><strong>{dateTime(deadline.getTime())}</strong></time></p>}
      </div>
      <button onClick={dashboard}>Open dashboard</button>
    </footer>
  </main>;
}
