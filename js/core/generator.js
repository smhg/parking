// Builds level N of a difficulty track from a seed. Every level is solvable by construction:
// first the lot is filled so that it can always be emptied, then one way of emptying it is chosen and the
// queue is written to fit that way, with at most `window` vehicles waiting in the bays at any time.
// The level gets `slots` bays, more than `window`, and the difference is the room for mistakes.
import { hashSeed, makeRng } from './rng.js';
import { newState, tapVehicle, arrive, board, depart, exitable, legalMoves, unitSize, lotClearable, clearCount, inFront, pathInfo, settle, isWon } from './model.js';

export const DIFFS = ['easy', 'normal', 'hard'];
export const GEN_VERSION = 1; // bump only if levels may change for everyone

const lerp = (a, b, t) => a + (b - a) * t;
const stage = (n, steps) => {
  let v = steps[0][1];
  for (const [from, val] of steps) if (n >= from) v = val;
  return v;
};

// Lot sizes [cols, rows], from roomy to packed. Each track walks up this ladder as the levels go on; a device
// stops at the last size whose cells are still big enough to tap (see deviceCap() in board.js).
export const LADDER = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [7, 6], [7, 7], [8, 7], [8, 8], [9, 8], [10, 9], [11, 10], [12, 11]];
// Level at which a track reaches each ladder step (index = ladder step).
const CLIMB = {
  easy: [1, 3, 5, 8, 12, 17, 23, 30, 38, 47, 58, 70, 85],
  normal: [1, 1, 1, 5, 9, 13, 18, 23, 28, 34, 40, 48, 56],
  hard: [1, 1, 1, 1, 1, 4, 7, 10, 14, 18, 23, 29, 36],
};
export function ladderStep(diff, n, cap = LADDER.length - 1) {
  let i = 0;
  CLIMB[diff].forEach((from, k) => { if (n >= from) i = k; });
  return Math.min(i, cap);
}

// Obstacles: from which level a track has how many of each. They arrive one at a time, so that each can be
// learned on its own. nap = the longest a vehicle may sleep (in vehicles that have to leave first).
const OBSTACLES = {
  easy: { sleepers: [[1, 0], [16, 1], [40, 2]], links: [[1, 0], [28, 1]], barriers: [[1, 0], [44, 1]], nap: 5 },
  normal: { sleepers: [[1, 0], [8, 1], [18, 2], [36, 3]], links: [[1, 0], [17, 1], [30, 2]], barriers: [[1, 0], [26, 1], [44, 2]], nap: 9 },
  hard: { sleepers: [[1, 0], [6, 1], [12, 2], [24, 3], [40, 4]], links: [[1, 0], [11, 1], [20, 2], [34, 3]], barriers: [[1, 0], [16, 1], [30, 2]], nap: 12 },
};

export function params(diff, n, cap) {
  const t = Math.min(1, (n - 1) / 39);
  const hard = n >= 5 && n % 5 === 0; // every fifth level is a "big one"
  const grid = LADDER[ladderStep(diff, n, cap)];
  let p;
  if (diff === 'easy') {
    p = {
      density: stage(n, [[1, 0.4], [2, 0.5], [3, lerp(0.6, 0.8, t)]]),
      types: stage(n, [[1, 2], [3, 3], [14, 4]]),
      slots: 5,
      window: stage(n, [[1, 2], [12, 3]]),
      sticky: lerp(0.9, 0.7, t),
      outward: lerp(0.8, 0.55, t),
      long: 0.3,
      mystery: 0,
    };
  } else if (diff === 'normal') {
    p = {
      density: stage(n, [[1, 0.45], [2, 0.55], [3, lerp(0.66, 0.86, t)]]),
      types: stage(n, [[1, 3], [6, 4], [20, 5]]),
      slots: stage(n, [[1, 5], [10, 4]]),
      window: 3,
      sticky: lerp(0.75, 0.5, t),
      outward: lerp(0.6, 0.4, t),
      long: 0.38,
      mystery: stage(n, [[1, 0], [14, 0.12], [28, 0.18]]),
    };
  } else {
    p = {
      density: stage(n, [[1, 0.55], [2, 0.65], [3, lerp(0.74, 0.92, t)]]),
      types: stage(n, [[1, 4], [5, 5], [15, 6]]),
      slots: 4,
      window: 3,
      sticky: lerp(0.6, 0.35, t),
      outward: lerp(0.42, 0.3, t),
      long: 0.42,
      mystery: stage(n, [[1, 0], [4, 0.15], [20, 0.25]]),
    };
  }
  if (hard) {
    p.density = Math.min(0.95, p.density + 0.05);
    p.sticky -= 0.1;
  }
  p.grid = grid;
  p.hard = hard;
  const ob = OBSTACLES[diff];
  p.sleepers = stage(n, ob.sleepers);
  p.links = stage(n, ob.links);
  p.barriers = stage(n, ob.barriers);
  p.nap = ob.nap;
  return p;
}

