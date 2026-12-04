// Browser smoke test: opens the running game in headless Chrome or Edge, runs optional steps, and reports console
// errors, uncaught exceptions and failed requests. Takes screenshots. No dependencies (uses Node's built-in WebSocket).
// Needs the game served (npm start) and a local Chrome or Edge.
//
//   node tools/smoke.mjs [url] [--steps steps.json] [--out reports/shots] [--size 1280x720] [--wait 3000]
//
// steps.json is an array of: { "wait": ms } { "eval": "js expression" } { "click": [x, y] } { "key": "Tab" }
//                            { "hold": "KeyW", "ms": 800 } { "shot": "name" } { "expect": "js expression that must be truthy" }
// Exit code is 1 when there are console errors, exceptions, failed requests or failed expectations.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const url = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) || 'http://localhost:8080/';
const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, flag('out', 'reports/shots'));
const [W, H] = flag('size', '1280x720').split('x').map(Number);
const settle = Number(flag('wait', 3000));
const steps = flag('steps') ? JSON.parse(readFileSync(flag('steps'), 'utf8').replace(/^\uFEFF/, '')) : [];
const port = 9300 + Math.floor(Math.random() * 500);

const CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const browser = process.env.CHROME_PATH || CANDIDATES.find(existsSync);
if (!browser) { console.error('No Chrome or Edge found. Set CHROME_PATH.'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = join(tmpdir(), `extra-room-smoke-${process.pid}`);
const chrome = spawn(browser, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`,
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-first-run',
  '--disable-extensions', '--autoplay-policy=no-user-gesture-required', 'about:blank',
], { stdio: 'ignore' });

const problems = [];
const notes = [];
let ws, nextId = 1;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* browser still starting */ }
    await sleep(250);
  }
  throw new Error('could not reach the browser debugging port');
}

function onEvent(m) {
  const { method, params } = m;
  if (method === 'Runtime.exceptionThrown') {
    const d = params.exceptionDetails;
    problems.push(`exception: ${(d.exception && d.exception.description) || d.text} (${d.url || ''}:${d.lineNumber})`);
  } else if (method === 'Runtime.consoleAPICalled') {
    const text = params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    if (params.type === 'error') problems.push(`console.error: ${text}`);
    else if (params.type === 'warning') notes.push(`console.warn: ${text}`);
  } else if (method === 'Network.loadingFailed' && !params.canceled) {
    problems.push(`request failed: ${params.errorText} (${params.requestId})`);
  } else if (method === 'Network.responseReceived' && params.response.status >= 400) {
    problems.push(`HTTP ${params.response.status}: ${params.response.url}`);
  } else if (method === 'Log.entryAdded' && params.entry.level === 'error') {
    problems.push(`log: ${params.entry.text} ${params.entry.url || ''}`);
  }
}

async function shot(name) {
  mkdirSync(outDir, { recursive: true });
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const file = join(outDir, `${name}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`  screenshot: ${file}`);
}

const keyInfo = (k) => {
  const map = { Tab: ['Tab', 'Tab', 9], Escape: ['Escape', 'Escape', 27], Enter: ['Enter', 'Enter', 13], Space: [' ', 'Space', 32] };
  if (map[k]) return map[k];
  const code = k.length === 1 ? `Key${k.toUpperCase()}` : k;
  return [k.length === 1 ? k.toLowerCase() : k.replace(/^Key/, '').toLowerCase(), code, (k.replace(/^Key/, '').toUpperCase().charCodeAt(0)) || 0];
};
const press = async (k, down = true, up = true) => {
  const [key, code, vk] = keyInfo(k);
  const base = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  if (down) await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text: key.length === 1 ? key : undefined });
  if (up) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
};

let exitCode = 0;
try {
  ws = new WebSocket(await connect());
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('websocket failed')); });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } else onEvent(m);
  };
  await Promise.all(['Runtime', 'Log', 'Page', 'Network'].map((d) => send(`${d}.enable`)));
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  console.log(`Opening ${url} in ${browser.split(/[\\/]/).pop()} at ${W}x${H}`);
  await send('Page.navigate', { url });
  await sleep(settle);

  for (const s of steps) {
    if (s.wait) await sleep(s.wait);
    else if (s.shot) await shot(s.shot);
    else if (s.key) await press(s.key);
    else if (s.hold) { await press(s.hold, true, false); await sleep(s.ms || 500); await press(s.hold, false, true); }
    else if (s.click) {
      const [x, y] = s.click;
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    } else if (s.eval) {
      const r = await send('Runtime.evaluate', { expression: s.eval, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) problems.push(`eval failed: ${s.eval} -> ${r.exceptionDetails.text}`);
      else if (r.result.value !== undefined) console.log(`  eval: ${JSON.stringify(r.result.value)}`);
    } else if (s.expect) {
      const r = await send('Runtime.evaluate', { expression: s.expect, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails || !r.result.value) problems.push(`expectation failed: ${s.expect}`);
      else console.log(`  ok: ${s.expect}`);
    }
  }
  await sleep(300);
  if (!steps.some((s) => s.shot)) await shot('smoke');
} catch (e) {
  problems.push(`smoke tool error: ${e.message}`);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  chrome.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold files */ }
}

for (const n of notes.slice(0, 15)) console.log(`  note: ${n}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(`  - ${p}`);
  exitCode = 1;
} else console.log('\nNo console errors, exceptions or failed requests.');
process.exit(exitCode);
