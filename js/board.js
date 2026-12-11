// Draws the playfield and plays the animations. It knows nothing about rules: game.js tells it what happened.
//
// Everything is laid out in "portrait units" (720 x 1100): pavement with the queue on top, the bays below it,
// then the road and the lot. On a wide screen the same layout is mirrored over its diagonal (x and y swap),
// so the pavement is on the left and the lot on the right; pt() and ang() do that mapping in one place.
import { DIRS, capacity, isHorizontal, MAX_EXTRA_SLOTS } from './core/model.js';
import { vehicleSvg, personSvg, liftSvg, theme } from './art.js';

const PW = 720, PH = 1100;
const WALK_H = 146;
const BAY = { pitch: 100, w: 88, top: 156, h: 264, vehTop: 166, cell: 74, pipsY: 404 };
const LANE = { top: 462, left: 35, right: 685, bottom: 1068 };
const LOT = { x: 72, y: 508, w: 576, h: 526 };
const PERSON = { w: 44, h: 58 };
const SPEED = 1250; // units per second

const lerp = (a, b, t) => a + (b - a) * t;

export class BoardView {
  constructor(host, hooks) {
    this.host = host;
    this.hooks = hooks;
    this.root = document.createElement('div');
    this.root.className = 'playfield';
    host.append(this.root);
    this.anims = new Set();
    this.land = false;
    this.level = null;
    this.veh = {};
    this.people = [];
    this.root.addEventListener('pointerdown', (e) => {
      const v = e.target.closest('.veh');
      if (v && v.dataset.lot === '1') { e.preventDefault(); this.hooks.onVehicle(Number(v.dataset.id)); return; }
      if (e.target.closest('.bay.locked')) this.hooks.onLockedBay();
    });
    new ResizeObserver(() => this.fit()).observe(host);
  }

  // ---------- geometry ----------
  pt(x, y) { return this.land ? { x: y, y: x } : { x, y }; }
  ang(hx, hy) {
    const [x, y] = this.land ? [hy, hx] : [hx, hy];
    return (Math.atan2(x, -y) * 180) / Math.PI;
  }
  lotCenter(v) {
    const c = this.cell;
    return isHorizontal(v)
      ? { x: this.ox + (v.x + v.len / 2) * c, y: this.oy + (v.y + 0.5) * c }
      : { x: this.ox + (v.x + 0.5) * c, y: this.oy + (v.y + v.len / 2) * c };
  }
  bayX(k) { return PW / 2 + (k - (this.bayCount - 1) / 2) * BAY.pitch; }
  bayCenter(k, len) { return { x: this.bayX(k), y: BAY.vehTop + (len * BAY.cell) / 2 }; }
  spot(i) {
    const per = this.land ? 13 : 14;
    const a = i % per, row = Math.floor(i / per);
    const along = this.land ? (row % 2 ? 664 - a * 52 : 40 + a * 52) : (row % 2 ? 670 - a * 48 : 46 + a * 48);
    const across = 108 - row * 64;
    return this.land ? { x: across, y: along } : { x: along, y: across };
  }
  get visible() { return this.land ? 25 : 27; }

  fit() {
    const cw = this.host.clientWidth, ch = this.host.clientHeight;
    if (!cw || !ch) return;
    const land = cw > ch * 1.08;
    const changed = land !== this.land;
    this.land = land;
    this.W = land ? PH : PW;
    this.H = land ? PW : PH;
    const s = Math.min(cw / this.W, ch / this.H);
    this.root.style.width = this.W + 'px';
    this.root.style.height = this.H + 'px';
    this.root.style.transform = `translate(-50%, -50%) scale(${s})`;
    if (changed && this.level) this.hooks.onRelayout();
  }

  // ---------- building ----------
  setLevel(level, state) {
    this.level = level;
    this.fit();
    this.build(state);
  }

