// Real-time test driver, using the installed google-chrome over the DevTools protocol.
// No dependencies (Node's built-in fetch + WebSocket).
//
//   node dev/cdp.mjs <script.json> [outdir]
//
// script.json: { "url": "index.html?debug", "size": [800, 1280], "steps": [
//    {"wait": 1500}, {"eval": "IN.startLevel('easy', 3)"}, {"click": [640, 700]}, {"shot": "name.png"},
//    {"until": "IN.game.over", "timeout": 60000}, {"clickSel": "#btn-play"}, {"size": [1280, 800]} ] }
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const script = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const outdir = process.argv[3] || join(root, 'dev/shots');
const [w, h] = script.size || [800, 1280];
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cdp-'))}`, `--window-size=${w},${h}`, '--allow-file-access-from-files',
  '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets;
for (let i = 0; i < 50; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.length) break; } catch (e) { /* not up yet */ }
  await sleep(200);
}
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const logs = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Log.entryAdded') logs.push('LOG ' + m.params.entry.level + ': ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Log.enable');
const setSize = (sw, sh) => send('Emulation.setDeviceMetricsOverride', { width: sw, height: sh, screenWidth: sw, screenHeight: sh, deviceScaleFactor: 1, mobile: false });
await setSize(w, h);
const url = script.url.startsWith('http') ? script.url : 'file://' + join(root, script.url);
await send('Page.navigate', { url });
await sleep(1200);

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) logs.push('EVAL ERROR: ' + (r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text));
  return r.result?.result?.value;
}
const centre = (sel) => evaluate(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getClientRects().length); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
for (const st of script.steps) {
  if (st.wait) await sleep(st.wait);
  if (st.size) await setSize(st.size[0], st.size[1]);
  if (st.eval) { const v = await evaluate(st.eval); if (st.log) console.log(st.log, JSON.stringify(v)); }
  if (st.clickSel) {
    const r = await centre(st.clickSel);
    if (!r) logs.push('NOT FOUND: ' + st.clickSel); else st.click = r;
  }
  if (st.click) {
    const [x, y] = st.click;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  if (st.cdp) { const r = await send(st.cdp[0], st.cdp[1] || {}); if (st.log) console.log(st.log, JSON.stringify(r.result)); }
  if (st.until) {
    const t0 = Date.now();
    while (Date.now() - t0 < (st.timeout || 30000)) { if (await evaluate(st.until)) break; await sleep(250); }
    if (!(await evaluate(st.until))) logs.push('TIMEOUT waiting for: ' + st.until);
  }
  if (st.shot) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(outdir, st.shot), Buffer.from(r.result.data, 'base64'));
    console.log('shot', join(outdir, st.shot));
  }
}
if (logs.length) console.log(logs.join('\n'));
ws.close(); chrome.kill();
process.exit(0);
