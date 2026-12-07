// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Dashboard } from '../../src/ui/Dashboard';
import { Popup } from '../../src/ui/Popup';
import { defaults, MINUTE } from '../../src/storage/schema';
import { countdown, remaining, type Send } from '../../src/ui/client';
import type { View } from '../../src/messaging/protocol';

const wall = new Date(2025, 5, 2, 10, 0).getTime();
const makeView = (): View => ({ state: defaults(), active: [], upcoming: [], wall, effective: wall });
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(cleanup);

it('renders the popup and opens the focus form', () => {
  const view = makeView();
  const send = vi.fn<Send>();
  render(<Popup view={view} send={send} elapsed={0} />);
  expect(screen.getByRole('heading', { name: 'No active timer' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Start focus session' }));
  expect(screen.getByRole('dialog')).toBeVisible();
  expect(screen.getByLabelText('Duration')).toHaveValue('30');
});

it('updates the displayed countdown from the deadline and hides Strict Mode edit/end controls', () => {
  const view = makeView();
  const session = { id: crypto.randomUUID(), kind: 'block' as const, strict: true, targets: ['example.com'],
    start: wall, end: wall + 120 * MINUTE, wallEnd: wall + 120 * MINUTE };
  view.state.sessions.push(session);
  const send = vi.fn<Send>();
  const { rerender } = render(<Dashboard view={view} elapsed={0} send={send} />);
  expect(screen.getByText('02h 00m 00s')).toBeVisible();
  rerender(<Dashboard view={view} elapsed={1000} send={send} />);
  expect(screen.getByText('01h 59m 59s')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Edit session' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'End session' })).not.toBeInTheDocument();
  expect(countdown(remaining(session, view, 121 * MINUTE))).toBe('00h 00m 00s');
});

it('navigates dashboards and sends a changed theme preference', async () => {
  const view = makeView();
  const send = vi.fn<Send>().mockResolvedValue({ ok: true, view });
  render(<Dashboard view={view} elapsed={0} send={send} />);
  fireEvent.click(screen.getByRole('button', { name: 'Schedules' }));
  expect(screen.getByRole('heading', { name: 'Weekly schedule' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'dark' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
  await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'preferences', value: { ...view.state.config.preferences, theme: 'dark' } }));
});

it('validates a malformed website and requires the Strict Mode checkbox', async () => {
  const view = makeView();
  const token = crypto.randomUUID();
  const send = vi.fn<Send>().mockResolvedValue({ ok: true, view, quote: { token, minutes: 30, session: {
    id: crypto.randomUUID(), kind: 'focus', strict: true, targets: ['example.com'], start: wall, end: wall + 30 * MINUTE, wallEnd: wall + 30 * MINUTE,
  } } });
  render(<Popup view={view} send={send} elapsed={0} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start focus session' }));
  fireEvent.change(screen.getByLabelText('Websites, one per line'), { target: { value: '*.example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Enter an HTTP(S) website'));
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Websites, one per line'), { target: { value: 'example.com' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Enable Strict Mode' }));
  fireEvent.click(screen.getByRole('button', { name: 'Review commitment' }));
  const commit = await screen.findByRole('button', { name: 'START STRICT SESSION' });
  expect(commit).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /I understand/ }));
  fireEvent.click(commit);
  await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'commit', token, confirmed: true }));
});
