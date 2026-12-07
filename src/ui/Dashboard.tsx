import { useState, type FormEvent } from 'react';
import { statistics } from '../background/statistics';
import { blockedTemplateIds, blockedTemplates, type BlockedTemplate } from '../blocked-templates';
import type { Draft, View } from '../messaging/protocol';
import { configuration, type Preferences } from '../storage/schema';
import { compactDuration, dateTime, type Send } from './client';
import { Badge, Brand, Launch, Notice, Section, SessionList } from './components';
import { Groups, Schedules, Websites, type Start } from './management';

const pages = ['Overview', 'Websites', 'Groups', 'Focus Sessions', 'Schedules', 'Statistics', 'Settings'] as const;
type Page = typeof pages[number];
const navIcons = ['◈', '⊙', '▦', '◷', '▤', '▥', '⚙'];

function Settings({ view, send }: { view: View; send: Send }) {
  const preferences = view.state.config.preferences;
  const [status, setStatus] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const theme = String(data.get('theme')) as Preferences['theme'];
    await send({ type: 'preferences', value: {
      theme, minutes: Number(data.get('minutes')), strict: data.has('strict'), notifications: data.has('notifications'),
      blockedTemplate: String(data.get('blockedTemplate')) as BlockedTemplate,
      focus: Number(data.get('focus')), shortBreak: Number(data.get('shortBreak')), longBreak: Number(data.get('longBreak')),
    } });
    setStatus('Preferences saved.');
  }
  function exportData() {
    const contents = JSON.stringify(view.state, null, 2);
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const file = document.createElement('a');
    file.href = url;
    file.download = 'focuslock-backup.json';
    file.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus('Backup exported.');
  }
  async function importData(file: File) {
    if (file.size > 8_000_000) throw new Error('The backup file is too large.');
    const data: unknown = JSON.parse(await file.text());
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1 || !('config' in data)) {
      throw new Error('Choose a FocusLock version 1 backup.');
    }
    const config = configuration.safeParse(data.config);
    if (!config.success) throw new Error('The backup contains invalid settings or website data.');
    await send({ type: 'import', value: config.data });
    setStatus('Configuration imported.');
  }
  return <div className="columns">
    <Section title="Preferences">
      <form className="stack" key={JSON.stringify(preferences)} onSubmit={event => void save(event).catch(() => {})}>
        <label>Theme<select name="theme" defaultValue={preferences.theme}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label>Blocked-page template<select name="blockedTemplate" defaultValue={preferences.blockedTemplate}>
          {blockedTemplateIds.map(id => <option key={id} value={id}>{blockedTemplates[id].name}{blockedTemplates[id].gate ? ' · GATE 2027' : ''}</option>)}
        </select></label>
        <label>Default timer in minutes<input type="number" name="minutes" min="1" max="10080" required defaultValue={preferences.minutes} /></label>
        <label className="check"><input type="checkbox" name="strict" defaultChecked={preferences.strict} /> Select Strict Mode by default</label>
        <label className="check"><input type="checkbox" name="notifications" defaultChecked={preferences.notifications} /> Enable browser notifications</label>
        <fieldset><legend>Pomodoro durations in minutes</legend>
          <div className="form-grid">
            <label>Focus<input type="number" name="focus" min="1" max="10080" required defaultValue={preferences.focus} /></label>
            <label>Short break<input type="number" name="shortBreak" min="1" max="10080" required defaultValue={preferences.shortBreak} /></label>
            <label>Long break<input type="number" name="longBreak" min="1" max="10080" required defaultValue={preferences.longBreak} /></label>
          </div>
        </fieldset>
        <button className="primary">Save preferences</button>
      </form>
    </Section>
    <div className="stack">
      <Section title="Local data">
        <p className="muted">FocusLock stores configuration and session records on this Edge profile. It sends no browsing data to a server.</p>
        <p>Import replaces saved websites, groups, schedules, exceptions and preferences. Active commitments and local history are preserved.</p>
        <div className="stack">
          <button onClick={exportData}>Export backup</button>
          <label>Import configuration<input type="file" accept=".json,application/json" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importData(file).catch(error => setStatus((error as Error).message));
          }} /></label>
        </div>
        <p role="status">{status}</p>
      </Section>
      <Section title="Emergency recovery">
        <p>Export a backup if the dashboard opens. Check site access in Edge, then reload the extension from <code>edge://extensions</code>. Use the same extension directory to retain its storage.</p>
        <p>For persistent corruption, follow the recovery steps in the project README. Strict Mode applies to FocusLock controls in this profile.</p>
        <button onClick={() => void send({ type: 'repair' }).then(result =>
          setStatus(result.view.error ?? 'Blocking rules reconciled.')).catch(() => {})}>Reconcile blocking rules</button>
      </Section>
    </div>
  </div>;
}