  build(state) {
    const L = this.level;
    this.cancelAll();
    this.cell = Math.min(LOT.w / L.cols, LOT.h / L.rows, 96);
    this.ox = LOT.x + (LOT.w - L.cols * this.cell) / 2;
    this.oy = LOT.y + (LOT.h - L.rows * this.cell) / 2;
    this.bayCount = L.slots + MAX_EXTRA_SLOTS;
    this.root.classList.toggle('land', this.land);
    this.root.innerHTML = this.scenery() + '<div class="bays"></div><div class="lotlayer"></div><div class="walklayer"></div><div class="qcount" hidden></div><div class="finger" hidden></div>';
    this.elBays = this.root.querySelector('.bays');
    this.elLot = this.root.querySelector('.lotlayer');
    this.elWalk = this.root.querySelector('.walklayer');
    this.elCount = this.root.querySelector('.qcount');
    this.elFinger = this.root.querySelector('.finger');
    this.elFinger.innerHTML = '<svg viewBox="0 0 64 64"><path d="M26 6c-4 0-7 3-7 7v22l-4-4c-3-3-8-2-10 1-2 3-1 6 1 9l12 15c2 3 6 5 10 5h14c7 0 13-6 13-13V30c0-3-3-6-6-6-2 0-3 1-4 2-1-2-3-4-6-4-2 0-3 1-4 2V13c0-4-4-7-9-7z" fill="#fff" stroke="#2b2d42" stroke-width="4" stroke-linejoin="round"/></svg>';
    this.bays = [];
    for (let k = 0; k < this.bayCount; k++) {
      const el = document.createElement('div');
      el.className = 'bay';
      const p = this.pt(this.bayX(k) - BAY.w / 2, BAY.top);
      const w = this.land ? BAY.h : BAY.w, h = this.land ? BAY.w : BAY.h;
      el.style.cssText = `left:${p.x}px;top:${p.y}px;width:${w}px;height:${h}px`;
      const pp = this.land ? `left:${BAY.pipsY - BAY.top}px;top:${BAY.w / 2}px` : `left:${BAY.w / 2}px;top:${BAY.pipsY - BAY.top}px`;
      el.innerHTML = `<div class="plus"></div><div class="pips" style="${pp}"></div>`;
      this.elBays.append(el);
      this.bays.push(el);
    }
    this.sync(state);
  }

  scenery() {
    const R = (x, y, w, h, extra = '') => (this.land
      ? `<rect x="${y}" y="${x}" width="${h}" height="${w}" ${extra}/>`
      : `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`);
    const Ln = (x1, y1, x2, y2, extra = '') => (this.land
      ? `<line x1="${y1}" y1="${x1}" x2="${y2}" y2="${x2}" ${extra}/>`
      : `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`);
    const L = this.level, c = this.cell, ox = this.ox, oy = this.oy;
    let s = `<svg class="scenery" viewBox="0 0 ${this.W} ${this.H}" width="${this.W}" height="${this.H}">`;
    s += R(0, WALK_H, PW, PH - WALK_H, 'fill="var(--ground)"');
    s += R(0, 0, PW, WALK_H, 'fill="var(--walk)"');
    for (let x = 60; x < PW; x += 60) s += Ln(x, 0, x, WALK_H, 'stroke="var(--walkLine)" stroke-width="2" opacity=".6"');
    s += Ln(0, WALK_H / 2 + 3, PW, WALK_H / 2 + 3, 'stroke="var(--walkLine)" stroke-width="2" opacity=".6"');
    s += R(0, WALK_H - 5, PW, 9, 'fill="var(--walkLine)"');
    const f = this.spot(0); // a mat where the first in line stands
    s += `<ellipse cx="${f.x}" cy="${f.y + 22}" rx="27" ry="12" fill="var(--ui)" stroke="var(--uiDark)" stroke-width="3"/>`;
    // road: a band under the bays plus a ring around the lot
    s += R(0, 428, PW, PH - 428, 'fill="var(--road)"');
    const dash = 'stroke="var(--roadLine)" stroke-width="5" stroke-dasharray="22 20" stroke-linecap="round" opacity=".75" fill="none"';
    s += Ln(LANE.left, LANE.top, LANE.right, LANE.top, dash);
    s += Ln(LANE.left, LANE.top + 34, LANE.left, LANE.bottom, dash);
    s += Ln(LANE.right, LANE.top + 34, LANE.right, LANE.bottom, dash);
    s += Ln(LANE.left + 34, LANE.bottom, LANE.right - 34, LANE.bottom, dash);
    // the lot
    const pad = 9;
    s += R(ox - pad, oy - pad, L.cols * c + 2 * pad, L.rows * c + 2 * pad, 'rx="18" fill="var(--lot)" stroke="var(--lotLine)" stroke-width="4"');
    for (let x = 1; x < L.cols; x++) s += Ln(ox + x * c, oy + 6, ox + x * c, oy + L.rows * c - 6, 'stroke="var(--lotLine)" stroke-width="2" opacity=".55"');
    for (let y = 1; y < L.rows; y++) s += Ln(ox + 6, oy + y * c, ox + L.cols * c - 6, oy + y * c, 'stroke="var(--lotLine)" stroke-width="2" opacity=".55"');
    return s + '</svg>';
  }

