// Game rules, free of any drawing. A level is plain data; a state is plain arrays so it can be cloned for undo.
//
// level: { cols, rows, slots, vehicles: [{ id, type, len, dir, x, y, mystery, sleep, link }], queue: [type, ...],
//          barriers: [{ side, at, len, key }] }
//   A vehicle covers len cells starting at (x, y): to the right when it faces L/R, downwards when it faces U/D.
//   It can only drive forwards (in its dir) and leaves the lot when every cell ahead of it is empty.
// Three things can keep a vehicle in the lot besides a vehicle in front of it (all optional):
//   sleep: the vehicle is asleep until this many vehicles have left the lot (0 = awake).
//   link:  the id of the vehicle it is roped to (-1 = none). The two only leave together: one drives out, the
//          other follows, and they need two free bays.
//   barrier: closes `len` lanes of one edge of the lot (side U/D: columns, L/R: rows; from lane `at`) until
//          vehicle `key` has left the lot.
// Each of them only ever lets go, never takes hold again, as vehicles leave. So a lot that can be emptied in
// some order can still be emptied after any moves (bays aside): there is always a vehicle that can go.
// Boarding rule: the first figure in the queue boards the vehicle of its type that was driven out earliest and
// still has a free seat; if that vehicle is still on its way to the bay, the queue waits for it.

export const DIRS = { U: [0, -1], R: [1, 0], D: [0, 1], L: [-1, 0] };
export const MAX_EXTRA_SLOTS = 2;

export const capacity = (v) => v.len * 2;
export const isHorizontal = (v) => v.dir === 'L' || v.dir === 'R';

export function cellsOf(v) {
  const out = [];
  for (let i = 0; i < v.len; i++) out.push(isHorizontal(v) ? [v.x + i, v.y] : [v.x, v.y + i]);
  return out;
}

export function newState(level) {
  const n = level.vehicles.length;
  const s = {
    L: level,
    lot: new Array(n).fill(true),
    grid: new Array(level.cols * level.rows).fill(-1),
    dock: new Array(level.slots).fill(null),
    order: [],
    fill: new Array(n).fill(0),
    arrived: new Array(n).fill(false),
    gone: new Array(n).fill(false),
    revealed: level.vehicles.map((v) => !v.mystery),
    queue: level.queue.slice(),
    qi: 0,
    extra: 0,
    out: 0, // how many vehicles have left the lot
    link: level.vehicles.map((v) => v.link ?? -1),
  };
  for (const v of level.vehicles) for (const [x, y] of cellsOf(v)) s.grid[y * level.cols + x] = v.id;
  return s;
}

export function clone(s) {
  return {
    L: s.L,
    lot: s.lot.slice(),
    grid: s.grid.slice(),
    dock: s.dock.slice(),
    order: s.order.slice(),
    fill: s.fill.slice(),
    arrived: s.arrived.slice(),
    gone: s.gone.slice(),
    revealed: s.revealed.slice(),
    queue: s.queue.slice(),
    qi: s.qi,
    extra: s.extra,
    out: s.out,
    link: s.link.slice(),
  };
}

// The closed barrier across lane `lane` of the edge that a vehicle facing `dir` drives out through, or -1.
function closedBarrier(s, dir, lane) {
  const B = s.L.barriers;
  if (B) {
    for (let k = 0; k < B.length; k++) {
      const b = B[k];
      if (b.side === dir && lane >= b.at && lane < b.at + b.len && s.lot[b.key]) return k;
    }
  }
  return -1;
}
export const barrierOpen = (s, k) => !s.lot[s.L.barriers[k].key];

// How far can vehicle id drive? free = empty cells ahead before the first blocker (or the edge).
// blocker = the vehicle in its way, gate = the closed barrier in its way (each -1 when it is not that).
export function pathInfo(s, id) {
  const v = s.L.vehicles[id];
  const [dx, dy] = DIRS[v.dir];
  let x = v.x, y = v.y;
  if (v.dir === 'R') x = v.x + v.len - 1;
  if (v.dir === 'D') y = v.y + v.len - 1;
  let free = 0;
  for (;;) {
    x += dx; y += dy;
    if (x < 0 || y < 0 || x >= s.L.cols || y >= s.L.rows) {
      const gate = closedBarrier(s, v.dir, dx ? v.y : v.x);
      return { exit: gate === -1, free, blocker: -1, gate };
    }
    const b = s.grid[y * s.L.cols + x];
    if (b !== -1) return { exit: false, free, blocker: b, gate: -1 };
    free++;
  }
}

