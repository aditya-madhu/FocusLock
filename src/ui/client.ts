import { useCallback, useEffect, useRef, useState } from 'react';
import type { Request, Response, View } from '../messaging/protocol';
import type { Session } from '../storage/schema';

export type Send = (request: Request) => Promise<Extract<Response, { ok: true }>>;

export function useFocusLock() {
  const [view, setView] = useState<View>();
  const [error, setError] = useState('');
  const [stamp, setStamp] = useState(() => performance.now());
  const received = useRef(performance.now());
  const order = useRef(0);
  const send = useCallback<Send>(async request => {
    const sequence = ++order.current;
    try {
      const response: Response = await chrome.runtime.sendMessage(request);
      if (!response?.ok) throw new Error(response?.error ?? 'FocusLock’s background worker did not respond.');
      if (sequence === order.current) {
        received.current = performance.now();
        setStamp(received.current);
        setView(response.view);
        setError('');
      }
      return response;
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      if (sequence === order.current) setError(failure.message);
      throw failure;
    }
  }, []);

  useEffect(() => {
    const poll = () => { if (!document.hidden) void send({ type: 'get' }).catch(() => {}); };
    poll();
    const refresh = window.setInterval(poll, 12_000);
    const tick = window.setInterval(() => { if (!document.hidden) setStamp(performance.now()); }, 1000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      clearInterval(refresh);
      clearInterval(tick);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [send]);

  return { view, error, send, elapsed: Math.max(0, stamp - received.current) };
}

export function remaining(session: Session, view: View, elapsed: number): number {
  return Math.max(0, session.end - (session.strict ? view.effective : view.wall) - elapsed);
}

export function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  const pad = (integer: number) => String(integer).padStart(2, '0');
  return pad(Math.floor(seconds / 3600)) + 'h ' + pad(Math.floor(seconds / 60) % 60) + 'm ' + pad(seconds % 60) + 's';
}

export const dateTime = (value: number) => new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium', timeStyle: 'long',
}).format(value);
export const compactDuration = (duration: number) => {
  const minutes = Math.floor(duration / 60_000);
  return Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm';
};

export function list(value: string) {
  return value.split(/[,\n]+/).map(item => item.trim()).filter(Boolean);
}

export function dashboard() {
  void chrome.runtime.openOptionsPage();
}
