// Depth-first search for a winning order from any position. Used for hints and to test generated levels.
import { clone, settle, isWon, freeSlot, exitable, tapVehicle, lotIds, inFront } from './model.js';

const key = (s) => s.lot.map((b) => (b ? 1 : 0)).join('') + '|' + s.order.map((id) => id + ':' + s.fill[id]).join(',') + '|' + s.dock.length;

// Vehicles that must leave before some vehicle of type t can (those in front of it, and the one with the key
// to a barrier in its way).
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

// A move is the id of a vehicle that can leave; with a roped pair its partner leaves too.
function orderedMoves(s) {
  const moves = exitable(s);
  if (moves.length < 2 || s.qi >= s.queue.length) return moves;
  const t = s.queue[s.qi];
  const both = (id) => (s.link[id] === -1 ? [id] : [id, s.link[id]]);
  const isType = (id) => both(id).some((v) => s.L.vehicles[v].type === t);
  const dig = moves.some(isType) ? null : diggers(s, t);
  const soon = (id) => Math.min(...both(id).map((v) => {
    const i = s.queue.indexOf(s.L.vehicles[v].type, s.qi);
    return i === -1 ? 1e9 : i;
  }));
  const rank = (id) => (isType(id) ? 0 : dig && both(id).some((v) => dig.has(v)) ? 1 : 2);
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
      if (!tapVehicle(n, id).ok) continue; // a roped pair that needs two bays when one is free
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
