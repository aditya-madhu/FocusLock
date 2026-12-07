import { useState, type FormEvent } from 'react';
import { blockingMatches } from '../blocking/rules';
import type { Draft, View } from '../messaging/protocol';
import { type Config, type Schedule } from '../storage/schema';
import { dateTime, list, type Send } from './client';
import { Badge, Section } from './components';

export type Start = (draft: Draft, title: string, editTargets?: boolean) => void;
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];

export function Websites({ view, send, start }: { view: View; send: Send; start: Start }) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<string>();
  const [website, setWebsite] = useState('');
  const [exception, setException] = useState('');
  const { config } = view.state;
  async function save(event: FormEvent) {
    event.preventDefault();
    await send({ type: 'website', previous: editing, value: website });
    setWebsite('');
    setEditing(undefined);
  }
  return <div className="columns">
    <Section title="Saved websites">
      <form className="stack" onSubmit={event => void save(event).catch(() => {})}>
        <label>{editing ? 'Edit website' : 'Add a domain or URL'}<input required value={website} onChange={event => setWebsite(event.target.value)} placeholder="example.com or example.com/shorts" /></label>
        <div className="actions">
          <button className="primary">{editing ? 'Save website' : 'Add website'}</button>
          {editing && <button type="button" onClick={() => { setEditing(undefined); setWebsite(''); }}>Cancel edit</button>}
        </div>
      </form>
      <label className="gap">Search websites<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search domains or paths" /></label>
      <div className="stack gap">
        {!config.websites.length && <p className="empty">Save a website to start an independent timer.</p>}
        {config.websites.filter(item => item.includes(search.toLowerCase())).map(item => {
          const matches = blockingMatches(view.state.sessions, view.active, config.exceptions, 'https://' + item);
          return <article key={item} className="item">
            <div className="split"><strong>{item}</strong><Badge tone={[...matches.sessions, ...matches.windows].some(item => item.strict) ? 'strict' : 'neutral'}>
              {matches.sessions.length || matches.windows.length ? 'Active' : 'Inactive'}
            </Badge></div>
            <div className="actions">
              <button onClick={() => start({ kind: 'block', minutes: config.preferences.minutes, targets: [item] }, 'Set website timer')}>Set timer</button>
              <button aria-label={'Edit ' + item} onClick={() => { setEditing(item); setWebsite(item); }}>Edit</button>
              <button aria-label={'Delete ' + item} onClick={() => void send({ type: 'website', previous: item }).catch(() => {})}>Delete</button>
            </div>
          </article>;
        })}
      </div>
    </Section>
    <Section title="Allowed domains">
      <p className="muted">Allowed domains stay accessible during normal blocks. Strict timers and schedules take precedence.</p>
      <form className="stack" onSubmit={event => {
        event.preventDefault();
        void send({ type: 'exception', value: exception, remove: false }).then(() => setException('')).catch(() => {});
      }}>
        <label>Domain<input required value={exception} onChange={event => setException(event.target.value)} placeholder="learn.example.com" /></label>
        <button>Add exception</button>
      </form>
      <div className="stack gap">
        {config.exceptions.map(item => <div className="item split" key={item}><strong>{item}</strong>
          <button onClick={() => void send({ type: 'exception', value: item, remove: true }).catch(() => {})}>Remove</button></div>)}
      </div>
    </Section>
  </div>;
}

export function Groups({ view, send, start }: { view: View; send: Send; start: Start }) {
  const { config } = view.state;
  const [editing, setEditing] = useState<Config['groups'][number]>();
  const [revision, setRevision] = useState(0);
  function reset() { setEditing(undefined); setRevision(value => value + 1); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await send({ type: 'group', value: {
      id: editing?.id ?? crypto.randomUUID(), name: String(data.get('name')), description: String(data.get('description')),
      targets: list(String(data.get('targets'))), minutes: Number(data.get('minutes')),
    } });
    reset();
  }

  return <div className="columns">
    <Section title="Website groups">
      <div className="stack">
        {!config.groups.length && <p className="empty">Group sites you want to block together.</p>}
        {config.groups.map(group => <article className="item" key={group.id}>
          <div className="split"><strong>{group.name}</strong>
            <Badge>{view.state.sessions.some(session => session.group === group.id) ||
              view.active.some(window => config.schedules.some(schedule => window.id.startsWith(schedule.id + '@') &&
                schedule.groups.includes(group.id))) ? 'Active' : 'Inactive'}</Badge></div>
          {group.description && <p>{group.description}</p>}
          <p className="muted">{group.targets.join(', ')} · {group.minutes} min</p>
          <div className="actions">
            <button onClick={() => start({ kind: 'block', group: group.id, minutes: group.minutes }, 'Block ' + group.name)}>Start timer</button>
            <button onClick={() => setEditing(group)}>Edit</button>
            <button onClick={() => void send({ type: 'removeGroup', id: group.id }).catch(() => {})}>Delete</button>
          </div>
        </article>)}
      </div>
    </Section>
    <Section title={editing ? 'Edit group' : 'Create group'}>
      <form className="stack" key={editing?.id ?? revision} onSubmit={event => void save(event).catch(() => {})}>
        <label>Name<input name="name" required maxLength={60} defaultValue={editing?.name} placeholder="Social media" /></label>
        <label>Description<input name="description" maxLength={240} defaultValue={editing?.description} /></label>
        <label>Websites, one per line<textarea name="targets" required defaultValue={editing?.targets.join('\n')} /></label>
        <label>Activation duration in minutes<input type="number" name="minutes" min="1" max="10080" required defaultValue={editing?.minutes ?? config.preferences.minutes} /></label>
        <div className="actions"><button className="primary">Save group</button>{editing && <button type="button" onClick={reset}>Cancel</button>}</div>
      </form>
    </Section>
  </div>;
}

