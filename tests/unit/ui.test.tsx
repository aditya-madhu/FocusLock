// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Dashboard } from '../../src/ui/Dashboard';
import { Blocked } from '../../src/ui/Blocked';
import { blockedTemplateIds, blockedTemplates } from '../../src/blocked-templates';
import { Popup } from '../../src/ui/Popup';
import { Schedules } from '../../src/ui/management';
import { defaults, MINUTE, preferences } from '../../src/storage/schema';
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

it('lets the user enable Strict Mode when creating a schedule', async () => {
  const view = makeView();
  const send = vi.fn<Send>().mockResolvedValue({ ok: true, view });
  render(<Schedules view={view} send={send} />);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Study' } });
  fireEvent.click(screen.getByLabelText('Mon'));
  fireEvent.change(screen.getByLabelText('Websites, one per line'), { target: { value: 'x.com' } });
  fireEvent.click(screen.getByLabelText('Enable Strict Mode'));
  fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }));
  await waitFor(() => expect(send).toHaveBeenCalledWith({
    type: 'schedule',
    value: expect.objectContaining({ name: 'Study', days: [1], strict: true, targets: ['x.com'] }),
  }));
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
  fireEvent.change(screen.getByLabelText('Blocked-page template'), { target: { value: 'revision-desk' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
  await waitFor(() => expect(send).toHaveBeenCalledWith({ type: 'preferences', value: { ...view.state.config.preferences, theme: 'dark', blockedTemplate: 'revision-desk' } }));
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

it.each(blockedTemplateIds)('renders the %s template with the same strict countdown', id => {
  const view = makeView();
  view.state.config.preferences.blockedTemplate = id;
  view.state.sessions.push({ id: crypto.randomUUID(), kind: 'block', strict: true, targets: ['example.com'],
    start: wall, end: wall + 25 * MINUTE, wallEnd: wall + 25 * MINUTE });
  history.replaceState(null, '', '#https://example.com/study');
  try {
    const { rerender } = render(<Blocked view={view} elapsed={0} />);
    expect(screen.getByRole('heading', { name: blockedTemplates[id].heading })).toBeVisible();
    expect(screen.getByText('Strict Mode active')).toBeVisible();
    expect(screen.getByText('00h 25m 00s')).toBeVisible();
    expect(screen.getByText('example.com')).toBeVisible();
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Open dashboard']);
    rerender(<Blocked view={view} elapsed={25 * MINUTE} />);
    expect(screen.getByRole('heading', { name: 'This site is currently unblocked.' })).toBeVisible();
  } finally {
    history.replaceState(null, '', location.pathname);
  }
});
it('loads older settings with the default blocked-page template', () => {
  const { blockedTemplate, ...oldPreferences } = defaults().config.preferences;
  expect(preferences.parse(oldPreferences).blockedTemplate).toBe(blockedTemplate);
});
