// Draws the playfield and plays the animations. It knows nothing about rules: game.js tells it what happened.
//
// Everything is laid out in "portrait units" (720 x 1100): pavement with the queue on top, the bays below it,
// then the road and the lot. On a wide screen the same layout is mirrored over its diagonal (x and y swap),
// so the pavement is on the left and the lot on the right; pt() and ang() do that mapping in one place.
import { DIRS, capacity, cellsOf, isHorizontal, sleepLeft, barrierOpen, MAX_EXTRA_SLOTS } from './core/model.js';
import { vehicleSvg, personSvg, liftSvg, theme } from './art.js';
import { Traffic } from './traffic.js';
import { makeRng, hashSeed } from './core/rng.js';

const PW = 720, PH = 1100;
const WALK_H = 146;
const BAY = { pitch: 100, w: 88, top: 156, h: 240, vehTop: 164, cell: 66, pipsY: 379 };
const ROAD_Y = 404; // the road starts here; everything below it is asphalt
const LANE = { top: 438, left: 35, right: 685, bottom: 1068 };
const LOT = { x: 72, y: 484, w: 576, h: 550 };
const MIN_TOUCH = 48; // CSS px: the smallest side a tappable thing should have (Android/Material guideline)

// Small things on the floor of the lot, drawn for a cell of 100 around 0,0. They show up as the lot empties.
const PUDDLE = '<path d="M-26-6c4-14 22-16 32-8 12-4 22 6 16 16-4 10-20 12-30 8-12 4-22-4-18-16z" fill="#bfe3ff" opacity=".45"/><path d="M-12-4c4-4 10-5 15-3" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>';
const LEAVES = '<g opacity=".8"><path d="M-14 6c0-10 8-16 16-16 0 10-6 16-16 16z" fill="#7cb86a"/><path d="M6 14c-4-8 0-16 8-20 4 8 0 16-8 20z" fill="#e0a84a"/><path d="M-8-12c6-4 12-2 16 4-6 4-12 2-16-4z" fill="#c9783e"/></g>';
// A closed bay: a red and white barrier between two cones.
const CONE = '<path d="M-9 12h18l-6-22h-6z" fill="#ff8a1e" stroke="var(--outline)" stroke-width="2.5" stroke-linejoin="round"/><path d="M-6.3 2h12.6l-1.4-5h-9.8z" fill="#fff"/><rect x="-12" y="11" width="24" height="5" rx="2" fill="#ff8a1e" stroke="var(--outline)" stroke-width="2.5"/>';
const GATE = `<svg viewBox="0 0 88 44"><defs><clipPath id="gatebar"><rect x="12" y="10" width="64" height="15" rx="5"/></clipPath></defs>
<rect x="12" y="10" width="64" height="15" rx="5" fill="#fff"/><g clip-path="url(#gatebar)" fill="#e63946"><path d="M14 25l12-15h10l-12 15zM36 25l12-15h10l-12 15zM58 25l12-15h10l-12 15z"/></g>
<rect x="12" y="10" width="64" height="15" rx="5" fill="none" stroke="var(--outline)" stroke-width="2.5"/>
<g transform="translate(13 22)">${CONE}</g><g transform="translate(75 22)">${CONE}</g></svg>`;
const FLOOR = {
  city: [
    '<ellipse cx="2" cy="3" rx="24" ry="17" fill="#000" opacity=".13"/><ellipse cx="-8" cy="-6" rx="11" ry="8" fill="#000" opacity=".12"/>', // oil
    '<circle r="22" fill="#000" opacity=".1"/><circle r="22" fill="none" stroke="#000" stroke-width="3.5" opacity=".22"/><path d="M-13-13L13 13M13-13L-13 13M0-18V18M-18 0H18" stroke="#000" stroke-width="3" opacity=".16"/>', // manhole
    '<path d="M0 22V-14M-13-4L0-18 13-4" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity=".4"/>', // painted arrow
    '<path d="M-24 8L-8-4l6 8 12-14 14 6" fill="none" stroke="#000" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" opacity=".22"/>', // crack
    PUDDLE, LEAVES,
  ],
  animals: [
    '<g fill="#fff" opacity=".45"><ellipse cx="0" cy="8" rx="13" ry="11"/><circle cx="-15" cy="-6" r="6"/><circle cx="-5" cy="-15" r="6"/><circle cx="7" cy="-15" r="6"/><circle cx="16" cy="-5" r="6"/></g>', // paw print
    '<g opacity=".85"><g fill="#fff"><circle cx="0" cy="-11" r="8"/><circle cx="10.5" cy="-3.4" r="8"/><circle cx="6.5" cy="9" r="8"/><circle cx="-6.5" cy="9" r="8"/><circle cx="-10.5" cy="-3.4" r="8"/></g><circle r="6" fill="#ffd034"/></g>', // daisy
    '<g opacity=".8"><g fill="#ff9ec4"><circle cx="0" cy="-9" r="6.5"/><circle cx="8.6" cy="-2.8" r="6.5"/><circle cx="5.3" cy="7.3" r="6.5"/><circle cx="-5.3" cy="7.3" r="6.5"/><circle cx="-8.6" cy="-2.8" r="6.5"/></g><circle r="4.5" fill="#fff6c9"/></g>', // pink flower
    '<path d="M0 16C-22 2-16-16 0-6 16-16 22 2 0 16z" fill="#fff" opacity=".4"/>', // heart
    PUDDLE, LEAVES,
  ],
};
// Obstacles (see DESIGN.md). All badges are drawn on a 40 x 40 grid and stay upright on a turned vehicle.
// A barrier's lock and the badge of the vehicle that carries its key have the same colour.
const KEY_COLORS = ['#ffd23f', '#6fd0ff', '#ff9ec4'];
const KEY_SHAPE = '<circle cx="13" cy="20" r="4.5"/><path d="M19 20h13M27 20v5M32 20v4"/>';
const keySvg = (c) => `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17.5" fill="#fff" stroke="var(--outline)" stroke-width="3.5"/>
<g transform="rotate(-40 20 20)" fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="var(--outline)" stroke-width="8.5">${KEY_SHAPE}</g><g stroke="${c}" stroke-width="4">${KEY_SHAPE}</g></g></svg>`;
// asleep: how many vehicles still have to leave before it wakes up
const snoozeSvg = (n) => `<svg viewBox="0 0 40 40"><circle cx="19" cy="22" r="16" fill="#3a4a86" stroke="var(--outline)" stroke-width="3.5"/>
<text x="19" y="${n > 9 ? 28.5 : 30}" text-anchor="middle" font-size="${n > 9 ? 18 : 23}" font-weight="900" fill="#fff">${n}</text>
<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M27 4h9l-9 10h9" stroke="var(--outline)" stroke-width="6.5"/><path d="M27 4h9l-9 10h9" stroke="#fff" stroke-width="2.8"/></g></svg>`;
// the rope between two vehicles: a knot on each (100 apart, the middles of two neighbouring cells)
const ROPE_LINE = 'M20 20Q70 31 120 20';
const ROPE = `<svg viewBox="0 0 140 40"><g fill="none" stroke-linecap="round"><path d="${ROPE_LINE}" stroke="var(--outline)" stroke-width="11"/><path d="${ROPE_LINE}" stroke="#f0cd8c" stroke-width="6"/><path d="${ROPE_LINE}" stroke="#b98a45" stroke-width="6" stroke-dasharray="3 9"/></g>
<g fill="#f0cd8c" stroke="var(--outline)" stroke-width="3.5"><circle cx="20" cy="20" r="9"/><circle cx="120" cy="20" r="9"/></g><g fill="var(--outline)"><circle cx="20" cy="20" r="2.6"/><circle cx="120" cy="20" r="2.6"/></g></svg>`;
// A barrier across w x 30: a red and white boom between two posts, with a lock in the key's colour. upright:
// the barrier itself is drawn turned a quarter, so the keyhole is turned back.
const barrierSvg = (w, color, k, upright) => {
  let stripes = '';
  for (let x = 6; x < w; x += 20) stripes += `M${x} 22l8-14h8l-8 14z`;
  return `<svg viewBox="0 0 ${w} 30"><defs><clipPath id="boom${k}"><rect x="9" y="8" width="${w - 18}" height="14" rx="6"/></clipPath></defs>
<g class="boom"><rect x="9" y="8" width="${w - 18}" height="14" rx="6" fill="#fff"/><path d="${stripes}" fill="#e63946" clip-path="url(#boom${k})"/><rect x="9" y="8" width="${w - 18}" height="14" rx="6" fill="none" stroke="var(--outline)" stroke-width="3"/></g>
<g fill="#ff8a1e" stroke="var(--outline)" stroke-width="3"><rect x="2" y="5" width="14" height="20" rx="5"/><rect x="${w - 16}" y="5" width="14" height="20" rx="5"/></g>
<g transform="${upright ? `rotate(-90 ${w / 2} 15)` : ''}"><g class="padlock"><circle cx="${w / 2}" cy="15" r="12.5" fill="${color}" stroke="var(--outline)" stroke-width="3"/><circle cx="${w / 2}" cy="12.5" r="3.6" fill="var(--outline)"/><path d="M${w / 2 - 3.2} 21.5l1.7-7h3l1.7 7z" fill="var(--outline)"/></g></g></svg>`;
};
const PERSON = { w: 44, h: 58 };
const SPEED = 1300; // units per second
const TURN = 60;    // extra length a turn counts for, so that it takes a moment
const REACH = 34;   // a bay this little behind a vehicle can still be reached without going round the lot

