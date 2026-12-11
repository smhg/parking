// Vehicles on the move. Each one follows its own track, but they share the road and never drive through
// each other. All coordinates are playfield units (see board.js).
//
// How they stay apart:
//  - Following: a vehicle only moves to a place that does not bring it closer than GAP to another one.
//    On a one-way road that makes them queue up behind each other.
//  - Manoeuvres: the start of a track (driving out of the lot onto the road, backing out of a bay) is one
//    piece. A vehicle waits where it stands until that whole piece is free, then reserves it; the others stop
//    short of a reserved piece. So nobody ends up nose to nose at a merge, and the swing of a turning vehicle
//    has room.
//  - A bay that is still being left: the vehicle that is on its way to it waits outside the leaver's way.
//  - Vehicles that are waiting in the lot are no obstacle for vehicles on the road (they are parked).
const STEP = 10;      // a track is checked at poses this far apart
const GAP = 6;        // room kept between two vehicles
const ACC = 5200;     // units / s^2
const DEC = 4200;
const LOOK = 180;     // how far ahead a vehicle looks (to brake in time)
const PATIENCE = 5;   // seconds; a vehicle that is stuck this long squeezes through (safety net, should not happen)

const lerp = (a, b, t) => a + (b - a) * t;

function poseAt(nodes, d, i) {
  while (i < nodes.length - 2 && nodes[i + 1].d <= d) i++;
  const a = nodes[i], b = nodes[i + 1];
  const span = b.d - a.d;
  const t = span > 0 ? Math.max(0, Math.min(1, (d - a.d) / span)) : 1;
  let hx = lerp(a.hx, b.hx, t), hy = lerp(a.hy, b.hy, t);
  const h = Math.hypot(hx, hy) || 1;
  hx /= h; hy /= h;
  return { i, x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), hx, hy, s: lerp(a.s, b.s, t), a: lerp(a.a, b.a, t) };
}

// A body as a capsule: the line from (ax, ay) to (bx, by) with thickness r around it. (Smooth sides: with a
// row of circles a nose can nestle in between two of them and then blocks the vehicle that is passing.)
function shape(body, p) {
  const r = body.w * p.s * 0.4;
  const half = Math.max(0.5, body.len * p.s * 0.5 - r - 2);
  return {
    x: p.x, y: p.y, R: half + r, r,
    ax: p.x - p.hx * half, ay: p.y - p.hy * half, bx: p.x + p.hx * half, by: p.y + p.hy * half,
  };
}

function pointToLine(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}
const side = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);

// Room between two shapes (when they are far apart: a lower bound, which is all that is needed).
export function room(a, b) {
  const far = Math.hypot(a.x - b.x, a.y - b.y) - a.R - b.R;
  if (far >= GAP) return far;
  const crossing = side(a.ax, a.ay, a.bx, a.by, b.ax, b.ay) * side(a.ax, a.ay, a.bx, a.by, b.bx, b.by) < 0
    && side(b.ax, b.ay, b.bx, b.by, a.ax, a.ay) * side(b.ax, b.ay, b.bx, b.by, a.bx, a.by) < 0;
  const between = crossing ? 0 : Math.min(
    pointToLine(a.ax, a.ay, b.ax, b.ay, b.bx, b.by), pointToLine(a.bx, a.by, b.ax, b.ay, b.bx, b.by),
    pointToLine(b.ax, b.ay, a.ax, a.ay, a.bx, a.by), pointToLine(b.bx, b.by, a.ax, a.ay, a.bx, a.by),
  );
  return between - a.r - b.r;
}

export class Traffic {
  // draw(el, pose) puts an element at a pose
  constructor(draw) {
    this.draw = draw;
    this.cars = [];
    this.leaving = {}; // bay index -> the vehicle that is leaving it
    this.raf = 0;
    this.last = 0;
    this.squeezes = 0;
    this.room = room; // for the tests
    this.tick = (ts) => this.frame(ts);
  }

  // nodes: [{ x, y, hx, hy, s, a, d }], d = how far along the track (it may count a turn as longer than it is).
  // body: { w, len } at size 1.
  // kind 'in': out of the lot and to bay `slot`; up to lotD it is inside the lot. kind 'out': leaves bay `slot`.
  // pieces: [[from, to], ...] in d, in order: the manoeuvres (leaving the lot or the bay, every turn).
  add({ el, nodes, body, speed, kind = 'in', slot = -1, lotD = 0, pieces = [] }) {
    return new Promise((resolve) => {
      const total = nodes[nodes.length - 1].d;
      const samples = [];
      let i = 0;
      for (let k = 0; ; k++) {
        const d = Math.min(total, k * STEP);
        const p = poseAt(nodes, d, i);
        i = p.i;
        const sh = shape(body, p);
        sh.d = d;
        samples.push(sh);
        if (d >= total) break;
      }
      const idx = (dist) => Math.min(samples.length - 1, Math.ceil(dist / STEP));
      const secs = []; // the pieces as sample numbers; pieces that touch become one
      for (const [from, to] of pieces) {
        const a = Math.min(samples.length - 1, Math.floor(from / STEP)), b = idx(to);
        const prev = secs[secs.length - 1];
        if (prev && a <= prev[1] + 1) prev[1] = Math.max(prev[1], b);
        else secs.push([a, b]);
      }
      const car = {
        el, nodes, body, speed, kind, slot, total, samples, resolve, secs,
        lotIdx: kind === 'in' ? idx(lotD) : -1,
        d: 0, k: 0, i: 0, v: 0, wait: 0, ghost: 0, sec: 0, locked: false, cur: samples[0],
      };
      if (kind === 'out') this.leaving[slot] = car;
      this.cars.push(car);
      this.draw(el, poseAt(nodes, 0, 0));
      if (!this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
    });
  }

  clear() {
    const cars = this.cars;
    this.cars = [];
    this.leaving = {};
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const car of cars) { car.el.classList.remove('waiting'); car.resolve(false); }
  }