// Fills the lot up to the wanted share of cells. Every possible spot is tried once, in random order, so
// the lot really gets as full as asked (random darts stop finding room long before that).
function placeVehicles(p, rng) {
  const [cols, rows] = p.grid;
  const wanted = Math.max(6, p.density * cols * rows); // cells to cover
  const vehicles = [];
  const occ = new Array(cols * rows).fill(false);
  const cells = (x, y, len, horiz) => Array.from({ length: len }, (_, i) => (horiz ? y * cols + x + i : (y + i) * cols + x));
  const spots = [];
  for (const len of [2, 3]) {
    for (const horiz of [true, false]) {
      for (let y = 0; y <= (horiz ? rows - 1 : rows - len); y++) {
        for (let x = 0; x <= (horiz ? cols - len : cols - 1); x++) spots.push({ x, y, len, horiz });
      }
    }
  }
  rng.shuffle(spots);
  const keepLong = p.long / (1 - p.long); // long vehicles are passed over this often, to get the wanted mix
  let covered = 0;
  for (const { x, y, len, horiz } of spots) {
    if (covered >= wanted) break;
    if (len === 3 && !rng.chance(keepLong)) continue;
    const cs = cells(x, y, len, horiz);
    if (cs.some((c) => occ[c])) continue;
    const a = horiz ? x : y;                               // cells to drive when facing L / U
    const b = horiz ? cols - (x + len) : rows - (y + len); // ... when facing R / D
    const shortIsA = a < b || (a === b && rng.chance(0.5));
    const pickA = rng.chance(p.outward) ? shortIsA : !shortIsA;
    const options = horiz ? (pickA ? ['L', 'R'] : ['R', 'L']) : (pickA ? ['U', 'D'] : ['D', 'U']);
    for (const dir of options) {
      vehicles.push({ id: vehicles.length, type: 0, len, dir, x, y, mystery: false, sleep: 0, link: -1 });
      if (lotClearable({ cols, rows, vehicles })) { cs.forEach((c) => { occ[c] = true; }); covered += len; break; }
      vehicles.pop();
    }
  }
  return vehicles;
}

