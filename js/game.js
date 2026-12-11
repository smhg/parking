// One level being played: applies the rules (core/model.js), tells the view what to animate,
// and reports the result. The rules state always matches what is on screen: a figure boards in the rules at the
// moment its hop starts, and a bay becomes free at the moment its full vehicle starts to leave.
import * as M from './core/model.js';
import { solve } from './core/solver.js';
import { audio } from './audio.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BOARD_STEP = 85;

export class Game {
  // hooks: take(kind) -> bool (uses up one booster, or says no), has(kind) -> bool (one in stock or enough coins),
  //        onWin(result), onStuck(), onToast(key), buzz(pattern), onMove()
  constructor(view, hooks) {
    this.view = view;
    this.hooks = hooks;
    this.gen = 0;
    this.s = null;
  }

  start(level, opts = {}) {
    this.level = level;
    this.opts = opts; // { autoHintMs, fingerHints }
    this.s = M.newState(level);
    this.history = [];
    this.used = { hint: 0, undo: 0, whistle: 0, slot: 0, lift: 0 };
    this.moves = 0;
    this.over = false;
    this.liftArmed = false;
    this.hinted = null;
    this.announced = false;
    this.flights = {};
    this.reset();
    this.view.setLevel(level, this.s);
    this.touch();
  }

  // Stops everything that is in the air; the next thing drawn is the current state.
  reset() {
    this.gen++;
    this.pumping = false;
    this.flights = {};
    clearTimeout(this.stuckTimer);
    this.stuckShown = false;
    for (const id of this.s.order) this.s.arrived[id] = true;
  }

  resync() {
    if (!this.s) return;
    this.reset();
    this.view.build(this.s);
    this.setLift(false);
    this.resume();
    if (this.hinted && this.s.lot[this.hinted.id]) this.drawHint();
    this.touch();
    // the redraw cancelled a win that was about to be announced: announce it again
    if (this.over && !this.announced && M.isWon(this.s)) { this.over = false; this.checkEnd(); }
  }

  // After a redraw: full vehicles that were about to leave do so, and boarding continues.
  resume() {
    for (const id of this.s.order.slice()) if (M.isFull(this.s, id)) this.leave(id, this.gen);
    this.pump();
  }

  // ---------- idle help ----------
  touch() {
    clearTimeout(this.idleTimer);
    if (this.over || !this.opts.autoHintMs) return;
    this.idleTimer = setTimeout(() => { if (!this.over && !this.stuckShown) this.showHint(true); }, this.opts.autoHintMs);
  }

  stop() {
    this.over = true;
    this.gen++;
    clearTimeout(this.idleTimer);
    clearTimeout(this.stuckTimer);
    this.view.cancelAll();
    audio.sirensOff?.();
  }