export function Schedules({ view, send }: { view: View; send: Send }) {
  const { config } = view.state;
  const [editing, setEditing] = useState<Schedule>();
  const [revision, setRevision] = useState(0);
  const active = new Map(view.active.map(window => [window.id.split('@', 1)[0], window]));
  const editingLocked = editing && active.get(editing.id)?.strict;
  function reset() { setEditing(undefined); setRevision(value => value + 1); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    await send({ type: 'schedule', value: {
      id: editing?.id ?? crypto.randomUUID(), name: String(data.get('name')), enabled: data.has('enabled'),
      strict: data.has('strict'),
      days: data.getAll('days').map(Number), start: String(data.get('start')), end: String(data.get('end')),
      targets: list(String(data.get('targets'))), groups: data.getAll('groups').map(String),
    } });
    reset();
  }
  return <div className="stack">
    <Section title="Weekly schedule">
      <p className="muted">Times follow your device's local time zone. An end time earlier than the start runs overnight.</p>
      <div className="week" aria-label="Weekly schedule">
        {weekOrder.map(day => <div key={day}><strong>{weekdays[day]}</strong>
          {config.schedules.filter(item => item.days.includes(day)).sort((a, b) => a.start.localeCompare(b.start))
            .map(item => <button className={item.enabled ? 'week-slot' : 'week-slot paused'} key={item.id}
              disabled={active.get(item.id)?.strict} onClick={() => setEditing(item)}>
              {item.name}<small>{item.start}–{item.end}{item.end < item.start ? ' +1 day' : ''}</small>
            </button>)}
        </div>)}
      </div>
    </Section>
    <div className="columns">
      <Section title="Schedules">
        <div className="stack">
          {!config.schedules.length && <p className="empty">Create a recurring schedule to block distractions automatically.</p>}
          {config.schedules.map(item => {
            const window = active.get(item.id);
            return <article className="item" key={item.id}>
              <div className="split"><strong>{item.name}</strong>
                <Badge tone={item.strict ? 'strict' : 'neutral'}>{item.strict ? 'Strict · ' : ''}{window ? 'Active' : item.enabled ? 'Enabled' : 'Paused'}</Badge></div>
              <p className="muted">{weekOrder.filter(day => item.days.includes(day)).map(day => weekdays[day]).join(', ')} · {item.start}–{item.end}</p>
              {window?.strict ? <p className="muted">Locked until {dateTime(window.end)}.</p> : <div className="actions">
                <button onClick={() => setEditing(item)}>Edit</button>
                <button onClick={() => void send({ type: 'schedule', value: { ...item, enabled: !item.enabled } }).catch(() => {})}>{item.enabled ? 'Pause' : 'Enable'}</button>
                <button onClick={() => void send({ type: 'removeSchedule', id: item.id }).catch(() => {})}>Delete</button>
              </div>}
            </article>;
          })}
        </div>
      </Section>
      <Section title={editing ? 'Edit schedule' : 'Create schedule'}>
        <form key={editing?.id ?? revision} className="stack" onSubmit={event => void save(event).catch(() => {})}>
          <label>Name<input name="name" required maxLength={60} defaultValue={editing?.name} placeholder="Morning focus" /></label>
          <fieldset><legend>Days</legend><div className="days">{weekOrder.map(day => <label className="check" key={day}>
            <input name="days" type="checkbox" value={day} defaultChecked={editing?.days.includes(day)} />{weekdays[day]}
          </label>)}</div></fieldset>
          <div className="form-grid">
            <label>Start time<input name="start" required type="time" defaultValue={editing?.start ?? '09:00'} /></label>
            <label>End time<input name="end" required type="time" defaultValue={editing?.end ?? '12:00'} /></label>
          </div>
          <label>Websites, one per line<textarea name="targets" defaultValue={editing?.targets.join('\n')} /></label>
          {config.groups.length > 0 && <fieldset><legend>Website groups</legend>{config.groups.map(group =>
            <label key={group.id} className="check"><input name="groups" type="checkbox" value={group.id} defaultChecked={editing?.groups.includes(group.id)} />{group.name}</label>)}</fieldset>}
          <label className="check"><input type="checkbox" name="enabled" defaultChecked={editing?.enabled ?? true} /> Enable schedule</label>
          <label className="check"><input type="checkbox" name="strict" aria-describedby="schedule-strict-details" defaultChecked={editing?.strict ?? false} /> Enable Strict Mode</label>
          <p id="schedule-strict-details" className="muted">While this schedule runs, it overrides allowed domains and stays locked until the end time.</p>
          {editingLocked && <p role="status" className="muted">This schedule is now active and locked until its current window ends.</p>}
          <div className="actions"><button className="primary" disabled={editingLocked}>Save schedule</button>{editing && <button type="button" onClick={reset}>Cancel</button>}</div>
        </form>
      </Section>
    </div>
  </div>;
}
