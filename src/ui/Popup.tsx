import { useState } from 'react';
import { navigationHost } from '../blocking/targets';
import type { Draft, View } from '../messaging/protocol';
import { Badge, Brand, Launch, Notice } from './components';
import { countdown, dashboard, remaining, type Send } from './client';

export function Popup({ view, elapsed, send, error }: { view: View; elapsed: number; send: Send; error?: string }) {
  const [launch, setLaunch] = useState<{ draft: Draft; title: string; edit?: boolean }>();
  const [localError, setLocalError] = useState('');
  const preferences = view.state.config.preferences;
  const sessions = view.state.sessions.filter(item => item.targets.length > 0);
  const strictActive = [...sessions, ...view.active].some(item => item.strict);
  const targetCount = new Set([...sessions.flatMap(item => item.targets), ...view.active.flatMap(item => item.targets)]).size;
  const next = Math.min(...view.state.sessions.map(item => remaining(item, view, elapsed)),
    ...view.active.map(item => item.end - view.wall - elapsed));
  async function quickBlock() {
    setLocalError('');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.url) throw new Error('Open a website in the current tab first.');
      const host = navigationHost(tab.url);
      setLaunch({ draft: { kind: 'block', minutes: preferences.minutes, targets: [host] }, title: 'Quick block current website' });
    } catch (error) {
      setLocalError((error as Error).message);
    }
  }

  return <main className="popup stack">
    <div className="split"><Brand /><Badge tone={strictActive ? 'strict' : 'neutral'}>
      {strictActive ? 'Strict active' : preferences.strict ? 'Strict default' : 'Normal mode'}
    </Badge></div>
    <Notice>{error || view.error || localError}</Notice>
    <section className="hero">
      <p>{targetCount ? 'Blocking active' : view.state.sessions.length ? 'Pomodoro break' : 'Ready to focus'}</p>
      <h1 className="timer">{Number.isFinite(next) ? countdown(next) : 'No active timer'}</h1>
      <p>{targetCount} blocking {targetCount === 1 ? 'target' : 'targets'}</p>
    </section>
    <button className="primary" onClick={() => void quickBlock()}>Quick block current website</button>
    <button onClick={() => setLaunch({ draft: { kind: 'focus', minutes: preferences.minutes, targets: [] }, title: 'Start focus session', edit: true })}>Start focus session</button>
    <button className="quiet" onClick={dashboard}>Open dashboard →</button>
    {launch && <Launch title={launch.title} initial={launch.draft} editTargets={launch.edit} strict={preferences.strict} send={send} close={() => setLaunch(undefined)} />}
  </main>;
}