// Every vehicle standing in front of vehicle id, up to the edge of the lot; and the vehicle with the key when
// a closed barrier is across that edge.
export function inFront(s, id) {
  const v = s.L.vehicles[id];
  const [dx, dy] = DIRS[v.dir];
  let x = v.dir === 'R' ? v.x + v.len - 1 : v.x;
  let y = v.dir === 'D' ? v.y + v.len - 1 : v.y;
  const out = [];
  for (;;) {
    x += dx; y += dy;
    if (x < 0 || y < 0 || x >= s.L.cols || y >= s.L.rows) {
      const gate = closedBarrier(s, v.dir, dx ? v.y : v.x);
      if (gate !== -1 && !out.includes(s.L.barriers[gate].key)) out.push(s.L.barriers[gate].key);
      return out;
    }
    const b = s.grid[y * s.L.cols + x];
    if (b !== -1 && !out.includes(b)) out.push(b);
  }
}

export const freeSlot = (s) => s.dock.indexOf(null);
export const freeCount = (s) => { let n = 0; for (const d of s.dock) if (d === null) n++; return n; };
export const lotIds = (s) => { const out = []; for (let i = 0; i < s.lot.length; i++) if (s.lot[i]) out.push(i); return out; };

// How many more vehicles must leave the lot before vehicle id wakes up (0 = it is awake).
export const sleepLeft = (s, id) => Math.max(0, (s.L.vehicles[id].sleep || 0) - s.out);

// What keeps vehicle id in the lot right now, a rope and the bays aside? null = nothing.
export function hold(s, id) {
  if (sleepLeft(s, id) > 0) return { reason: 'asleep', id };
  const info = pathInfo(s, id);
  return info.exit ? null : { reason: 'blocked', id, free: info.free, blocker: info.blocker, gate: info.gate };
}

function takeOut(s, id) {
  s.lot[id] = false;
  for (const [x, y] of cellsOf(s.L.vehicles[id])) s.grid[y * s.L.cols + x] = -1;
  s.out++;
}
function putBack(s, id) {
  s.lot[id] = true;
  for (const [x, y] of cellsOf(s.L.vehicles[id])) s.grid[y * s.L.cols + x] = id;
  s.out--;
}

// Who leaves when vehicle id is tapped? { ok: true, ids } in driving order (two for a roped pair), or
// { ok: false, reason: 'asleep' | 'blocked', id, ... } with the vehicle that is held (see hold()).
export function unitOf(s, id) {
  const p = s.link[id];
  if (p === -1) {
    const h = hold(s, id);
    return h ? { ok: false, ...h } : { ok: true, ids: [id] };
  }
  const hi = hold(s, id), hp = hold(s, p);
  // both held: if the tapped one only waits behind its partner, the partner's trouble is the real one
  if (hi && hp) return { ok: false, ...(hi.reason === 'blocked' && hi.blocker === p ? hp : hi) };
  const first = hi ? p : id, second = hi ? id : p;
  takeOut(s, first);
  const h = hold(s, second);
  putBack(s, first);
  return h ? { ok: false, ...h } : { ok: true, ids: [first, second] };
}
export const unitSize = (s, id) => (s.link[id] === -1 ? 1 : 2);

// What can leave the lot now, bays aside: one id per vehicle, and one (the lower) per roped pair.
export function exitable(s) {
  const out = [];
  for (let id = 0; id < s.lot.length; id++) {
    if (!s.lot[id]) continue;
    const p = s.link[id];
    if (p !== -1 && p < id) continue;
    if (unitOf(s, id).ok) out.push(id);
  }
  return out;
}
// ... and of those, what there is room for in the bays.
export function legalMoves(s) {
  const room = freeCount(s);
  return room ? exitable(s).filter((id) => unitSize(s, id) <= room) : [];
}