  // May car A stand at its sample j?
  blocked(A, j) {
    const s = A.samples[j];
    const mine = A.locked && j <= A.secs[A.sec][1];
    for (const O of this.cars) {
      if (O === A) continue;
      if (O.kind === 'in' && O.d === 0 && j > A.lotIdx) continue; // still parked in the lot
      const c = room(s, O.cur);
      if (c < GAP && c < room(A.cur, O.cur) - 0.01) { A.why = ['body', O, j]; return true; }
      // the piece O has reserved, or, for the vehicle that is bound for the bay O is leaving, O's way out
      const own = O === this.leaving[A.slot] && A.kind === 'in';
      if (!own && !(O.locked && !mine)) continue;
      for (let m = O.k + 1; m <= O.secs[O.sec][1]; m++) {
        const z = room(s, O.samples[m]);
        if (z < GAP && z < room(A.cur, O.samples[m]) - 0.01) { A.why = [own ? 'leaver' : 'reserved', O, j]; return true; }
      }
    }
    return false;
  }

  frame(ts) {
    const dt = this.last ? Math.min(0.05, (ts - this.last) / 1000) : 0.016;
    this.last = ts;
    for (const car of this.cars.slice()) {
      const n = car.samples.length;
      const ghost = car.ghost > 0;
      let moved = false;
      let limit = n - 1; // the furthest sample it may go to now
      const sec = car.secs[car.sec];
      if (sec && !car.locked) {
        // The next manoeuvre: reserve it when it is near and all of it is free, else stop where it begins.
        if (car.samples[sec[0]].d <= car.d + LOOK) {
          let ok = true;
          if (!ghost) for (let j = car.k + 1; j <= sec[1] && ok; j++) ok = !this.blocked(car, j);
          car.locked = ok;
        }
        if (!car.locked) limit = sec[0];
      }
      {
        let j = car.k, stopped = false;
        while (j < limit && car.samples[j + 1].d <= car.d + LOOK) {
          if (!ghost && this.blocked(car, j + 1)) { stopped = true; break; }
          j++;
        }
        const space = car.samples[j].d - car.d;
        if (space > 0.01) {
          let v = Math.min(car.speed, car.v + ACC * dt);
          if (stopped || j === limit) v = Math.min(v, Math.sqrt(2 * DEC * space) + 90);
          car.d = Math.min(car.samples[j].d, car.d + v * dt);
          car.v = v;
          while (car.k + 1 < n && car.samples[car.k + 1].d <= car.d + 0.001) car.k++;
          const p = poseAt(car.nodes, car.d, car.i);
          car.i = p.i;
          car.cur = shape(car.body, p);
          this.draw(car.el, p);
          moved = true;
        }
      }
      if (moved) {
        car.wait = 0;
        car.why = null;
        car.ghost = Math.max(0, car.ghost - dt);
        car.el.classList.remove('waiting');
      } else {
        car.v = 0;
        car.wait += dt;
        if (car.wait > 0.12 && car.d === 0) car.el.classList.add('waiting');
        if (car.wait > PATIENCE) {
          if (this.log) { // for dev/tests/traffic.json
            const brief = (c) => `${c.kind}${c.slot} d${Math.round(c.d)}/${Math.round(c.total)} at ${Math.round(c.cur.x)},${Math.round(c.cur.y)} piece ${c.sec}/${c.secs.length}${c.locked ? ' reserved' : ''}`;
            this.log.push(this.cars.map((c) => brief(c) + (c.why ? ` <- ${c.why[0]} of [${brief(c.why[1])}] at sample ${c.why[2]} (now ${c.k})` : '') + (c === car ? '  ** gives up' : '')));
          }
          car.ghost = 1.5; car.wait = 0; this.squeezes++;
        }
      }
      while (car.secs[car.sec] && car.k >= car.secs[car.sec][1]) { // a manoeuvre is done
        car.sec++;
        car.locked = false;
        if (this.leaving[car.slot] === car) delete this.leaving[car.slot]; // the bay is free once it is out
      }
      // (A step can end a hair before the last sample, which is too little to move again: that is the end too.)
      if (car.d >= car.total - 0.01) {
        this.cars.splice(this.cars.indexOf(car), 1);
        if (this.leaving[car.slot] === car) delete this.leaving[car.slot];
        car.resolve(true);
      }
    }
    this.raf = this.cars.length ? requestAnimationFrame(this.tick) : 0;
  }
}
