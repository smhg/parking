// Depth-first search for a winning order from any position. Used for hints and to test generated levels.
import { clone, settle, isWon, freeSlot, exitable, tapVehicle, lotIds, DIRS } from './model.js';

const key = (s) => s.lot.map((b) => (b ? 1 : 0)).join('') + '|' + s.order.map((id) => id + ':' + s.fill[id]).join(',') + '|' + s.dock.length;

// Every vehicle standing in front of vehicle id, up to the edge of the lot.
function inFront(s, id) {
  const v = s.L.vehicles[id];
  const [dx, dy] = DIRS[v.dir];
  let x = v.dir === 'R' ? v.x + v.len - 1 : v.x;
  let y = v.dir === 'D' ? v.y + v.len - 1 : v.y;
  const out = [];
  for (;;) {
    x += dx; y += dy;
    if (x < 0 || y < 0 || x >= s.L.cols || y >= s.L.rows) return out;
    const b = s.grid[y * s.L.cols + x];
    if (b !== -1 && !out.includes(b)) out.push(b);
  }
}

// Vehicles that must leave before some vehicle of type t can.
function diggers(s, t) {
  const need = new Set();
  const stack = lotIds(s).filter((id) => s.L.vehicles[id].type === t);
  const seen = new Set(stack);
  while (stack.length) {
    for (const b of inFront(s, stack.pop())) {
      need.add(b);
      if (!seen.has(b)) { seen.add(b); stack.push(b); }
    }
  }
  return need;
}

function orderedMoves(s) {
  const moves = exitable(s);
  if (moves.length < 2 || s.qi >= s.queue.length) return moves;
  const t = s.queue[s.qi];
  const dig = moves.some((id) => s.L.vehicles[id].type === t) ? null : diggers(s, t);
  const soon = (id) => {
    const i = s.queue.indexOf(s.L.vehicles[id].type, s.qi);
    return i === -1 ? 1e9 : i;
  };
  const rank = (id) => (s.L.vehicles[id].type === t ? 0 : dig && dig.has(id) ? 1 : 2);
  return moves
    .map((id) => ({ id, r: rank(id), q: soon(id) }))
    .sort((a, b) => a.r - b.r || a.q - b.q || a.id - b.id)
    .map((m) => m.id);
}

// Returns { solvable: true, path: [vehicle ids] } | { solvable: false } | { solvable: null } when the budget ran out.
export function solve(state, maxNodes = 40000) {
  const dead = new Set();
  let nodes = 0;
  let out = false;
  const path = [];
  const dfs = (s) => {
    settle(s);
    if (isWon(s)) return true;
    if (freeSlot(s) === -1) return false;
    const k = key(s);
    if (dead.has(k)) return false;
    if (++nodes > maxNodes) { out = true; return false; }
    for (const id of orderedMoves(s)) {
      const n = clone(s);
      tapVehicle(n, id);
      path.push(id);
      if (dfs(n)) return true;
      path.pop();
      if (out) return false;
    }
    dead.add(k);
    return false;
  };
  const ok = dfs(clone(state));
  if (ok) return { solvable: true, path: path.slice(), nodes };
  return { solvable: out ? null : false, nodes };
}
