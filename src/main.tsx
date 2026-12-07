import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Blocked } from './ui/Blocked';
import { Dashboard } from './ui/Dashboard';
import { Popup } from './ui/Popup';
import { Brand, Notice } from './ui/components';
import { useFocusLock } from './ui/client';
import './style.css';

function App() {
  const { view, elapsed, send, error } = useFocusLock();
  const surface = document.documentElement.dataset.surface;
  const theme = view?.state.config.preferences.theme ?? 'system';
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  if (!view) return <main className={surface === 'popup' ? 'popup stack' : 'workspace stack'}>
    <Brand />
    {error ? <><Notice>{error}</Notice><button onClick={() => void send({ type: 'get' }).catch(() => {})}>Retry</button></> :
      <p role="status">Loading FocusLock…</p>}
  </main>;
  if (surface === 'popup') return <Popup view={view} elapsed={elapsed} send={send} error={error} />;
  if (surface === 'blocked') return <Blocked view={view} elapsed={elapsed} error={error} />;
  return <Dashboard view={view} elapsed={elapsed} send={send} error={error} />;
}

createRoot(document.getElementById('root')!).render(<App />);