function Statistics({ view }: { view: View }) {
  const stats = statistics(view.state.history, view.wall);
  const max = Math.max(1, ...stats.daily.map(day => day.duration));
  return <div className="stack">
    <div className="metrics">
      <Section title="Total focus time"><strong>{compactDuration(stats.total)}</strong></Section>
      <Section title="Completed focus sessions"><strong>{stats.completed}</strong></Section>
      <Section title="Current streak"><strong>{stats.streak} {stats.streak === 1 ? 'day' : 'days'}</strong></Section>
    </div>
    <div className="columns">
      <Section title="Last seven days">
        <p>{compactDuration(stats.week)} of focus</p>
        <div className="stack">{stats.daily.map(day => <div className="trend" key={day.date}>
          <span>{new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(day.date)}</span>
          <progress max={max} value={day.duration} aria-label={new Date(day.date).toLocaleDateString() + ' focus duration'} />
          <span>{compactDuration(day.duration)}</span>
        </div>)}</div>
      </Section>
      <Section title="Milestones"><ul className="plain">{stats.milestones.map(([label, reached]) => <li className="split" key={label}>{label}
        <Badge tone={reached ? 'good' : 'neutral'}>{reached ? 'Reached' : 'In progress'}</Badge></li>)}</ul></Section>
    </div>
    <Section title="Most frequently blocked targets">
      {stats.sites.length ? <ul className="plain">{stats.sites.map(([site, count]) => <li className="split" key={site}>{site}<span>{count} sessions</span></li>)}</ul> :
        <p className="empty">Finished timer sessions will appear here.</p>}
      <p className="muted">Edge does not provide reliable production visit-attempt counts for these rules. FocusLock does not track attempted visits.</p>
    </Section>
  </div>;
}

function Overview({ view, elapsed, send, start }: { view: View; elapsed: number; send: Send; start: Start }) {
  const prefs = view.state.config.preferences;
  const targets = new Set([...view.state.sessions.flatMap(session => session.targets), ...view.active.flatMap(window => window.targets)]);
  return <div className="stack">
    <div className="hero">
      <div className="split"><div><p>{targets.size ? 'Blocking active' : 'Focus workspace'}</p>
        <h2>{targets.size ? 'Your focus time is protected.' : 'Make room for focused work.'}</h2></div>
        {[...view.state.sessions, ...view.active].some(item => item.strict) && <Badge tone="strict">Strict Mode active</Badge>}</div>
      <div className="actions">
        <button className="primary" onClick={() => start({ kind: 'focus', minutes: prefs.minutes, targets: [] }, 'Start focus session', true)}>Start focus session</button>
        <button onClick={() => start({ kind: 'block', minutes: prefs.minutes, targets: [] }, 'Block a website', true)}>Block a website</button>
      </div>
    </div>
    <div className="metrics">
      <Section title="Today's focus"><strong>{compactDuration(statistics(view.state.history, view.wall).today)}</strong></Section>
      <Section title="Active sessions"><strong>{view.state.sessions.length + view.active.length}</strong></Section>
      <Section title="Blocking targets"><strong>{targets.size}</strong></Section>
    </div>
    <Section title="Active sessions"><SessionList view={view} elapsed={elapsed} send={send} /></Section>
  </div>;
}

