import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { normalizeTarget } from '../blocking/targets';
import type { Draft, Quote, View } from '../messaging/protocol';
import { duration, MINUTE, type Session } from '../storage/schema';
import { countdown, dateTime, list, remaining, type Send } from './client';

export function Brand() {
  return <div className="brand"><img src="./icons/48.png" alt="" /><strong>Focus<span>Lock</span></strong></div>;
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'strict' | 'good' }) {
  return <span className={'badge ' + tone}>{children}</span>;
}

export function Notice({ children }: { children?: ReactNode }) {
  return children ? <p role="alert" className="notice">{children}</p> : null;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="card"><h2>{title}</h2>{children}</section>;
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={event => { event.preventDefault(); close(); }}>
    <div className="split"><h2 id={id}>{title}</h2><button type="button" className="quiet" onClick={close} aria-label="Close">×</button></div>
    {children}
  </dialog>;
}

interface LaunchProps {
  initial: Draft;
  strict: boolean;
  title: string;
  send: Send;
  close: () => void;
  editTargets?: boolean;
}

export function Launch({ initial, strict, title, send, close, editTargets }: LaunchProps) {
  const presets = [15, 30, 60, 120];
  const [preset, setPreset] = useState(presets.includes(initial.minutes) ? String(initial.minutes) : 'custom');
  const [hours, setHours] = useState(String(Math.floor(initial.minutes / 60)));
  const [mins, setMins] = useState(String(initial.minutes % 60));
  const [value, setValue] = useState(initial.targets?.join('\n') ?? '');
  const [locked, setLocked] = useState(strict);
  const [quote, setQuote] = useState<Quote>();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const minutes = preset === 'custom' ? Number(hours) * 60 + Number(mins) : Number(preset);
  const validDuration = duration.safeParse(minutes).success;
  const titleText = quote ? 'Confirm Strict Mode' : title;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (quote) {
        if (!confirmed) return;
        const response = await send({ type: 'commit', token: quote.token, confirmed: true });
        if (response.view.error) setError(response.view.error);
        close();
        return;
      }
      if (!validDuration) throw new Error('Enter a duration from one minute to seven days.');
      const draft = { ...initial, minutes, targets: initial.group ? undefined : list(value).map(normalizeTarget) };
      if (!initial.group && !draft.targets?.length) throw new Error('Enter at least one website.');
      const response = await send(locked ? { type: 'quote', draft } : { type: 'start', draft });
      if (response.quote) setQuote(response.quote);
      else close();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={titleText} close={close}>
    <form onSubmit={event => void submit(event)} className="stack">
      <Notice>{error}</Notice>
      {quote ? <>
        <div className="notice">This commitment cannot be changed or cancelled through FocusLock until it expires.</div>
        <dl className="details">
          <dt>Websites</dt><dd>{quote.session.targets.join(', ')}</dd>
          <dt>Duration</dt><dd>{countdown(quote.minutes * MINUTE)}</dd>
          <dt>Expiration</dt><dd>{dateTime(quote.session.wallEnd)}</dd>
          <dt>Subdomains</dt><dd>Included</dd>
          <dt>Website group</dt><dd>{quote.groupName ?? 'None'}</dd>
        </dl>
        <p className="muted">The deadline is fixed when this review opens. Confirm within two minutes or request a fresh review.</p>
        <label className="check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          I understand that Strict Mode prevents me from changing or cancelling this session through FocusLock until the timer expires.
        </label>
        <div className="actions">
          <button type="button" onClick={() => { setQuote(undefined); setConfirmed(false); setError(''); }}>Back</button>
          <button className="primary" disabled={!confirmed || busy}>START STRICT SESSION</button>
        </div>
      </> : <>
        {editTargets ? <label>Websites, one per line<textarea required value={value} onChange={event => setValue(event.target.value)} /></label>
          : value && <p className="target-label">{value}</p>}
        <label>Duration<select value={preset} onChange={event => setPreset(event.target.value)}>
          <option value="15">15 minutes</option><option value="30">30 minutes</option>
          <option value="60">1 hour</option><option value="120">2 hours</option><option value="custom">Custom duration</option>
        </select></label>
        {preset === 'custom' && <div className="form-grid">
          <label>Hours<input type="number" min="0" max="168" required value={hours} onChange={event => setHours(event.target.value)} /></label>
          <label>Minutes<input type="number" min="0" max="59" required value={mins} onChange={event => setMins(event.target.value)} /></label>
        </div>}
        {validDuration && <p className="muted">Estimated end · {dateTime(Date.now() + minutes * MINUTE)}</p>}
        <label className="check"><input type="checkbox" checked={locked} onChange={event => setLocked(event.target.checked)} /> Enable Strict Mode</label>
        <button className="primary" disabled={!validDuration || busy}>{locked ? 'Review commitment' : 'Start session'}</button>
      </>}
    </form>
  </Modal>;
}

function EditSession({ session, send, close }: { session: Session; send: Send; close: () => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const time = String(data.get('minutes'));
    setBusy(true);
    try {
      await send({ type: 'edit', id: session.id, targets: list(String(data.get('targets'))),
        minutes: time ? Number(time) : undefined });
      close();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <Modal title="Edit session" close={close}><form className="stack" onSubmit={event => void submit(event)}>
    <Notice>{error}</Notice>
    <label>Websites<textarea name="targets" defaultValue={session.targets.join('\n')} required /></label>
    <label>New minutes from now (optional)<input name="minutes" type="number" min="1" max="10080" /></label>
    <button className="primary" disabled={busy}>Save changes</button>
  </form></Modal>;
}

export function SessionList({ view, elapsed, send }: { view: View; elapsed: number; send: Send }) {
  const [edit, setEdit] = useState<Session>();
  return <div className="stack">
    {!view.state.sessions.length && !view.active.length && <p className="empty">No active sessions.</p>}
    {view.state.sessions.map(session => <article className="item session" key={session.id}>
      <div className="split">
        <strong>{session.kind === 'break' ? 'Pomodoro break' : session.targets.join(', ')}</strong>
        <Badge tone={session.strict ? 'strict' : 'neutral'}>{session.strict ? 'Strict' : 'Normal'}</Badge>
      </div>
      <div className="split"><time className="timer">{countdown(remaining(session, view, elapsed))}</time>
        <span className="muted">Ends {dateTime(view.wall + session.end - (session.strict ? view.effective : view.wall))}</span>
      </div>
      {session.strict ? <small className="muted">Changes unlock after expiration.</small> :
        <div className="actions">
          {session.kind !== 'break' && <button onClick={() => setEdit(session)}>Edit session</button>}
          <button onClick={() => void send({ type: 'end', id: session.id }).catch(() => {})}>End session</button>
        </div>}
    </article>)}
    {view.active.map(window => <article key={window.id} className="item">
      <div className="split"><strong>{window.name}</strong><Badge tone={window.strict ? 'strict' : 'neutral'}>{window.strict ? 'Strict schedule' : 'Schedule'}</Badge></div>
      <p>{window.targets.join(', ')}</p><time className="timer">{countdown(window.end - view.wall - elapsed)}</time>
    </article>)}
    {edit && <EditSession session={edit} send={send} close={() => setEdit(undefined)} />}
  </div>;
}