  cancelAll() {
    for (const a of [...this.anims]) a.cancel();
    this.anims.clear();
  }

  // Redraw every moving thing from the state, without animation (start, undo, rotate the tablet).
  sync(state) {
    this.cancelAll();
    this.elLot.innerHTML = '';
    this.veh = {};
    this.root.classList.remove('picking');
    this.clearHint();
    const L = this.level;
    for (const v of L.vehicles) {
      if (state.lot[v.id]) this.makeVehicle(v, state.revealed[v.id], true);
    }
    this.bays.forEach((bay, k) => {
      bay.classList.toggle('locked', k >= state.dock.length);
      const id = state.dock[k];
      if (id == null) { this.setPips(k, 0, 0, ''); return; }
      const v = L.vehicles[id];
      const el = this.makeVehicle(v, true, false);
      const c = this.bayCenter(k, v.len);
      this.place(el, c.x, c.y, this.ang(0, -1), BAY.cell / this.cell);
      this.setPips(k, state.fill[id], capacity(v), theme().types[v.type].color);
    });
    this.syncQueue(state);
  }

  makeVehicle(v, revealed, onLot) {
    const el = document.createElement('div');
    el.className = 'veh';
    el.dataset.id = v.id;
    el.dataset.lot = onLot ? '1' : '0';
    el.style.width = this.cell + 'px';
    el.style.height = this.cell * v.len + 'px';
    const c = this.lotCenter(v);
    const [dx, dy] = DIRS[v.dir];
    const a = this.ang(dx, dy);
    // the question mark stays upright whichever way the vehicle points
    const qm = revealed ? '' : `<div class="qm" style="rotate:${-a}deg"><svg viewBox="0 0 40 40"><path d="M13 14a7.5 7.5 0 1 1 11 6.5c-3 1.7-4 3.2-4 6" fill="none" stroke="var(--outline)" stroke-width="5.5" stroke-linecap="round"/><circle cx="20" cy="33.5" r="3.2" fill="var(--outline)"/></svg></div>`;
    el.innerHTML = '<div class="ring"></div>' + vehicleSvg(revealed ? v.type : 'm', v.len) + qm;
    this.place(el, c.x, c.y, a, 1);
    this.elLot.append(el);
    this.veh[v.id] = el;
    return el;
  }

  tf(el, x, y, a, s) {
    const p = this.pt(x, y);
    const w = parseFloat(el.style.width), h = parseFloat(el.style.height);
    return `translate(${(p.x - w / 2).toFixed(1)}px, ${(p.y - h / 2).toFixed(1)}px) rotate(${a.toFixed(1)}deg) scale(${s.toFixed(3)})`;
  }
  place(el, x, y, a, s) { el.style.transform = this.tf(el, x, y, a, s); }