  // ---------- moves ----------
  async tap(id) {
    if (this.over) return;
    const V = this.level.vehicles;
    const v = V[id];
    const armed = this.liftArmed;
    const before = M.clone(this.s);
    let lifted = false;
    const bay = (lift) => (vid, free) => this.view.pickBay(V[vid], free, lift);
    let r = M.tapVehicle(this.s, id, false, bay(false));
    // The lift takes this one vehicle, whatever holds it: something in its way, a barrier, sleep, or a roped
    // partner (that cannot leave, or that there is no second bay for).
    if (!r.ok && r.reason !== 'gone' && armed) {
      if (M.freeSlot(this.s) === -1) r = { ok: false, reason: 'full' };
      else if (!this.hooks.take('lift')) { this.setLift(false); return; }
      else { r = M.tapVehicle(this.s, id, true, bay(true)); lifted = r.ok; if (lifted) this.used.lift++; }
    }
    if (armed) this.setLift(false);
    this.touch();
    if (!r.ok) {
      const held = V[r.id ?? id]; // of a roped pair it may be the other one that cannot leave
      if (r.reason === 'blocked') {
        audio.sfx('bump', { type: this.s.revealed[held.id] ? held.type : undefined, len: held.len });
        this.hooks.buzz([12, 40, 12]);
        this.view.bump(held, r.free, r.blocker, r.gate);
      }
      if (r.reason === 'asleep') { audio.sfx('snore'); this.hooks.buzz(25); this.view.stir(held); }
      if (held !== v && (r.reason === 'blocked' || r.reason === 'asleep')) this.view.stir(v);
      if (r.reason === 'full') {
        audio.sfx('full');
        this.hooks.buzz(30);
        this.view.nope();
        this.hooks.onToast(M.freeSlot(this.s) === -1 ? 'toastFull' : 'toastTwo');
      }
      return;
    }
    this.history.push(before);
    if (this.history.length > 60) this.history.shift();
    this.moves++;
    this.view.clearHint();
    this.hinted = null;
    this.hooks.onMove();
    this.hooks.buzz(10);
    const gen = this.gen;
    // What the leaving vehicles set free: a barrier, sleepers one count closer to waking, mystery vehicles.
    this.level.barriers.forEach((b, k) => {
      if (before.lot[b.key] && !this.s.lot[b.key]) { this.view.openBarrier(k); audio.sfx('gate'); }
    });
    let woke = false;
    for (const o of V) {
      if (!o.sleep || !this.s.lot[o.id]) continue;
      const n = M.sleepLeft(this.s, o.id);
      if (n === M.sleepLeft(before, o.id)) continue;
      this.view.setSleep(o, n);
      if (n === 0) woke = true;
    }
    if (woke) sleep(180).then(() => { if (gen === this.gen) audio.sfx('wake'); });
    const reveals = M.revealable(this.s);
    for (const rid of reveals) this.s.revealed[rid] = true;
    if (reveals.length) {
      sleep(260).then(() => {
        if (gen !== this.gen) return;
        audio.sfx('reveal');
        for (const rid of reveals) this.view.reveal(V[rid]);
      });
    }
    await Promise.all(r.out.map((o) => this.drive(o.id, o.slot, lifted, !before.revealed[o.id])));
  }

  // One vehicle on its way from the lot to its bay.
  async drive(id, slot, lifted, hidden) {
    const v = this.level.vehicles[id];
    const gen = this.gen;
    if (hidden) this.view.reveal(v); // a mystery vehicle taken out with the lift
    const voice = { type: v.type, len: v.len };
    audio.sfx(lifted ? 'lift' : 'go', voice);
    const quiet = lifted ? null : audio.siren?.(v.type); // police, fire engine and ambulance drive with their siren on
    const ok = await this.view.exit(v, slot, lifted);
    quiet?.();
    if (!ok || gen !== this.gen) return;
    M.arrive(this.s, id);
    audio.sfx('park', voice);
    this.pump();
  }

  // Figures board one after another for as long as the first one in the queue has a vehicle waiting.
  async pump() {
    if (this.pumping || this.over) return;
    this.pumping = true;
    const gen = this.gen;
    for (;;) {
      const b = M.board(this.s);
      if (!b) break;
      const v = this.level.vehicles[b.id];
      const slot = this.s.dock.indexOf(b.id);
      audio.sfx('board', { type: b.type, step: b.seat, last: b.full });
      const flight = this.view.boardPerson(this.s, v, slot, b.seat);
      (this.flights[b.id] = this.flights[b.id] || []).push(flight);
      if (b.full) this.leave(b.id, gen);
      await sleep(BOARD_STEP);
      if (gen !== this.gen) return;
    }
    this.pumping = false;
    this.checkEnd();
  }

  async leave(id, gen) {
    await Promise.all(this.flights[id] || []);
    if (gen !== this.gen) return;
    await sleep(140);
    if (gen !== this.gen) return;
    delete this.flights[id];
    const slot = M.depart(this.s, id);
    audio.sfx('depart', { type: this.level.vehicles[id].type, len: this.level.vehicles[id].len });
    const quiet = audio.siren?.(this.level.vehicles[id].type);
    this.view.depart(this.level.vehicles[id], slot).then(() => quiet?.());
    this.pump();
    this.checkEnd();
  }

  checkEnd() {
    if (this.over) return;
    if (M.isWon(this.s)) {
      this.over = true;
      clearTimeout(this.idleTimer);
      const gen = this.gen;
      sleep(750).then(() => {
        if (gen !== this.gen) return;
        this.announced = true;
        this.hooks.onWin(this.result());
      });
      return;
    }
    clearTimeout(this.stuckTimer);
    if (M.isStuck(this.s) && !this.stuckShown) {
      const gen = this.gen;
      this.stuckTimer = setTimeout(() => {
        if (gen !== this.gen || this.over || !M.isStuck(this.s)) return;
        this.stuckShown = true;
        audio.sfx('stuck');
        this.hooks.onStuck();
      }, 650);
    }
  }