// Drive a vehicle out to a bay (a roped pair: both). force = the lift booster: it takes this one vehicle
// whatever holds it, and cuts its rope.
// pick(id, freeBays) may choose which free bay a vehicle takes; which bay it is makes no difference to the rules.
// Returns { ok: true, slot, out: [{ id, slot }, ...] } or { ok: false, reason: 'gone' | 'asleep' | 'blocked' | 'full' }.
export function tapVehicle(s, id, force = false, pick = null) {
  if (!s.lot[id]) return { ok: false, reason: 'gone' };
  let ids = [id];
  if (!force) {
    const u = unitOf(s, id);
    if (!u.ok) return u;
    ids = u.ids;
  }
  const free = [];
  s.dock.forEach((d, k) => { if (d === null) free.push(k); });
  if (free.length < ids.length) return { ok: false, reason: 'full' };
  if (force && s.link[id] !== -1) { s.link[s.link[id]] = -1; s.link[id] = -1; }
  const out = [];
  for (const v of ids) {
    let slot = free[0];
    if (pick) {
      const want = pick(v, free);
      if (free.includes(want)) slot = want;
    }
    free.splice(free.indexOf(slot), 1);
    takeOut(s, v);
    s.dock[slot] = v;
    s.order.push(v);
    s.arrived[v] = false;
    s.revealed[v] = true;
    out.push({ id: v, slot });
  }
  return { ok: true, slot: out[0].slot, out };
}

export function arrive(s, id) { s.arrived[id] = true; }

// Which docked vehicle takes the next figure? -1 when nobody can board right now.
export function nextBoard(s) {
  if (s.qi >= s.queue.length) return -1;
  const t = s.queue[s.qi];
  for (const id of s.order) {
    const v = s.L.vehicles[id];
    if (v.type === t && s.fill[id] < capacity(v)) return s.arrived[id] ? id : -1;
  }
  return -1;
}

export function board(s) {
  const id = nextBoard(s);
  if (id === -1) return null;
  const seat = s.fill[id]++;
  s.qi++;
  return { id, seat, type: s.L.vehicles[id].type, full: s.fill[id] === capacity(s.L.vehicles[id]) };
}

export function depart(s, id) {
  const slot = s.dock.indexOf(id);
  if (slot !== -1) s.dock[slot] = null;
  s.order = s.order.filter((o) => o !== id);
  s.gone[id] = true;
  return slot;
}

export const isFull = (s, id) => s.fill[id] === capacity(s.L.vehicles[id]);
export const isWon = (s) => s.qi >= s.queue.length && s.order.length === 0 && !s.lot.includes(true);

// Stuck = the first figure fits none of the waiting vehicles and no vehicle that could leave has a bay to go
// to (every bay is taken; or one is free and only a roped pair could leave).
export function isStuck(s) {
  if (isWon(s)) return false;
  for (const id of s.order) if (!s.arrived[id] || isFull(s, id)) return false;
  return nextBoard(s) === -1 && legalMoves(s).length === 0;
}

// Instant version of what the screen plays out step by step: everybody who can board boards, full vehicles leave.
export function settle(s) {
  for (const id of s.order.slice()) {
    s.arrived[id] = true;
    if (isFull(s, id)) depart(s, id);
  }
  for (;;) {
    const b = board(s);
    if (!b) return;
    if (b.full) depart(s, b.id);
  }
}

export function addSlot(s) {
  if (s.extra >= MAX_EXTRA_SLOTS) return false;
  s.extra++;
  s.dock.push(null);
  return true;
}

// Whistle booster: the figures that the waiting vehicles still need step to the front of the queue.
export function sortQueue(s) {
  const rest = s.queue.slice(s.qi);
  const front = [];
  for (const id of s.order) {
    const v = s.L.vehicles[id];
    let need = capacity(v) - s.fill[id];
    for (let i = 0; i < rest.length && need > 0; i++) {
      if (rest[i] === v.type) { front.push(v.type); rest.splice(i, 1); i--; need--; }
    }
  }
  if (!front.length) return false;
  s.queue = s.queue.slice(0, s.qi).concat(front, rest);
  return true;
}

// Mystery vehicles show their type once nothing is in front of them.
export function revealable(s) {
  const out = [];
  for (const v of s.L.vehicles) if (s.lot[v.id] && !s.revealed[v.id] && pathInfo(s, v.id).exit) out.push(v.id);
  return out;
}

// How many vehicles can leave the lot, taking them in the best order? A vehicle leaving never holds another
// one back, so simply taking whatever can go is exact. stay = a vehicle that has to stay behind (-1 = none).
export function clearCount(level, stay = -1) {
  const s = newState({ ...level, queue: [], slots: 0 });
  for (let progress = true; progress;) {
    progress = false;
    for (const v of level.vehicles) {
      if (!s.lot[v.id]) continue;
      const u = unitOf(s, v.id);
      if (!u.ok || u.ids.includes(stay)) continue;
      for (const id of u.ids) takeOut(s, id);
      progress = true;
    }
  }
  return s.out;
}
// Can every vehicle leave the lot in some order?
export const lotClearable = (level) => clearCount(level) === level.vehicles.length;