  // Plays keyframes and leaves the element in its last pose. Resolves false when cancelled (undo, restart).
  async run(el, frames, opts) {
    el.style.transform = frames[frames.length - 1].transform;
    const a = el.animate(frames, opts);
    this.anims.add(a);
    try { await a.finished; return true; } catch (e) { return false; } finally { this.anims.delete(a); }
  }

  // nodes: [{ x, y, hx, hy, s, d }] in portrait units; d = distance travelled so far.
  frames(el, nodes) {
    const total = nodes[nodes.length - 1].d || 1;
    let prev = null;
    return nodes.map((n) => {
      let a = this.ang(n.hx, n.hy);
      if (prev !== null) a = prev + ((((a - prev) % 360) + 540) % 360) - 180;
      prev = a;
      return { transform: this.tf(el, n.x, n.y, a, n.s), offset: Math.min(1, n.d / total) };
    });
  }

  // A drive along straight stretches with rounded-off corners; the size changes over the last two stretches.
  route(pts, s0, s1) {
    const segs = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > 0.5) segs.push({ a, b, len, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len });
    }
    const total = segs.reduce((t, g) => t + g.len, 0);
    const tail = segs.slice(-2).reduce((t, g) => t + g.len, 0);
    const nodes = [];
    let d = 0;
    segs.forEach((g, i) => {
      const cutA = i === 0 ? 0 : Math.min(34, g.len / 2);
      const cutB = i === segs.length - 1 ? 0 : Math.min(34, g.len / 2);
      for (const along of [cutA, g.len - cutB]) {
        const dd = d + along;
        const k = dd <= total - tail ? 0 : (dd - (total - tail)) / tail;
        nodes.push({ x: g.a.x + g.ux * along, y: g.a.y + g.uy * along, hx: g.ux, hy: g.uy, s: lerp(s0, s1, k), d: dd });
      }
      d += g.len;
    });
    return { nodes, total };
  }

  // ---------- animations ----------
  exit(v, slot, lifted) {
    const el = this.veh[v.id];
    el.dataset.lot = '0';
    el.classList.remove('hint');
    this.elLot.append(el); // on top of the parked ones
    const start = this.lotCenter(v);
    const end = this.bayCenter(slot, v.len);
    const ds = BAY.cell / this.cell;
    const [dx, dy] = DIRS[v.dir];
    const parked = (ok) => { if (ok) this.setPips(slot, 0, capacity(v), theme().types[v.type].color); return ok; };
    if (lifted) {
      const lift = document.createElement('div');
      lift.className = 'lift';
      lift.innerHTML = liftSvg();
      el.append(lift);
      const dist = Math.hypot(end.x - start.x, end.y - start.y);
      const nodes = [
        { ...start, hx: dx, hy: dy, s: 1, d: 0 },
        { ...start, hx: dx, hy: dy, s: 1.22, d: dist * 0.22 },
        { ...end, hx: 0, hy: -1, s: ds * 1.22, d: dist * 1.05 },
        { ...end, hx: 0, hy: -1, s: ds, d: dist * 1.25 },
      ];
      return this.run(el, this.frames(el, nodes), { duration: 700 + dist * 0.7, easing: 'ease-in-out' }).then((ok) => { lift.remove(); return parked(ok); });
    }
    const pts = [start];
    if (v.dir === 'U') pts.push({ x: start.x, y: LANE.top });
    else if (v.dir === 'D') {
      const side = start.x < PW / 2 || (start.x === PW / 2 && end.x < PW / 2) ? LANE.left : LANE.right;
      pts.push({ x: start.x, y: LANE.bottom }, { x: side, y: LANE.bottom }, { x: side, y: LANE.top });
    } else {
      const side = v.dir === 'L' ? LANE.left : LANE.right;
      pts.push({ x: side, y: start.y }, { x: side, y: LANE.top });
    }
    pts.push({ x: end.x, y: LANE.top }, end);
    const { nodes, total } = this.route(pts, 1, ds);
    return this.run(el, this.frames(el, nodes), { duration: Math.max(420, (total / SPEED) * 1000), easing: 'cubic-bezier(.4,.05,.5,1)' }).then(parked);
  }

  // The full vehicle backs out of its bay and drives off; the element removes itself.
  depart(v, slot) {
    const el = this.veh[v.id];
    if (!el) return Promise.resolve(false);
    delete this.veh[v.id];
    this.setPips(slot, 0, 0, '');
    const c = this.bayCenter(slot, v.len);
    const ds = BAY.cell / this.cell;
    const out = PW + 60 + v.len * BAY.cell;
    const nodes = [
      { x: c.x, y: c.y, hx: 0, hy: -1, s: ds, d: 0 },
      { x: c.x, y: LANE.top - 20, hx: 0, hy: -1, s: ds, d: LANE.top - 20 - c.y },
      { x: c.x + 50, y: LANE.top, hx: 1, hy: 0, s: ds, d: LANE.top - c.y + 60 },
      { x: out, y: LANE.top, hx: 1, hy: 0, s: ds, d: LANE.top - c.y + 60 + (out - c.x - 50) },
    ];
    return this.run(el, this.frames(el, nodes), { duration: 950, easing: 'cubic-bezier(.5,0,.8,.6)' }).then((ok) => { el.remove(); return ok; });
  }

  bump(v, free, blockerId) {
    const el = this.veh[v.id];
    if (!el || el.dataset.busy) return;
    el.dataset.busy = '1';
    const c = this.lotCenter(v);
    const [dx, dy] = DIRS[v.dir];
    const a = this.ang(dx, dy);
    const d = free * this.cell + 7;
    const home = this.tf(el, c.x, c.y, a, 1);
    const far = this.tf(el, c.x + dx * d, c.y + dy * d, a, 1);
    const t = 150 + free * 45;
    this.run(el, [{ transform: home }, { transform: far, offset: 0.45 }, { transform: home }], { duration: t * 2, easing: 'ease-out' }).then(() => { delete el.dataset.busy; });
    const b = this.veh[blockerId];
    if (b && !b.dataset.busy) {
      const base = b.style.transform;
      const anim = b.animate([{ transform: base }, { transform: base + ' rotate(4deg)' }, { transform: base + ' rotate(-4deg)' }, { transform: base }], { duration: 260, delay: t * 0.8 });
      this.anims.add(anim);
      anim.finished.catch(() => {}).finally(() => this.anims.delete(anim));
    }
  }

  reveal(v) {
    const el = this.veh[v.id];
    if (!el) return;
    el.querySelector('.qm')?.remove();
    el.querySelector('svg').outerHTML = vehicleSvg(v.type, v.len);
    if (el.dataset.lot !== '1') return; // already driving: no pulse, it would fight the drive
    const base = el.style.transform;
    const anim = el.animate([{ transform: base }, { transform: base + ' scale(1.18)' }, { transform: base }], { duration: 380, easing: 'ease-out' });
    this.anims.add(anim);
    anim.finished.catch(() => {}).finally(() => this.anims.delete(anim));
  }

  // ---------- queue ----------
  makePerson(type, i) {
    const el = document.createElement('div');
    el.className = 'per';
    el.innerHTML = personSvg(type);
    this.placePerson(el, i);
    this.elWalk.append(el);
    return el;
  }
  placePerson(el, i) {
    const p = this.spot(i);
    el.style.transform = `translate(${p.x - PERSON.w / 2}px, ${p.y - PERSON.h / 2}px)`;
    el.style.zIndex = this.land ? String(Math.round(p.y)) : '';
  }
  syncQueue(state, pop = false) {
    for (const p of this.people) p.remove(); // figures in mid-hop are not in this list and finish on their own
    this.people = [];
    const n = Math.min(this.visible, state.queue.length - state.qi);
    for (let i = 0; i < n; i++) {
      const el = this.makePerson(state.queue[state.qi + i], i);
      if (pop) el.classList.add('fresh');
      this.people.push(el);
    }
    this.updateCount(state);
  }
  updateCount(state) {
    this.people.forEach((p, i) => p.classList.toggle('front', i === 0));
    const more = state.queue.length - state.qi - this.people.length;
    this.elCount.hidden = more <= 0;
    if (more > 0) {
      const p = this.spot(this.visible);
      this.elCount.textContent = '+' + more;
      this.elCount.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
    }
  }
  // Call after the rules moved the first figure into vehicle v (state.qi already points past it).
  boardPerson(state, v, slot, seat) {
    const el = this.people.shift();
    this.people.forEach((p, i) => this.placePerson(p, i));
    const nextIndex = state.qi + this.people.length;
    if (nextIndex < state.queue.length && this.people.length < this.visible) {
      const fresh = this.makePerson(state.queue[nextIndex], this.people.length);
      fresh.classList.add('fresh');
      this.people.push(fresh);
    }
    this.updateCount(state);
    const color = theme().types[v.type].color;
    if (!el) { this.setPips(slot, seat + 1, capacity(v), color); return Promise.resolve(true); }
    const from = el.style.transform;
    const c = this.bayCenter(slot, v.len);
    const p = this.pt(c.x, c.y + (seat - capacity(v) / 2) * 6);
    const to = `translate(${p.x - PERSON.w / 2}px, ${p.y - PERSON.h / 2}px)`;
    el.style.transition = 'none';
    el.style.zIndex = '2000';
    const mid = this.pt(c.x, BAY.top - 8);
    const via = `translate(${mid.x - PERSON.w / 2}px, ${mid.y - PERSON.h / 2}px)`;
    return this.run(el, [
      { transform: from + ' scale(1)', opacity: 1 },
      { transform: via + ' scale(1.05)', opacity: 1, offset: 0.55 },
      { transform: to + ' scale(.45)', opacity: 0.2 },
    ], { duration: 300, easing: 'ease-in' }).then((ok) => {
      el.remove();
      if (ok) {
        this.setPips(slot, seat + 1, capacity(v), color);
        const car = this.veh[v.id];
        if (car) car.animate([{ scale: '1' }, { scale: '1.06' }, { scale: '1' }], { duration: 140 });
      }
      return ok;
    });
  }

  // ---------- bays ----------
  setPips(slot, fill, cap, color) {
    const pips = this.bays[slot].querySelector('.pips');
    if (!cap) { pips.innerHTML = ''; return; }
    pips.style.gridTemplateColumns = `repeat(${this.land ? 2 : cap / 2}, 14px)`;
    let s = '';
    for (let i = 0; i < cap; i++) s += `<i${i < fill ? ` class="on" style="background:${color}"` : ''}></i>`;
    pips.innerHTML = s;
  }
  unlockBay(k) {
    const bay = this.bays[k];
    bay.classList.remove('locked');
    bay.animate([{ scale: '1' }, { scale: '1.15' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
  }
  nope() {
    for (const bay of this.bays) {
      if (bay.classList.contains('locked')) continue;
      bay.animate([{ translate: '0 0' }, { translate: '5px 0' }, { translate: '-5px 0' }, { translate: '0 0' }], { duration: 220 });
    }
  }
  pulseLocked() {
    const bay = this.bays.find((b) => b.classList.contains('locked'));
    if (bay) bay.animate([{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], { duration: 500, iterations: 2 });
  }

  // ---------- hints ----------
  hint(v, withFinger) {
    this.clearHint();
    const el = this.veh[v.id];
    if (!el) return;
    el.classList.add('hint');
    this.elLot.append(el);
    if (withFinger) {
      const c = this.lotCenter(v);
      const p = this.pt(c.x, c.y);
      this.elFinger.style.left = p.x + 'px';
      this.elFinger.style.top = p.y + 'px';
      this.elFinger.hidden = false;
    }
  }
  clearHint() {
    for (const el of Object.values(this.veh)) el.classList.remove('hint');
    if (this.elFinger) this.elFinger.hidden = true;
  }
  setPicking(on) { this.root.classList.toggle('picking', on); }
}