// Gives some vehicles of a filled lot a part to play: asleep, roped to a neighbour, or holding the key to a
// barrier. Each one is only kept if the lot can still be emptied with it, and a vehicle gets one part at most.
// They are handed out in turns (a pair, a barrier, a sleeper, a pair, ...) so that a small lot, which has room
// for few, still gets one of each kind.
function addObstacles(level, p, rng) {
  const { cols, rows, vehicles } = level;
  const want = { link: p.links, barrier: p.barriers, sleeper: p.sleepers };
  if (!want.link && !want.barrier && !want.sleeper) return;
  const cost = { link: 2, barrier: 1, sleeper: 1 };
  let budget = Math.floor(vehicles.length * 0.45);
  const busy = new Set();
  const state = newState({ cols, rows, slots: 0, vehicles, queue: [] });

  // pairs of vehicles that stand against each other
  const pairs = [];
  const seen = new Set();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = state.grid[y * cols + x];
      for (const b of [x + 1 < cols ? state.grid[y * cols + x + 1] : -1, y + 1 < rows ? state.grid[(y + 1) * cols + x] : -1]) {
        if (a === -1 || b === -1 || a === b || seen.has(Math.min(a, b) + '-' + Math.max(a, b))) continue;
        seen.add(Math.min(a, b) + '-' + Math.max(a, b));
        pairs.push([a, b]);
      }
    }
  }
  rng.shuffle(pairs);

  // lanes of an edge that vehicles leave through, the busiest first
  const lanes = [];
  for (const side of ['U', 'R', 'D', 'L']) {
    const across = side === 'U' || side === 'D';
    for (let at = 0; at < (across ? cols : rows); at++) {
      const users = vehicles.filter((v) => v.dir === side && (across ? v.x : v.y) === at).length;
      if (users) lanes.push({ side, at, users });
    }
  }
  rng.shuffle(lanes).sort((a, b) => b.users - a.users);
  const sleepy = rng.shuffle(vehicles.map((v) => v.id));

  const add = {
    link() {
      while (pairs.length) {
        const [a, b] = pairs.pop();
        if (busy.has(a) || busy.has(b)) continue;
        vehicles[a].link = b; vehicles[b].link = a;
        if (lotClearable(level)) { busy.add(a); busy.add(b); return true; }
        vehicles[a].link = -1; vehicles[b].link = -1;
      }
      return false;
    },
    barrier() {
      while (lanes.length) {
        const lane = lanes.shift();
        const taken = (at) => level.barriers.some((b) => b.side === lane.side && at >= b.at && at < b.at + b.len);
        if (taken(lane.at)) continue;
        const wide = lanes.some((l) => l.side === lane.side && l.at === lane.at + 1) && !taken(lane.at + 1) && rng.chance(0.35);
        const b = { side: lane.side, at: lane.at, len: wide ? 2 : 1, key: -1 };
        level.barriers.push(b);
        const keys = rng.shuffle(vehicles.filter((v) => !busy.has(v.id)).map((v) => v.id)).slice(0, 8);
        for (const k of keys) {
          b.key = k;
          if (lotClearable(level)) { busy.add(k); return true; }
        }
        level.barriers.pop();
      }
      return false;
    },
    sleeper() {
      while (sleepy.length) {
        const id = sleepy.pop();
        if (busy.has(id)) continue;
        // It sleeps longer than it would have had to wait anyway, and no longer than the others can keep leaving.
        const waits = new Set();
        const stack = [id];
        while (stack.length) for (const b of inFront(state, stack.pop())) if (!waits.has(b)) { waits.add(b); stack.push(b); }
        const lo = Math.max(2, waits.size + 1), hi = Math.min(p.nap, clearCount(level, id));
        if (hi < lo) continue;
        vehicles[id].sleep = lo + rng.int(hi - lo + 1);
        if (lotClearable(level)) { busy.add(id); return true; }
        vehicles[id].sleep = 0;
      }
      return false;
    },
  };
  for (let turn = 0; turn < 4; turn++) {
    for (const kind of ['link', 'barrier', 'sleeper']) {
      if (want[kind] > 0 && budget >= cost[kind] && add[kind]()) { want[kind]--; budget -= cost[kind]; }
    }
  }
}