  result() {
    const u = this.used;
    const stars = u.whistle || u.slot || u.lift ? 1 : u.hint || u.undo ? 2 : 3;
    return { stars, moves: this.moves, used: { ...u } };
  }

  // ---------- boosters ----------
  canUse(kind) {
    if (this.over) return false;
    const s = this.s;
    if (kind === 'undo') return this.history.length > 0;
    if (kind === 'slot') return s.extra < M.MAX_EXTRA_SLOTS;
    if (kind === 'whistle') {
      const c = M.clone(s); // only when it would really change the order of the queue
      return M.sortQueue(c) && c.queue.some((t, i) => t !== s.queue[i]);
    }
    if (kind === 'lift') { // a free bay, and a vehicle that cannot simply drive out
      const room = M.freeCount(s);
      return room > 0 && M.lotIds(s).some((id) => { const u = M.unitOf(s, id); return !u.ok || u.ids.length > room; });
    }
    return true;
  }

  use(kind) {
    if (this.over) return false;
    this.touch();
    if (kind === 'lift' && this.liftArmed) { this.setLift(false); return false; }
    if (!this.canUse(kind)) {
      audio.sfx('full');
      if (kind === 'lift' && M.freeSlot(this.s) === -1) { this.view.nope(); this.hooks.onToast('toastFull'); }
      return false;
    }
    if (kind === 'lift') {
      if (!this.hooks.has('lift')) { audio.sfx('full'); this.hooks.onToast('toastCoins'); return false; }
      this.setLift(true);
      this.hooks.onToast('toastLift');
      return true;
    }
    if (kind === 'hint') return this.showHint(false);
    if (!this.hooks.take(kind)) return false;
    this.used[kind]++;
    this.stuckShown = false;
    if (kind === 'undo') {
      const extra = this.s.extra;
      this.s = this.history.pop();
      while (this.s.extra < extra) M.addSlot(this.s); // an extra bay that was opened since then stays open
      this.reset();
      this.view.sync(this.s);
      this.hinted = null;
      this.liftArmed = false;
      audio.sfx('undo');
      this.resume();
    } else if (kind === 'slot') {
      M.addSlot(this.s);
      this.view.unlockBay(this.s.dock.length - 1);
      audio.sfx('slot');
      this.checkEnd();
    } else if (kind === 'whistle') {
      M.sortQueue(this.s);
      this.history = []; // undo does not reach back past a whistle (it would un-blow it)
      this.view.syncQueue(this.s, true);
      audio.sfx('whistle');
      this.pump();
    }
    this.hooks.onMove();
    return true;
  }

  setLift(on) {
    this.liftArmed = on;
    this.view.setPicking(on);
    this.hooks.onMove();
  }

  // free = the idle/tutorial helper; otherwise it is the hint booster and costs one.
  showHint(free) {
    const r = solve(this.s);
    if (r.solvable && r.path.length) {
      if (!free) {
        if (!this.hooks.take('hint')) return false;
        this.used.hint++;
        audio.sfx('hint');
      }
      this.hinted = { id: r.path[0], finger: free ? !!this.opts.fingerHints : true };
      this.drawHint();
      return true;
    }
    if (!free) {
      audio.sfx('full');
      this.hooks.onToast(M.freeSlot(this.s) === -1 ? 'toastWait' : 'toastDeadEnd');
    }
    return false;
  }

  drawHint() {
    const mate = this.s.link[this.hinted.id];
    this.view.hint(this.level.vehicles[this.hinted.id], this.hinted.finger, mate === -1 ? null : this.level.vehicles[mate]);
  }

  // Test helper: play the solver's moves.
  async autoplay(delay = 500) {
    while (!this.over) {
      const r = solve(this.s);
      if (!r.solvable || !r.path.length) { await sleep(300); if (M.isStuck(this.s)) return false; continue; }
      if (M.unitSize(this.s, r.path[0]) <= M.freeCount(this.s)) await this.tap(r.path[0]);
      await sleep(delay);
    }
    return true;
  }
}