// The biggest lot (step on the generator's LADDER) this device can show with cells of at least MIN_TOUCH.
// Based on the screen held upright, not on the window, so a tablet gets the same levels in the browser and
// as installed app.
export function deviceCap(ladder, override) {
  if (Number.isInteger(override)) return Math.max(0, Math.min(ladder.length - 1, override));
  const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height);
  const rem = Math.max(14, Math.min(24, 0.023 * a)); // as in css/style.css
  const scale = Math.min(a / PW, (b - 9.8 * rem) / PH); // minus top bar and booster bar
  let best = 4; // 6x6 is always allowed, also on a phone
  ladder.forEach(([cols, rows], i) => {
    if (Math.min(LOT.w / cols, LOT.h / rows) * scale >= MIN_TOUCH - 0.5) best = Math.max(best, i);
  });
  return best;
}

export class BoardView {
  constructor(host, hooks) {
    this.host = host;
    this.hooks = hooks;
    this.root = document.createElement('div');
    this.root.className = 'playfield';
    host.append(this.root);
    this.anims = new Set();
    this.traffic = new Traffic((el, p) => { el.style.transform = this.tf(el, p.x, p.y, p.a, p.s); });
    this.land = false;
    this.level = null;
    this.veh = {};
    this.ropes = [];
    this.gates = [];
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
    // Always the upright layout: the line of people and the row of bays run left to right, which is the
    // easiest way for eyes to scan. (The sideways layout still exists in pt()/ang()/spot(), switched off.)
    const land = false;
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
      el.innerHTML = `<div class="gate">${GATE}</div><div class="plus"></div><div class="pips" style="${pp}"></div>`;
      this.elBays.append(el);
      this.bays.push(el);
    }
    this.sync(state);
  }

  // The still picture under everything: walkway, the bays painted on the asphalt, the one-way road round the
  // lot (arrows show the way the vehicles drive), and the lot with small things on its floor that show up as
  // it empties.
  scenery() {
    const R = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;
    const Ln = (x1, y1, x2, y2, extra = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
    const L = this.level, c = this.cell, ox = this.ox, oy = this.oy, n = this.bayCount;
    const rng = makeRng(hashSeed('floor', L.diff, L.n, L.cols, L.rows));
    let s = `<svg class="scenery" viewBox="0 0 ${PW} ${PH}" width="${PW}" height="${PH}">`;
    // walkway
    s += R(0, 0, PW, WALK_H, 'fill="var(--walk)"');
    for (let x = 60; x < PW; x += 60) s += Ln(x, 0, x, WALK_H, 'stroke="var(--walkLine)" stroke-width="2" opacity=".6"');
    s += Ln(0, WALK_H / 2 + 3, PW, WALK_H / 2 + 3, 'stroke="var(--walkLine)" stroke-width="2" opacity=".6"');
    const f = this.spot(0); // a mat where the first in line stands
    s += `<ellipse cx="${f.x}" cy="${f.y + 22}" rx="27" ry="12" fill="var(--ui)" stroke="var(--uiDark)" stroke-width="3"/>`;
    // asphalt from the kerb down
    s += R(0, WALK_H, PW, PH - WALK_H, 'fill="var(--road)"');
    s += R(0, WALK_H - 5, PW, 9, 'fill="var(--walkLine)"');
    // a strip of green with bushes beside the bays, where there is room
    const x0 = this.bayX(0) - BAY.pitch / 2, x1 = this.bayX(n - 1) + BAY.pitch / 2;
    const green = (gx, gw) => {
      if (gw < 26) return;
      s += R(gx, BAY.top + 2, gw, BAY.h - 6, 'rx="14" fill="var(--ground)" stroke="var(--walkLine)" stroke-width="4"');
      for (let y = BAY.top + 30; y < BAY.top + BAY.h - 24; y += 44) {
        const bx = gx + gw / 2 + (rng.next() - 0.5) * Math.max(0, gw - 44), r = Math.min(17, gw / 2 - 7) * (0.8 + rng.next() * 0.3);
        s += `<circle cx="${bx.toFixed(1)}" cy="${y}" r="${r.toFixed(1)}" fill="#0002"/><circle cx="${(bx - r * 0.25).toFixed(1)}" cy="${(y - r * 0.25).toFixed(1)}" r="${(r * 0.45).toFixed(1)}" fill="#fff3"/>`;
      }
    };
    green(8, x0 - 20);
    green(x1 + 12, PW - x1 - 20);
    // the bays: a slightly lighter floor, white lines between them, a wheel stop and a number
    const paint = 'stroke="var(--slotLine)" stroke-width="5" stroke-linecap="round"';
    for (let k = 0; k < n; k++) {
      const x = this.bayX(k);
      s += R(x - BAY.pitch / 2 + 2, BAY.top + 2, BAY.pitch - 4, BAY.h - 2, 'fill="var(--slot)" opacity=".6"');
      s += R(x - 26, BAY.top + 1, 52, 9, 'rx="4.5" fill="var(--ui)" stroke="var(--outline)" stroke-width="2.5"');
      s += `<text x="${x}" y="${BAY.top + 150}" text-anchor="middle" font-size="62" font-weight="900" fill="var(--slotLine)" opacity=".5">${k + 1}</text>`;
    }
    for (let k = 0; k <= n; k++) s += Ln(x0 + k * BAY.pitch, BAY.top + 6, x0 + k * BAY.pitch, BAY.top + BAY.h - 6, paint);
    s += Ln(x0, ROAD_Y - 3, x1, ROAD_Y - 3, 'stroke="var(--slotLine)" stroke-width="3" stroke-dasharray="10 12" opacity=".7"');
    // the road: one dashed line all the way round the lot, and on to the right where the full vehicles leave
    const A = LANE, r = 34;
    const loop = `M${A.left + r} ${A.top}H${A.right - r}Q${A.right} ${A.top} ${A.right} ${A.top + r}V${A.bottom - r}Q${A.right} ${A.bottom} ${A.right - r} ${A.bottom}`
      + `H${A.left + r}Q${A.left} ${A.bottom} ${A.left} ${A.bottom - r}V${A.top + r}Q${A.left} ${A.top} ${A.left + r} ${A.top}Z`;
    const dash = 'fill="none" stroke="var(--roadLine)" stroke-width="5" stroke-dasharray="22 20" stroke-linecap="round" opacity=".75"';
    s += `<path d="${loop}" ${dash}/><path d="M${A.right - r + 8} ${A.top}H${PW}" ${dash}/>`;
    // the lot
    const pad = 9;
    s += R(ox - pad, oy - pad, L.cols * c + 2 * pad, L.rows * c + 2 * pad, 'rx="18" fill="var(--lot)" stroke="var(--lotLine)" stroke-width="4"');
    for (let x = 1; x < L.cols; x++) s += Ln(ox + x * c, oy + 6, ox + x * c, oy + L.rows * c - 6, 'stroke="var(--lotLine)" stroke-width="2" opacity=".55"');
    for (let y = 1; y < L.rows; y++) s += Ln(ox + 6, oy + y * c, ox + L.cols * c - 6, oy + y * c, 'stroke="var(--lotLine)" stroke-width="2" opacity=".55"');
    const things = theme().floor || FLOOR[theme().id] || FLOOR.city; // a theme may bring its own
    for (let y = 0; y < L.rows; y++) {
      for (let x = 0; x < L.cols; x++) {
        if (!rng.chance(0.2)) continue;
        const turn = rng.int(4) * 90, size = (c / 100) * (0.85 + rng.next() * 0.3);
        s += `<g transform="translate(${(ox + (x + 0.5) * c).toFixed(1)} ${(oy + (y + 0.5) * c).toFixed(1)}) rotate(${turn}) scale(${size.toFixed(2)})">${rng.pick(things)}</g>`;
      }
    }
    return s + '</svg>';
  }

  cancelAll() {
    for (const a of [...this.anims]) a.cancel();
    this.anims.clear();
    this.traffic.clear();
  }

  // Redraw every moving thing from the state, without animation (start, undo, rotate the tablet).
  sync(state) {
    this.cancelAll();
    this.elLot.innerHTML = '';
    this.veh = {};
    this.ropes = [];
    this.root.classList.remove('picking');
    this.clearHint();
    const L = this.level;
    const barriers = L.barriers || [];
    this.gates = barriers.map((b, k) => this.makeBarrier(b, k, barrierOpen(state, k)));
    for (const v of L.vehicles) {
      if (!state.lot[v.id]) continue;
      const nap = sleepLeft(state, v.id), key = barriers.findIndex((b) => b.key === v.id);
      const tag = nap ? { cls: 'zz', html: snoozeSvg(nap) } : key !== -1 ? { cls: 'keyb', html: keySvg(KEY_COLORS[key % KEY_COLORS.length]) } : null;
      this.makeVehicle(v, state.revealed[v.id], true, tag);
    }
    for (const v of L.vehicles) {
      const o = state.link[v.id];
      if (o > v.id && state.lot[v.id] && state.lot[o]) this.makeRope(v, L.vehicles[o]);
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

  // tag: { cls, html } = a badge in the middle of the vehicle (asleep, or carrying a key)
  makeVehicle(v, revealed, onLot, tag = null) {
    const el = document.createElement('div');
    el.className = 'veh' + (tag && tag.cls === 'zz' ? ' asleep' : '');
    el.dataset.id = v.id;
    el.dataset.lot = onLot ? '1' : '0';
    el.style.width = this.cell + 'px';
    el.style.height = this.cell * v.len + 'px';
    const c = this.lotCenter(v);
    const [dx, dy] = DIRS[v.dir];
    const a = this.ang(dx, dy);
    // the question mark stays upright whichever way the vehicle points
    const qm = revealed ? '' : `<div class="qm" style="rotate:${-a}deg"><svg viewBox="0 0 40 40"><path d="M13 14a7.5 7.5 0 1 1 11 6.5c-3 1.7-4 3.2-4 6" fill="none" stroke="var(--outline)" stroke-width="5.5" stroke-linecap="round"/><circle cx="20" cy="33.5" r="3.2" fill="var(--outline)"/></svg></div>`;
    const badge = tag ? `<div class="tag ${tag.cls}" style="rotate:${-a}deg">${tag.html}</div>` : '';
    el.innerHTML = '<div class="ring"></div>' + vehicleSvg(revealed ? v.type : 'm', v.len) + qm + badge;
    this.place(el, c.x, c.y, a, 1);
    this.elLot.append(el);
    this.veh[v.id] = el;
    return el;
  }

  // The rope between two vehicles that stand against each other: from the middle of a cell of the one to the
  // middle of the neighbouring cell of the other.
  makeRope(a, b) {
    const pairs = [];
    for (const [x, y] of cellsOf(a)) for (const [u, w] of cellsOf(b)) if (Math.abs(x - u) + Math.abs(y - w) === 1) pairs.push([x, y, u, w]);
    if (!pairs.length) return;
    const [x, y, u, w] = pairs[(pairs.length - 1) >> 1];
    const c = this.cell;
    const el = document.createElement('div');
    el.className = 'rope';
    el.innerHTML = ROPE;
    el.style.width = c * 1.4 + 'px';
    el.style.height = c * 0.4 + 'px';
    this.place(el, this.ox + ((x + u) / 2 + 0.5) * c, this.oy + ((y + w) / 2 + 0.5) * c, x === u ? 90 : 0, 1);
    this.elLot.append(el);
    this.ropes.push({ a: a.id, b: b.id, el });
  }
  dropRope(id) {
    this.ropes = this.ropes.filter((r) => {
      if (r.a !== id && r.b !== id) return true;
      r.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).finished.then(() => r.el.remove(), () => r.el.remove());
      return false;
    });
  }

  // A barrier lies just outside the lot, across the lanes it closes. Open = the boom is up (seen from above:
  // drawn in to its post) and the lock is gone.
  makeBarrier(b, k, open) {
    const L = this.level, c = this.cell;
    const across = b.side === 'U' || b.side === 'D';
    const mid = (b.at + b.len / 2) * c, off = 10;
    const x = across ? this.ox + mid : b.side === 'L' ? this.ox - off : this.ox + L.cols * c + off;
    const y = across ? (b.side === 'U' ? this.oy - off : this.oy + L.rows * c + off) : this.oy + mid;
    const w = b.len * c, h = Math.max(24, Math.min(30, c * 0.32));
    const el = document.createElement('div');
    el.className = 'gatebar' + (open ? ' open' : '');
    el.style.width = w + 'px';
    el.style.height = h + 'px';
    el.innerHTML = barrierSvg(Math.round((30 * w) / h), KEY_COLORS[k % KEY_COLORS.length], k, !across);
    this.place(el, x, y, across ? 0 : 90, 1);
    this.elLot.append(el);
    return el;
  }
  openBarrier(k) { this.gates[k]?.classList.add('open'); }
  rattle(k, delay = 0) {
    this.gates[k]?.animate([{ translate: '0 0' }, { translate: '4px 3px' }, { translate: '-4px -3px' }, { translate: '0 0' }], { duration: 240, delay });
  }

  // The number on a sleeping vehicle counts down; at 0 it wakes up.
  setSleep(v, n) {
    const el = this.veh[v.id];
    const tag = el && el.querySelector('.tag.zz');
    if (!tag) return;
    if (n > 0) {
      tag.innerHTML = snoozeSvg(n);
      tag.animate([{ scale: '1' }, { scale: '1.3' }, { scale: '1' }], { duration: 280, easing: 'ease-out' });
      return;
    }
    el.classList.remove('asleep');
    tag.animate([{ scale: '1', opacity: 1 }, { scale: '1.9', opacity: 0 }], { duration: 340, easing: 'ease-out' }).finished.then(() => tag.remove(), () => tag.remove());
    this.pulse(el, 1.14, 380);
  }
  // A tap on a vehicle that is asleep (or that waits for its roped partner): it only stirs.
  stir(v) {
    const el = this.veh[v.id];
    if (!el || el.dataset.busy || el.dataset.lot !== '1') return;
    const base = el.style.transform;
    const anim = el.animate([{ transform: base }, { transform: base + ' rotate(-4deg)' }, { transform: base + ' rotate(4deg)' }, { transform: base }], { duration: 400, easing: 'ease-in-out' });
    this.anims.add(anim);
    anim.finished.catch(() => {}).finally(() => this.anims.delete(anim));
    el.querySelector('.tag')?.animate([{ scale: '1' }, { scale: '1.35' }, { scale: '1' }], { duration: 400, easing: 'ease-out' });
  }
  pulse(el, size, duration) {
    if (el.dataset.lot !== '1') return; // already driving: it would fight the drive
    const base = el.style.transform;
    const anim = el.animate([{ transform: base }, { transform: base + ` scale(${size})` }, { transform: base }], { duration, easing: 'ease-out' });
    this.anims.add(anim);
    anim.finished.catch(() => {}).finally(() => this.anims.delete(anim));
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

  // A drive along straight stretches with rounded-off corners -> nodes { x, y, hx, hy, d } (d = distance so far).
  // A turn counts as TURN longer than it is, so that a vehicle takes a moment for it. endCut: how far past the
  // last corner the vehicle is straight again (a long vehicle needs more, or its tail swings wide).
  route(pts, endCut = 34) {
    const segs = [];
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > 0.5) segs.push({ a, b, len, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len });
    }
    const nodes = [], turns = []; // turns: [from, to] in d
    let d = 0;
    segs.forEach((g, i) => {
      const last = i === segs.length - 1;
      const cutA = i === 0 ? 0 : last ? Math.min(endCut, g.len - 10) : Math.min(34, g.len / 2);
      const cutB = last ? 0 : Math.min(34, g.len / 2);
      if (turns.length && turns[turns.length - 1].length === 1) turns[turns.length - 1].push(d + cutA);
      for (const along of [cutA, g.len - cutB]) {
        nodes.push({ x: g.a.x + g.ux * along, y: g.a.y + g.uy * along, hx: g.ux, hy: g.uy, d: d + along });
      }
      const next = segs[i + 1];
      if (next && g.ux * next.ux + g.uy * next.uy < 0.9) { turns.push([d + g.len - cutB]); d += TURN; }
      d += g.len;
    });
    return { nodes, total: d, turns };
  }

  // Gives every node its screen angle, always turning the short way round.
  angles(nodes) {
    let prev = null;
    for (const n of nodes) {
      let a = this.ang(n.hx, n.hy);
      if (prev !== null) a = prev + ((((a - prev) % 360) + 540) % 360) - 180;
      n.a = prev = a;
    }
    return nodes;
  }

  // Which free bay should a vehicle take? The road is one-way (see exit()), so a vehicle that leaves the lot
  // at the top takes the nearest free bay further along the road if there is one.
  pickBay(v, free, lifted) {
    const x = this.lotCenter(v).x;
    if (lifted) return free.reduce((best, k) => (Math.abs(this.bayX(k) - x) < Math.abs(this.bayX(best) - x) ? k : best), free[0]);
    if (v.dir === 'U') {
      const ahead = free.filter((k) => this.bayX(k) >= x - REACH);
      if (ahead.length) return ahead[0];
    }
    return free[0];
  }

  // ---------- animations ----------
  // The road is a one-way loop: up the left side, along the bays from left to right, down the right side and
  // back along the bottom. Vehicles drive out of the lot onto it and follow it round to their bay.
  exit(v, slot, lifted) {
    const el = this.veh[v.id];
    el.dataset.lot = '0';
    el.classList.remove('hint', 'asleep');
    el.querySelector('.tag')?.remove();
    this.dropRope(v.id);
    for (const a of el.getAnimations()) a.cancel(); // a bump or reveal pulse still playing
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
    const L = LANE;
    const round = [{ x: L.right, y: L.bottom }, { x: L.left, y: L.bottom }, { x: L.left, y: L.top }];
    const pts = [start];
    if (v.dir === 'U') {
      pts.push({ x: start.x, y: L.top });
      if (end.x < start.x - REACH) pts.push({ x: L.right, y: L.top }, ...round); // bay is behind: once round the lot
    } else if (v.dir === 'L') pts.push({ x: L.left, y: start.y }, round[2]);
    else if (v.dir === 'D') pts.push({ x: start.x, y: L.bottom }, round[1], round[2]);
    else pts.push({ x: L.right, y: start.y }, ...round);
    pts.push({ x: end.x, y: L.top }, end);
    const half = (v.len * BAY.cell) / 2;
    const { nodes, total, turns } = this.route(pts, Math.max(34, half - 36));
    // The manoeuvres: out of the lot and onto the road; every turn, until the tail is round it; into the bay.
    const past = half + BAY.cell / 2 + 12;
    const pieces = turns.length ? [[0, turns[0][1]]] : [[0, total]];
    turns.forEach(([from, to], i) => { if (i) pieces.push([from, i === turns.length - 1 ? total : to + past]); });
    // Lot size inside the lot, road size once it is on the road (the end of the first turn).
    const lotD = Math.max(0, v.dir === 'U' ? start.y - this.oy : v.dir === 'D' ? this.oy + this.level.rows * this.cell - start.y
      : v.dir === 'L' ? start.x - this.ox : this.ox + this.level.cols * this.cell - start.x);
    const onRoad = nodes[2].d;
    if (lotD > 1 && lotD < nodes[1].d - 1) nodes.splice(1, 0, { x: start.x + dx * lotD, y: start.y + dy * lotD, hx: dx, hy: dy, d: lotD });
    for (const n of nodes) n.s = n.d <= lotD ? 1 : n.d >= onRoad ? ds : 1 + ((ds - 1) * (n.d - lotD)) / (onRoad - lotD);
    this.angles(nodes);
    return this.traffic.add({
      el, nodes, body: { w: this.cell, len: this.cell * v.len }, speed: SPEED, kind: 'in', slot, lotD, pieces,
    }).then(parked);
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
    // Straight back until its tail is across the road, then the tail swings to the left, so that it stands
    // on the road with its nose to the right, and off it goes.
    const half = (v.len * BAY.cell) / 2;
    const y1 = LANE.top + BAY.cell / 2 - half, x2 = c.x - 24;
    const d1 = y1 - c.y, d2 = d1 + Math.hypot(24, LANE.top - y1) + 2 * TURN;
    const nodes = [
      { x: c.x, y: c.y, hx: 0, hy: -1, s: ds, d: 0 },
      { x: c.x, y: y1, hx: 0, hy: -1, s: ds, d: d1 },
      { x: x2, y: LANE.top, hx: 1, hy: 0, s: ds, d: d2 },
      { x: out, y: LANE.top, hx: 1, hy: 0, s: ds, d: d2 + (out - x2) },
    ];
    this.angles(nodes);
    return this.traffic.add({
      el, nodes, body: { w: this.cell, len: this.cell * v.len }, speed: SPEED * 0.9, kind: 'out', slot, pieces: [[0, d2]],
    }).then((ok) => { el.remove(); return ok; });
  }

  // gate: the closed barrier it runs into (-1 = none)
  bump(v, free, blockerId, gate = -1) {
    if (gate !== -1) this.rattle(gate, (150 + free * 45) * 0.8);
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
    if (b && !b.dataset.busy && b.dataset.lot === '1') {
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
    this.pulse(el, 1.18, 380);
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
  // mate: the vehicle it is roped to, which leaves with it
  hint(v, withFinger, mate = null) {
    this.clearHint();
    const el = this.veh[v.id];
    if (!el) return;
    el.classList.add('hint');
    if (mate && this.veh[mate.id]) this.veh[mate.id].classList.add('hint');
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
