// Plays the tunes of js/audio.js by themselves, outside the game.
//
//   node dev/play.mjs                        lists the tunes
//   node dev/play.mjs demo                   plays one tune once through
//   node dev/play.mjs city demo              one after the other, handing over the way the game does
//   node dev/play.mjs demo --save demo.wav   writes the sound to a file instead of playing it
//
// Node has no Web Audio: the installed google-chrome renders the tunes (headless, about half a
// minute) and pw-play, paplay, aplay, ffplay or afplay plays the result. No dependencies.
// In the game the music sits far below the effects; here it is three times as loud.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { audio } from '../js/audio.js';

const GAIN = 3;
const TAIL = 3; // seconds for the last echo
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dbg = audio._debug;
const args = process.argv.slice(2);
const flag = args.indexOf('--save');
const saveAs = flag >= 0 ? args.splice(flag, 2)[1] : null;
const unknown = args.filter((id) => !dbg.tuneNames.includes(id));
if (!args.length || unknown.length || (flag >= 0 && !saveAs)) {
  if (unknown.length) console.log('no tune called ' + unknown.join(', '));
  console.log('usage: node dev/play.mjs <tune> [<tune> ...] [--save file.wav]');
  for (const id of dbg.tuneNames) {
    const info = dbg.tuneInfo(id);
    console.log(`  ${id.padEnd(8)} ${info.bpm} BPM, ${info.key}, ${info.seconds.toFixed(0)} s`);
  }
  process.exit(args.length ? 1 : 0);
}

let total = 0;
const tunes = args.map((id, i) => {
  const tune = { id, at: total, len: dbg.tuneLength(id), follows: i > 0 };
  total += tune.len;
  return tune;
});
total += TAIL;

// ---- render in headless Chrome, over the DevTools protocol (as dev/cdp.mjs does)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'play-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`, '--allow-file-access-from-files', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
chrome.on('error', (e) => { console.log('could not start Chrome: ' + e.message); process.exit(1); });
const tidy = () => {
  chrome.kill();
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome is still letting go of it */ }
};
const fail = (why) => { console.log(why); tidy(); process.exit(1); };

let targets = [];
for (let i = 0; i < 50 && !targets.length; i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch (e) { await sleep(200); }
}
const page = targets.find((t) => t.type === 'page');
if (!page) fail('Chrome did not answer');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
});
const send = (method, params = {}) => new Promise((r) => { const i = ++seq; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  const bad = r.result?.exceptionDetails;
  if (bad) fail('in the page: ' + (bad.exception?.description || bad.text));
  return r.result?.result?.value;
};

// any page of the game will do: it only has to be able to import js/audio.js
await send('Page.navigate', { url: 'file://' + join(root, 'dev/icon.html') });
await sleep(800);
console.log(`rendering ${args.join(', ')} (${total.toFixed(0)} s of music, about half a minute of work)...`);
// Every tune in a context of its own, all at once, then laid end to end with the echo of each
// ringing on into the next. 16-bit samples as base64, kept in the page and fetched in pieces:
// one answer of that size is too much.
const [rate, size] = await evaluate(`(async () => {
  const { audio } = await import('../js/audio.js');
  const tunes = ${JSON.stringify(tunes)};
  const bufs = await Promise.all(tunes.map((t) => audio._debug.render(t.len + ${TAIL}, [{ t: 0, music: t.id, once: true, follows: t.follows }])));
  const rate = bufs[0].sampleRate;
  const x = new Float32Array(Math.ceil(${total} * rate));
  bufs.forEach((buf, k) => {
    const part = buf.getChannelData(0);
    const from = Math.round(tunes[k].at * rate);
    for (let i = 0; i < part.length && from + i < x.length; i++) x[from + i] += part[i];
  });
  const bytes = new Uint8Array(x.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < x.length; i++) view.setInt16(i * 2, Math.round(Math.max(-1, Math.min(1, x[i] * ${GAIN})) * 32767), true);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
  window.pcm = btoa(text);
  return [rate, window.pcm.length];
})()`);
const parts = [];
for (let i = 0; i < size; i += 3000000) parts.push(Buffer.from(await evaluate(`window.pcm.slice(${i}, ${i + 3000000})`), 'base64'));
ws.close();
tidy();

// ---- a WAV file: mono, 16 bit
const pcm = Buffer.concat(parts);
const head = Buffer.alloc(44);
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8);
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
const wav = Buffer.concat([head, pcm]);

if (saveAs) {
  writeFileSync(saveAs, wav);
  console.log('saved ' + saveAs);
  process.exit(0);
}
const dir = mkdtempSync(join(tmpdir(), 'play-'));
const file = join(dir, args.join('-') + '.wav');
writeFileSync(file, wav);
const players = [['pw-play'], ['paplay'], ['aplay', '-q'], ['ffplay', '-nodisp', '-autoexit', '-loglevel', 'error'], ['afplay']];
let played = false;
for (const [cmd, ...opts] of players) {
  console.log(`playing with ${cmd} (Ctrl+C stops it)`);
  const r = spawnSync(cmd, [...opts, file], { stdio: 'inherit' });
  if (!r.error) { played = true; break; }
}
rmSync(dir, { recursive: true, force: true });
if (!played) console.log('found nothing to play it with: use --save file.wav');
process.exit(played ? 0 : 1);
