// node dev/test-core.mjs [levels=60] [cap]      cap = highest lot-size step (0..12), default: no cap
// Generates levels of every track, checks them, solves them, and estimates how hard they are by letting
// simple "players" play them many times without boosters.
import { makeLevel, DIFFS } from '../js/core/generator.js';
import { newState, clone, settle, isWon, freeSlot, exitable, tapVehicle, cellsOf, capacity, sortQueue, addSlot, lotClearable } from '../js/core/model.js';
import { solve } from '../js/core/solver.js';
import { makeRng } from '../js/core/rng.js';

const N = Number(process.argv[2] || 60);
const CAP = process.argv[3] === undefined ? undefined : Number(process.argv[3]); // highest lot-size step, as on a small device
let failures = 0;
const fail = (msg) => { failures++; console.log('FAIL', msg); };

function check(level) {
  const tag = `${level.diff} ${level.n}`;
  const seen = new Set();
  for (const v of level.vehicles) {
    for (const [x, y] of cellsOf(v)) {
      if (x < 0 || y < 0 || x >= level.cols || y >= level.rows) fail(`${tag}: vehicle ${v.id} outside the lot`);
      const k = x + ',' + y;
      if (seen.has(k)) fail(`${tag}: overlap at ${k}`);
      seen.add(k);
    }
  }
  if (!lotClearable(level)) fail(`${tag}: lot cannot be emptied`);
  const seats = {}, people = {};
  for (const v of level.vehicles) seats[v.type] = (seats[v.type] || 0) + capacity(v);
  for (const t of level.queue) people[t] = (people[t] || 0) + 1;
  if (JSON.stringify(Object.entries(seats).sort()) !== JSON.stringify(Object.entries(people).sort())) fail(`${tag}: seats and figures differ`);
  // the generator's own solution, replayed with the real rules
  const s = newState(level);
  for (const id of level.solution) {
    settle(s);
    if (!tapVehicle(s, id).ok) { fail(`${tag}: built-in solution breaks at vehicle ${id}`); break; }
  }
  settle(s);
  if (!isWon(s)) fail(`${tag}: built-in solution does not win`);
}

// A player who takes a vehicle of the type at the front of the queue when one can leave, otherwise a random one.
// care = chance of making that sensible choice; otherwise a random vehicle that can leave.
function play(level, rng, care) {
  const s = newState(level);
  for (;;) {
    settle(s);
    if (isWon(s)) return true;
    if (freeSlot(s) === -1) return false;
    const moves = exitable(s);
    const t = s.queue[s.qi];
    const good = moves.filter((id) => level.vehicles[id].type === t);
    tapVehicle(s, good.length && rng.chance(care) ? rng.pick(good) : rng.pick(moves));
  }
}

// From random positions reached by sloppy play: can the solver still say something within its budget?
function hintCheck(level, rng) {
  let unknown = 0, total = 0, maxNodes = 0;
  for (let g = 0; g < 6; g++) {
    const s = newState(level);
    for (;;) {
      settle(s);
      if (isWon(s) || freeSlot(s) === -1) break;
      const r = solve(s);
      total++; maxNodes = Math.max(maxNodes, r.nodes);
      if (r.solvable === null) unknown++;
      if (r.solvable) {
        // following the hint must keep the position solvable
        const c = clone(s);
        tapVehicle(c, r.path[0]);
        if (solve(c).solvable === false) fail(`${level.diff} ${level.n}: hint leads to a dead position`);
      }
      const moves = exitable(s);
      tapVehicle(s, rng.pick(moves));
    }
    // rescue boosters must be usable from a stuck position without breaking the rules
    if (!isWon(s)) { sortQueue(s); settle(s); addSlot(s); }
  }
  return { unknown, total, maxNodes };
}

for (const diff of DIFFS) {
  console.log(`\n== ${diff} ==`);
  console.log('lvl grid  veh ppl typ slot open myst nodes  win%careful win%sloppy  hint(unknown/asked maxNodes)  fill% gen-ms solve-ms');
  for (let n = 1; n <= N; n++) {
    const t0 = performance.now();
    const level = makeLevel(diff, n, CAP);
    const genMs = performance.now() - t0;
    if (!level) { fail(`${diff} ${n}: no level`); continue; }
    check(level);
    const t1 = performance.now();
    const r = solve(newState(level));
    const solveMs = performance.now() - t1;
    const fill = Math.round((100 * level.vehicles.reduce((t, v) => t + v.len, 0)) / (level.cols * level.rows));
    if (!r.solvable) fail(`${diff} ${n}: solver says ${r.solvable}`);
    const rng = makeRng(n * 7919 + diff.length);
    let w1 = 0, w2 = 0;
    const G = 150;
    for (let g = 0; g < G; g++) { if (play(level, rng, 1)) w1++; if (play(level, rng, 0.5)) w2++; }
    const h = hintCheck(level, rng);
    const open = exitable(newState(level)).length;
    const show = n <= 12 || n % 5 === 0 || n % 7 === 0;
    if (show) {
      console.log(
        String(n).padStart(3), `${level.cols}x${level.rows}`.padEnd(5), String(level.vehicles.length).padStart(3),
        String(level.queue.length).padStart(3), String(new Set(level.queue).size).padStart(3), String(level.slots).padStart(4),
        String(open).padStart(4), String(level.vehicles.filter((v) => v.mystery).length).padStart(4), String(r.nodes).padStart(5),
        String(Math.round((100 * w1) / G)).padStart(8), String(Math.round((100 * w2) / G)).padStart(11),
        `   ${h.unknown}/${h.total} ${h.maxNodes}`.padEnd(16), String(fill).padStart(4), String(Math.round(genMs)).padStart(6),
        String(Math.round(solveMs)).padStart(6), level.hard ? ' *' : '',
      );
    }
  }
}
console.log(failures ? `\n${failures} FAILURES` : '\nall checks passed');
process.exit(failures ? 1 : 0);
