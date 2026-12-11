// Game rules, free of any drawing. A level is plain data; a state is plain arrays so it can be cloned for undo.
//
// level: { cols, rows, slots, vehicles: [{ id, type, len, dir, x, y, mystery }], queue: [type, ...] }
//   A vehicle covers len cells starting at (x, y): to the right when it faces L/R, downwards when it faces U/D.
//   It can only drive forwards (in its dir) and leaves the lot when every cell ahead of it is empty.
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
  };
}

// How far can vehicle id drive? free = empty cells ahead before the first blocker (or the edge).
export function pathInfo(s, id) {
  const v = s.L.vehicles[id];
  const [dx, dy] = DIRS[v.dir];
  let x = v.x, y = v.y;
  if (v.dir === 'R') x = v.x + v.len - 1;
  if (v.dir === 'D') y = v.y + v.len - 1;
  let free = 0;
  for (;;) {
    x += dx; y += dy;
    if (x < 0 || y < 0 || x >= s.L.cols || y >= s.L.rows) return { exit: true, free, blocker: -1 };
    const b = s.grid[y * s.L.cols + x];
    if (b !== -1) return { exit: false, free, blocker: b };
    free++;
  }
}

export const canExit = (s, id) => s.lot[id] && pathInfo(s, id).exit;
export const freeSlot = (s) => s.dock.indexOf(null);
export const lotIds = (s) => { const out = []; for (let i = 0; i < s.lot.length; i++) if (s.lot[i]) out.push(i); return out; };
export const exitable = (s) => lotIds(s).filter((id) => pathInfo(s, id).exit);

// Drive a vehicle out to a bay. force = the lift booster (ignores blockers).
// pick(freeBays) may choose which free bay it takes; which bay it is makes no difference to the rules.
export function tapVehicle(s, id, force = false, pick = null) {
  if (!s.lot[id]) return { ok: false, reason: 'gone' };
  const info = pathInfo(s, id);
  if (!info.exit && !force) return { ok: false, reason: 'blocked', free: info.free, blocker: info.blocker };
  let slot = freeSlot(s);
  if (slot === -1) return { ok: false, reason: 'full' };
  if (pick) {
    const free = [];
    s.dock.forEach((d, k) => { if (d === null) free.push(k); });
    const want = pick(free);
    if (free.includes(want)) slot = want;
  }
  s.lot[id] = false;
  for (const [x, y] of cellsOf(s.L.vehicles[id])) s.grid[y * s.L.cols + x] = -1;
  s.dock[slot] = id;
  s.order.push(id);
  s.arrived[id] = false;
  s.revealed[id] = true;
  return { ok: true, slot };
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

// Stuck = every bay taken by a waiting vehicle and the first figure fits none of them.
export function isStuck(s) {
  if (freeSlot(s) !== -1 || isWon(s)) return false;
  for (const id of s.order) if (!s.arrived[id] || isFull(s, id)) return false;
  return nextBoard(s) === -1;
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

// Can every vehicle leave the lot in some order? (Removing a vehicle never blocks another, so greedy is exact.)
export function lotClearable(level) {
  const s = newState({ ...level, queue: [], slots: 1 });
  let left = level.vehicles.length;
  for (let progress = true; progress && left > 0;) {
    progress = false;
    for (const v of level.vehicles) {
      if (s.lot[v.id] && pathInfo(s, v.id).exit) {
        s.lot[v.id] = false;
        for (const [x, y] of cellsOf(v)) s.grid[y * level.cols + x] = -1;
        left--; progress = true;
      }
    }
  }
  return left === 0;
}