function FocusSessions({ view, elapsed, send, start }: { view: View; elapsed: number; send: Send; start: Start }) {
  const preferences = view.state.config.preferences;
  const history = [...view.state.history].reverse();
  const [show, setShow] = useState(15);
  return <div className="stack">
    <div className="columns">
      <Section title="Focus session">
        <p>Choose a duration and websites for a single focus period.</p>
        <button className="primary" onClick={() => start({ kind: 'focus', minutes: preferences.minutes, targets: [] }, 'Start focus session', true)}>Start focus session</button>
      </Section>
      <Section title="Pomodoro">
        <p>{preferences.focus} min focus · {preferences.shortBreak} min break · {preferences.longBreak} min long break after four completed focus periods.</p>
        <p className="muted">Pomodoro targets are active during focus periods. Breaks start automatically and each next focus period starts when you choose.</p>
        <p>{view.state.pomodoroCount} of 4 focus periods completed in this cycle</p>
        <button className="primary" disabled={view.state.sessions.some(item => item.kind === 'pomodoro' || item.kind === 'break')}
          onClick={() => start({ kind: 'pomodoro', minutes: preferences.focus, targets: [] }, 'Start Pomodoro', true)}>Start Pomodoro</button>
      </Section>
    </div>
    <Section title="Active sessions"><SessionList view={view} elapsed={elapsed} send={send} /></Section>
    <Section title="Upcoming scheduled sessions">
      {!view.upcoming.length && <p className="empty">No scheduled sessions in the next week.</p>}
      <ul className="plain">{view.upcoming.slice(0, 14).map(item => <li className="split" key={item.id}><strong>{item.name}</strong><time>{dateTime(item.start)}</time></li>)}</ul>
    </Section>
    <Section title="Session history">
      {!history.length && <p className="empty">Finished sessions will appear here.</p>}
      <div className="stack">{history.slice(0, show).map(item => <article className="item" key={item.session.id}>
        <div className="split"><strong>{item.session.targets.join(', ') || 'Pomodoro break'}</strong><Badge tone={item.completed ? 'good' : 'neutral'}>{item.completed ? 'Completed' : 'Ended early'}</Badge></div>
        <p className="muted">{compactDuration(item.ended - item.session.start)} · {item.session.strict ? 'Strict' : 'Normal'} · {item.session.kind}</p>
        <p>Started {dateTime(item.session.wallStart ?? item.session.start)} · Ended {dateTime((item.session.wallStart ?? item.session.start) + item.ended - item.session.start)}</p>
      </article>)}</div>
      {show < history.length && <button className="gap" onClick={() => setShow(show + 15)}>Show more</button>}
    </Section>
  </div>;
}

export function Dashboard({ view, elapsed, send, error }: { view: View; elapsed: number; send: Send; error?: string }) {
  const [page, setPage] = useState<Page>('Overview');
  const [launch, setLaunch] = useState<{ draft: Draft; title: string; editTargets?: boolean }>();
  const start: Start = (draft, title, editTargets) => setLaunch({ draft, title, editTargets });
  return <div className="shell">
    <aside><Brand /><nav aria-label="Dashboard">{pages.map((name, i) => <button
      aria-current={name === page ? 'page' : undefined} key={name} onClick={() => setPage(name)}>
      <span aria-hidden="true">{navIcons[i]}</span>{name}</button>)}</nav></aside>
    <main className="workspace">
      <header className="page-title"><h1>{page}</h1></header>
      <Notice>{error || view.error}</Notice>
      <Notice>{view.state.clock?.warning}</Notice>
      {view.state.recovery?.message && view.state.recovery.message !== view.error && <Notice>{view.state.recovery.message}</Notice>}
      {page === 'Overview' && <Overview view={view} elapsed={elapsed} send={send} start={start} />}
      {page === 'Websites' && <Websites view={view} send={send} start={start} />}
      {page === 'Groups' && <Groups view={view} send={send} start={start} />}
      {page === 'Focus Sessions' && <FocusSessions view={view} elapsed={elapsed} send={send} start={start} />}
      {page === 'Schedules' && <Schedules view={view} send={send} />}
      {page === 'Statistics' && <Statistics view={view} />}
      {page === 'Settings' && <Settings view={view} send={send} />}
      {launch && <Launch initial={launch.draft} title={launch.title} editTargets={launch.editTargets} strict={view.state.config.preferences.strict} send={send} close={() => setLaunch(undefined)} />}
    </main>
  </div>;
}
