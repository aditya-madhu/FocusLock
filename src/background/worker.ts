import { Controller } from './controller';
import { redirectOpenTabs } from './open-tabs';
import { Repository } from '../storage/repository';

// Edge implements the Chromium chrome namespace. Only extension pages can send commands.
const browser = chrome;
const WATCHDOG = 'focuslock-watchdog';
const DEADLINE = 'focuslock-deadline';
const origins = ['http://*/*', 'https://*/*'];
const blockedPage = browser.runtime.getURL('blocked.html');

const controller = new Controller({
  store: new Repository(browser.storage.local),
  rules: browser.declarativeNetRequest,
  wall: Date.now,
  mono: () => performance.now(),
  blockedPage,
  checkHostAccess: () => browser.permissions.contains({ origins }),
  enforceOpenTabs: ({ state, active }) => redirectOpenTabs(browser.tabs, state, active, blockedPage),
  wakeAfter: async delay => {
    if (!await browser.alarms.get(WATCHDOG)) await browser.alarms.create(WATCHDOG, { periodInMinutes: 1 });
    const wanted = Date.now() + delay;
    const existing = await browser.alarms.get(DEADLINE);
    if (!existing || existing.scheduledTime > wanted + 1000) await browser.alarms.create(DEADLINE, { when: wanted });
  },
  notify: async (id, message) => {
    await browser.notifications.create(id, {
      type: 'basic', iconUrl: browser.runtime.getURL('icons/128.png'), title: 'FocusLock', message,
    });
  },
});

function reconcile(checkOpenTabs = false) {
  void controller.dispatch({ type: 'get' }, checkOpenTabs).then(result => {
    if (!result.ok) console.error('FocusLock reconciliation:', result.error);
    else if (result.view.error) console.warn('FocusLock reconciliation:', result.view.error);
  });
}

browser.runtime.onMessage.addListener((input: unknown, sender, respond) => {
  if (sender.id !== browser.runtime.id || !sender.url) return false;
  const page = sender.url.split(/[?#]/, 1)[0];
  const samePage = (name: string) => page === browser.runtime.getURL(name + '.html');
  if (samePage('blocked')) {
    if (typeof input !== 'object' || input === null || !('type' in input) || input.type !== 'get') return false;
  } else if (!samePage('popup') && !samePage('dashboard')) {
    return false;
  }
  void controller.dispatch(input).then(respond);
  return true;
});

browser.runtime.onInstalled.addListener(() => reconcile(true));
browser.runtime.onStartup.addListener(() => reconcile(true));
browser.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === WATCHDOG || alarm.name === DEADLINE) reconcile();
});
browser.permissions.onAdded.addListener(() => reconcile(true));
browser.permissions.onRemoved.addListener(() => reconcile());
void browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);
void browser.alarms.get(WATCHDOG).then(alarm => {
  if (!alarm) return browser.alarms.create(WATCHDOG, { periodInMinutes: 1 });
}).catch(console.error);
reconcile();
