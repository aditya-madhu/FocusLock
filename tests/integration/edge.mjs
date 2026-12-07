import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const edge = process.env.FOCUSLOCK_EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const extension = resolve('dist');
await readFile(join(extension, 'manifest.json'));

const temp = await mkdtemp(join(tmpdir(), 'focuslock-edge-'));
const profile = join(temp, 'profile');
await mkdir(profile);
const server = createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>FocusLock local fixture</title><h1>Fixture reached</h1>');
});
await new Promise((ready, reject) => server.listen(0, '127.0.0.1', ready).once('error', reject));
const origin = 'http://127.0.0.1:' + server.address().port;
let child;
let socket;

async function retry(callback, timeout = 12_000) {
  const start = Date.now();
  let error;
  do {
    try { return await callback(); } catch (failure) { error = failure; }
    await delay(150);
  } while (Date.now() - start < timeout);
  throw error;
}

function connect(url) {
  return new Promise((ready, reject) => {
    socket = new WebSocket(url);
    socket.addEventListener('open', ready, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
}

let sequence = 0;
function cdp(method, params = {}, sessionId) {
  return new Promise((ready, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => {
      socket.removeEventListener('message', onMessage);
      reject(new Error('CDP timeout for ' + method));
    }, 8000);
    function onMessage(event) {
      const data = JSON.parse(event.data);
      if (data.id !== id) return;
      clearTimeout(timeout);
      socket.removeEventListener('message', onMessage);
      if (data.error) reject(new Error(data.error.message));
      else ready(data.result);
    }
    socket.addEventListener('message', onMessage);
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
}

async function launch() {
  await rm(join(profile, 'DevToolsActivePort'), { force: true });
  child = spawn(edge, [
    '--user-data-dir=' + profile, '--remote-debugging-port=0', '--enable-unsafe-extension-debugging',
    '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-features=msEdgeShoppingAssistant,msEdgeSidebar',
    '--no-proxy-server', '--host-resolver-rules=MAP x.test 127.0.0.1, MAP www.x.test 127.0.0.1',
    '--load-extension=' + extension, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  let launchError;
  child.on('error', error => { launchError = error; });
  const [port, endpoint] = await retry(async () => {
    if (launchError) throw launchError;
    const info = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
    return info.trim().split(/\r?\n/);
  });
  await connect('ws://127.0.0.1:' + port + endpoint);
  return retry(async () => {
    const { targetInfos } = await cdp('Target.getTargets');
    const worker = targetInfos.find(target => target.type === 'service_worker' && target.url.endsWith('/worker.js'));
    if (!worker) throw new Error('FocusLock did not load into this Edge build. See the manual integration checks.');
    return new URL(worker.url).origin === 'null' ? worker.url.slice(0, -'/worker.js'.length) : new URL(worker.url).origin;
  });
}

async function closeBrowser() {
  if (!child || child.exitCode !== null) return;
  if (socket && socket.readyState === WebSocket.OPEN) {
    try { await cdp('Browser.close'); } catch { /* Edge can close the socket before replying. */ }
    socket.close();
  }
  if (child.exitCode !== null) return;
  await Promise.race([new Promise(done => child.once('exit', done)), delay(4000)]);
  if (child.exitCode === null) child.kill();
}

async function page() {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' });
  return (await cdp('Target.attachToTarget', { targetId, flatten: true })).sessionId;
}

async function js(sessionId, expression) {
  const result = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
  return result.result.value;
}

async function navigate(sessionId, url, expected) {
  const landing = await cdp('Page.navigate', { url }, sessionId);
  assert.equal(landing.errorText, undefined, landing.errorText);
  await retry(async () => {
    const actual = await js(sessionId, 'location.href');
    assert.ok(actual.startsWith(expected), 'Expected ' + expected + ', got ' + actual);
    assert.ok(await js(sessionId, 'document.body?.innerText.length > 0'));
  });
}

try {
  let base = await launch();
  let options = await page();
  await navigate(options, base + '/dashboard.html', base + '/dashboard.html');
  const send = (sessionId, input) => js(sessionId, 'chrome.runtime.sendMessage(' + JSON.stringify(input) + ')');
  const initial = await send(options, { type: 'get' });

  const popup = await page();
  const popupSize = { width: 150, height: 600, deviceScaleFactor: 1, mobile: false };
  await cdp('Emulation.setDeviceMetricsOverride', popupSize, popup);
  await navigate(popup, base + '/popup.html', base + '/popup.html');
  await retry(async () => assert.equal(await js(popup, 'document.querySelector(".timer")?.textContent'), 'No active timer'));
  // The document must request its full width even while the browser is using a narrow initial viewport.
  assert.equal(await js(popup, 'document.documentElement.getBoundingClientRect().width'), 350);
  await cdp('Emulation.setDeviceMetricsOverride', { ...popupSize, width: 350 }, popup);
  await retry(async () => assert.equal(await js(popup, 'document.documentElement.scrollWidth'), 350));

  const beforeImport = initial.view.state.config;
  const importBackup = async config => {
    const bytes = JSON.stringify({ version: 1, config });
    await js(options, '(() => { const transfer = new DataTransfer(); transfer.items.add(new File([' + JSON.stringify(bytes) + '], "backup.json", {type:"application/json"})); const field = document.querySelector("input[type=file]"); field.files = transfer.files; field.dispatchEvent(new Event("change", {bubbles:true})); })()');
  };
  await retry(async () => assert.ok(await js(options, '[...document.querySelectorAll("nav button")].some(b=>b.textContent.endsWith("Settings"))')));
  await js(options, '[...document.querySelectorAll("nav button")].find(b=>b.textContent.endsWith("Settings")).click()');
  await importBackup({ ...beforeImport, websites: ['study.example'] });
  await retry(async () => assert.deepEqual((await send(options, {type:'get'})).view.state.config.websites, ['study.example']));
  await importBackup({ ...beforeImport, websites: Array(10_000).fill('oversize.example') });
  await retry(async () => assert.ok(await js(options, 'document.body.innerText.includes("backup contains invalid")')));
  assert.deepEqual((await send(options, {type:'get'})).view.state.config.websites, ['study.example']);

  const changed = await send(options, { type: 'preferences', value: { ...initial.view.state.config.preferences, theme: 'dark' } });
  assert.equal(changed.ok, true);
  await retry(async () => assert.equal(await js(options, 'document.documentElement.dataset.theme'), 'dark'), 16_000);
  // Map a short domain and its subdomain to the local fixture.
  const x = origin.replace('127.0.0.1', 'x.test');
  const wwwX = origin.replace('127.0.0.1', 'www.x.test');
  const xTab = await page();
  const xSubdomain = await page();
  await navigate(xTab, x + '/home?private=yes#fragment', x + '/home');
  await navigate(xSubdomain, wwwX + '/explore', wwwX + '/explore');
  const xBlock = await send(options, { type: 'start', draft: { kind: 'block', minutes: 15, targets: ['x.test'] } });
  assert.equal(xBlock.ok, true, xBlock.error);
  assert.equal(xBlock.view.error, undefined);
  // The block must replace already-open pages, before any reload or new navigation.
  await retry(async () => {
    assert.equal(await js(xTab, 'location.href'), base + '/blocked.html#' + x + '/home');
    assert.equal(await js(xSubdomain, 'location.href'), base + '/blocked.html#' + wwwX + '/explore');
  });
  await navigate(await page(), x + '/new', base + '/blocked.html#' + x + '/new');
  const xSession = xBlock.view.state.sessions.find(session => session.targets.includes('x.test'));
  assert.equal((await send(options, { type: 'end', id: xSession.id })).ok, true);
  await navigate(xTab, x + '/home', x + '/home');

  const web = await page();
  await navigate(web, origin + '/shorts', origin + '/shorts');

  const normal = await send(options, { type: 'start', draft: { kind: 'block', minutes: 15, targets: ['127.0.0.1/shorts'] } });
  assert.equal(normal.ok, true, normal.error);
  assert.equal(normal.view.error, undefined);
  await navigate(web, origin + '/shorts/watch?private=yes', base + '/blocked.html#' + origin + '/shorts/watch');
  assert.equal(await js(web, 'location.href.includes("private=yes")'), false);
  await navigate(web, origin + '/shortstory', origin + '/shortstory');

  await send(options, { type: 'exception', value: '127.0.0.1', remove: false });
  await navigate(web, origin + '/shorts', origin + '/shorts');
  const { quote } = await send(options, { type: 'quote', draft: { kind: 'block', minutes: 15, targets: ['127.0.0.1'] } });
  assert.ok(quote);
  const committed = await send(options, { type: 'commit', token: quote.token, confirmed: true });
  assert.equal(committed.ok, true, committed.error);
  assert.equal(committed.view.error, undefined);
  assert.equal((await send(options, { type: 'end', id: quote.session.id })).ok, false);
  await navigate(web, origin + '/shortstory', base + '/blocked.html#' + origin + '/shortstory');
  await retry(async () => assert.ok(await js(web, 'document.body.innerText.includes("Strict Mode")')));
  await retry(async () => assert.ok(await js(web, 'document.body.innerText.includes("One more problem for GATE 2027.")')));
  await js(options, '[...document.querySelectorAll("nav button")].find(button => button.textContent.endsWith("Settings")).click()');
  await js(options, '(() => {const select=document.querySelector("select[name=blockedTemplate]"); select.value="study-sprint"; select.form.requestSubmit();})()');
  await retry(async () => assert.equal((await send(options, { type: 'get' })).view.state.config.preferences.blockedTemplate, 'study-sprint'));
  await navigate(web, origin + '/study', base + '/blocked.html#' + origin + '/study');
  await retry(async () => assert.ok(await js(web, 'document.body.innerText.includes("Pick one task. Finish one piece.") && document.body.innerText.includes("Strict Mode active")')));
  await closeBrowser();

  base = await launch();
  options = await page();
  await navigate(options, base + '/dashboard.html', base + '/dashboard.html');
  const recovered = await send(options, { type: 'get' });
  assert.equal(recovered.view.state.config.preferences.blockedTemplate, 'study-sprint');
  assert.ok(recovered.view.state.sessions.some(item => item.id === quote.session.id && item.strict));
  await navigate(await page(), origin + '/restarted', base + '/blocked.html#' + origin + '/restarted');
  const domain = await send(options, { type: 'start', draft: { kind: 'block', minutes: 15, targets: ['localhost'] } });
  assert.equal(domain.ok, true, domain.error);
  assert.equal(domain.view.error, undefined);
  const local = origin.replace('127.0.0.1', 'localhost');
  const childHost = origin.replace('127.0.0.1', 'dev.localhost');
  const localPage = await page();
  await navigate(localPage, local + '/', base + '/blocked.html#' + local + '/');
  await navigate(localPage, childHost + '/', base + '/blocked.html#' + childHost + '/');
  console.log('Edge verified immediate blocking in open tabs, domain and subdomain navigation blocking, path boundaries, query removal, exceptions, Strict Mode, theme and template persistence, and full browser restart.');
} finally {
  await closeBrowser();
  await new Promise(ready => server.close(ready));
  await rm(temp, { recursive: true, force: true, maxRetries: 4 }).catch(error => console.warn(error.message));
}