function build(diff, n, p, rng) {
  const [cols, rows] = p.grid;
  const vehicles = placeVehicles(p, rng);
  if (vehicles.length < 3) return null;
  const level = { diff, n, cols, rows, slots: p.slots, vehicles, barriers: [], queue: [], hard: p.hard, solution: [] };
  addObstacles(level, p, rng);

  // One random order in which the lot can be emptied: `order` is what to tap, `leaving` every vehicle in the
  // order it leaves (a roped pair is one tap and two vehicles).
  const probe = newState({ ...level, slots: vehicles.length });
  const order = [], leaving = [];
  while (leaving.length < vehicles.length) {
    const id = rng.pick(exitable(probe));
    order.push(id);
    for (const o of tapVehicle(probe, id).out) leaving.push(o.id);
  }

  // Types, spread evenly over the vehicles.
  const kinds = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, Math.min(p.types, vehicles.length));
  const bag = rng.shuffle(vehicles.map((_, i) => kinds[i % kinds.length]));
  leaving.forEach((id, i) => { vehicles[id].type = bag[i]; });

  // Play that order with `window` bays and write down who boards.
  level.solution = order;
  const s = newState(level);
  let next = 0, current = -1;
  while (next < order.length || s.order.length) {
    while (next < order.length && s.order.length + unitSize(s, order[next]) <= p.window) {
      const r = tapVehicle(s, order[next++]);
      if (!r.ok) return null;
      for (const o of r.out) arrive(s, o.id);
    }
    if (!s.order.includes(current) || !rng.chance(p.sticky)) current = rng.pick(s.order);
    s.queue.push(vehicles[current].type);
    const b = board(s);
    if (!b) return null;
    if (b.full) depart(s, b.id);
  }
  level.queue = s.queue;

  if (p.mystery > 0) {
    const fresh = newState(level);
    const plain = (v) => !v.sleep && v.link === -1 && !level.barriers.some((b) => b.key === v.id);
    for (const v of vehicles) if (!pathInfo(fresh, v.id).exit && plain(v) && rng.chance(p.mystery)) v.mystery = true;
  }
  return level;
}

// How often does a simple player win without help? (Always takes a vehicle of the type at the front of the
// queue when one can leave, otherwise a random one.) Used to keep each track's difficulty even.
export function rate(level, rng, games = 60) {
  const wanted = (s, id) => level.vehicles[id].type === s.queue[s.qi] || (s.link[id] !== -1 && level.vehicles[s.link[id]].type === s.queue[s.qi]);
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const s = newState(level);
    for (;;) {
      settle(s);
      if (isWon(s)) { wins++; break; }
      const moves = legalMoves(s);
      if (!moves.length) break;
      const good = moves.filter((id) => wanted(s, id));
      tapVehicle(s, rng.pick(good.length ? good : moves));
    }
  }
  return wins / games;
}

function band(diff, n) {
  if (diff === 'easy') return n < 25 ? [0.92, 1] : [0.82, 1];
  if (diff === 'normal') return n < 10 ? [0.9, 1] : n < 20 ? [0.7, 1] : [0.5, 0.95];
  return n < 5 ? [0.8, 1] : n < 15 ? [0.5, 0.95] : [0.3, 0.85];
}

const cache = new Map();
// cap = the highest ladder step this device may use (see deviceCap() in board.js).
export function makeLevel(diff, n, cap = LADDER.length - 1) {
  const k = diff + n + '/' + ladderStep(diff, n, cap);
  if (cache.has(k)) return cache.get(k);
  const p = params(diff, n, cap);
  const [lo, hi] = band(diff, n);
  let level = null, miss = Infinity;
  for (let attempt = 0, built = 0; attempt < 40 && built < 10 && miss > 0; attempt++) {
    const rng = makeRng(hashSeed('instappen', GEN_VERSION, diff, n, attempt));
    const cand = build(diff, n, p, rng);
    if (!cand) continue;
    built++;
    const r = rate(cand, rng);
    const m = r < lo ? lo - r : r > hi ? r - hi : 0;
    if (m < miss) { miss = m; level = cand; }
  }
  if (cache.size > 30) cache.clear();
  cache.set(k, level);
  return level;
}
