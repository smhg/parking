// Instappen! sound module.
// Everything is synthesized with the Web Audio API: no audio files, no libraries.
//
//   audio.unlock()          call from a user gesture; creates/resumes the AudioContext
//   audio.setSfx(on)        effects on/off
//   audio.setMusic(on)      music on/off (the last requested tune resumes when turned on)
//   audio.setTheme(themeId) 'city' | 'animals' | 'ninja': which voices the effects use (engines,
//                           horns, animal calls, plucked strings). Does not touch the music.
//   audio.sfx(name, opts)   one-shot effect, e.g. audio.sfx('board', { type: 2, step: 3 })
//                           opts (all optional): type 0..5 (kind of vehicle/figure),
//                           len 2|3 (vehicle length), step 0..5 (seat), last (seat that fills it)
//   audio.siren(type)       quiet looping siren while an emergency vehicle drives (city:
//                           police, fire, ambulance; nothing for the other kinds, the animals
//                           or the ninjas). Returns a function that stops it; always callable.
//   audio.sirensOff()       stops every running siren
//   audio.music(themeId)    'city' | 'animals' | 'ninja' | null: the background music, chiptunes in
//                           the manner of old tracker music, about 85 seconds each. The theme's
//                           own tune and a second one that all themes share take turns.
//
// Every method is safe before unlock() and when Web Audio is missing (it does nothing).
//
// Kinds, in type order.  city: police, fire, ambulance, roadwork truck, bin lorry, tow truck.
//                        animals: cat, bunny, chick, frog, fox, penguin.
//                        ninja: fire, water, leaf, lightning, snow, shadow.
//
// Signal path:  voices -> sfx bus  \
//               sirens -> siren bus -> sfx bus
//                                   master -> limiter -> out -> speakers
//               voices -> tune bus -> music bus /

const hasWindow = typeof window !== 'undefined';
const hasDocument = typeof document !== 'undefined';
const AC = hasWindow ? (window.AudioContext || window.webkitAudioContext || null) : null;
const OAC = hasWindow ? (window.OfflineAudioContext || window.webkitOfflineAudioContext || null) : null;

// ---------------------------------------------------------------- levels

const SFX_LEVEL = 1.0;
const MUSIC_LEVEL = 0.5; // music sits well below the effects
const MASTER_LEVEL = 1.0;
const OUT_LEVEL = 0.75; // after the limiter (the limiter adds about 4 dB of make-up gain)
const FADE_IN = 1.0; // seconds
const FADE_OUT = 0.25;
const TICK_MS = 100; // music scheduler interval
const AHEAD = 0.5; // seconds of music scheduled ahead of currentTime
const TAIL = 4; // seconds the echo of a tune gets to die away after its last note
const MAX_LIVE = 56; // live sound sources before new effects are dropped
const FLOOR = 0.0008; // "silence" for exponential decays

// ---------------------------------------------------------------- graph

function buildGraph(ctx) {
  const g = { ctx, live: 0, liveMax: 0, noiseBuf: null, waves: {} };
  g.sfx = ctx.createGain();
  g.sfx.gain.value = SFX_LEVEL;
  g.music = ctx.createGain();
  g.music.gain.value = MUSIC_LEVEL;
  g.master = ctx.createGain();
  g.master.gain.value = MASTER_LEVEL;
  g.out = ctx.createGain();
  g.out.gain.value = OUT_LEVEL;
  g.sfx.connect(g.master);
  g.music.connect(g.master);
  // All sirens share one bus: the more of them drive, the quieter each one gets.
  g.sirens = new Set();
  g.sirenBus = ctx.createGain();
  g.sirenBus.gain.value = 1;
  g.sirenBus.connect(g.sfx);
  let limiter = null;
  try {
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
  } catch (e) {
    limiter = null;
  }
  if (limiter) {
    g.master.connect(limiter);
    limiter.connect(g.out);
  } else {
    g.master.connect(g.out);
  }
  g.out.connect(ctx.destination);
  return g;
}

function noiseBuffer(g) {
  if (!g.noiseBuf) {
    const n = Math.floor(g.ctx.sampleRate);
    const buf = g.ctx.createBuffer(1, n, g.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    g.noiseBuf = buf;
  }
  return g.noiseBuf;
}

// ---------------------------------------------------------------- voices

// Starts a source and makes sure its whole chain is disconnected when it ends.
function voice(g, src, nodes, t0, t1) {
  g.live++;
  src.onended = () => {
    g.live--;
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch (e) {
        // already gone
      }
    }
  };
  src.start(t0);
  src.stop(Math.max(t1, t0 + 0.01));
}

// Gain envelope. Default is a pluck (fast attack, exponential decay over dur);
// with hold the level stays until a short release at the end.
function envelope(param, o) {
  const t = o.t;
  const end = t + o.dur;
  const a = Math.min(o.a === undefined ? 0.006 : o.a, o.dur * 0.5);
  // Silent by default too: a source can start a sample before the automation
  // does, and at the default gain of 1 that sample is a loud click.
  param.value = 0;
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(o.vol, t + a);
  if (o.hold) {
    const r = Math.min(o.r || 0.03, o.dur - a);
    param.setValueAtTime(o.vol, end - r);
    param.linearRampToValueAtTime(0, end);
  } else {
    param.exponentialRampToValueAtTime(FLOOR, end);
  }
}

function makeFilter(g, fx, t, dur) {
  const f = g.ctx.createBiquadFilter();
  f.type = fx.type || 'lowpass';
  f.Q.value = fx.q === undefined ? 0.7 : fx.q;
  f.frequency.setValueAtTime(fx.f, t);
  if (fx.f2) f.frequency.exponentialRampToValueAtTime(fx.f2, t + dur);
  return f;
}

// One oscillator note.
// o: { t, dur, f, vol, type, f2, bend, curve, a, hold, r, fx }
function tone(g, dest, o) {
  const ctx = g.ctx;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const nodes = [osc, amp];
  osc.type = o.type || 'sine';
  if (o.curve) {
    osc.frequency.value = o.curve[0];
    osc.frequency.setValueCurveAtTime(o.curve, o.t, o.dur);
  } else {
    osc.frequency.setValueAtTime(o.f, o.t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, o.t + (o.bend || o.dur));
  }
  envelope(amp.gain, o);
  if (o.fx) {
    const filter = makeFilter(g, o.fx, o.t, o.dur);
    nodes.push(filter);
    osc.connect(filter);
    filter.connect(amp);
  } else {
    osc.connect(amp);
  }
  amp.connect(dest);
  voice(g, osc, nodes, o.t, o.t + o.dur + 0.02);
  return osc;
}

// One burst of filtered white noise.
// o: { t, dur, vol, a, hold, r, fx }
function noise(g, dest, o) {
  const ctx = g.ctx;
  const src = ctx.createBufferSource();
  const amp = ctx.createGain();
  const nodes = [src, amp];
  src.buffer = noiseBuffer(g);
  src.loop = true;
  envelope(amp.gain, o);
  if (o.fx) {
    const filter = makeFilter(g, o.fx, o.t, o.dur);
    nodes.push(filter);
    src.connect(filter);
    filter.connect(amp);
  } else {
    src.connect(amp);
  }
  amp.connect(dest);
  g.live++;
  src.onended = () => {
    g.live--;
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch (e) {
        // already gone
      }
    }
  };
  src.start(o.t, Math.random() * 0.5);
  src.stop(o.t + o.dur + 0.02);
}

// Low-frequency wobble on any AudioParam. also: extra nodes to disconnect at the end.
function wobble(g, param, o) {
  const ctx = g.ctx;
  const osc = ctx.createOscillator();
  const depth = ctx.createGain();
  if (o.type) osc.type = o.type;
  osc.frequency.setValueAtTime(o.rate, o.t);
  if (o.rate2) osc.frequency.linearRampToValueAtTime(o.rate2, o.t + o.dur);
  depth.gain.value = o.depth;
  osc.connect(depth);
  depth.connect(param);
  voice(g, osc, [osc, depth].concat(o.also || []), o.t, o.t + o.dur + 0.04);
}

// ---------------------------------------------------------------- shaped voices
// The vehicle and animal sounds need more than a pluck: glides through several
// pitches, loudness contours with several humps, chugging, formants.

// Straight lines through [offset, value] points on any AudioParam.
function line(param, t, pts, scale) {
  param.setValueAtTime(pts[0][1] * scale, t + pts[0][0]);
  for (let i = 1; i < pts.length; i++) param.linearRampToValueAtTime(pts[i][1] * scale, t + pts[i][0]);
}

// A frequency: one number, or [offset, hz] points joined by glides.
function glide(param, t, f, scale) {
  if (typeof f === 'number') {
    param.value = f * scale;
    param.setValueAtTime(f * scale, t);
    return;
  }
  param.value = f[0][1] * scale;
  param.setValueAtTime(f[0][1] * scale, t + f[0][0]);
  for (let i = 1; i < f.length; i++) param.exponentialRampToValueAtTime(f[i][1] * scale, t + f[i][0]);
}

// Loudness contour for held notes: list of [start, length, level].
function held(list, a, r) {
  const pts = [[0, 0]];
  for (let i = 0; i < list.length; i++) {
    const s = list[i][0];
    const d = list[i][1];
    const lv = list[i][2] === undefined ? 1 : list[i][2];
    if (s > 0) pts.push([s, 0]);
    pts.push([s + Math.min(a, d * 0.4), lv], [s + d - Math.min(r, d * 0.5), lv], [s + d, 0]);
  }
  return pts;
}

// Loudness contour for something soft hitting something: instant, then a rounded tail.
const thud = (dur) => [[0, 0], [0.004, 1], [dur * 0.4, 0.4], [dur, 0]];

// Extra oscillator shapes, as overtone recipes (level of overtone n).
const WAVES = {
  // narrow pulse: nasal and reedy (frog, penguin)
  pulse: { cos: true, amp: (n) => Math.sin(n * Math.PI * 0.2) / n },
  // the pulse widths of the music: a quarter and a third of the cycle
  pulse25: { cos: true, amp: (n) => Math.sin(n * Math.PI * 0.25) / n },
  pulse33: { cos: true, amp: (n) => Math.sin(n * Math.PI * 0.333) / n },
  // a handful of soft overtones: round like a triangle, but with enough body above
  // 300 Hz to be heard on a tablet speaker (toy engine, toy horn)
  toy: { cos: false, amp: (n) => [0, 1, 0.7, 0.5, 0.3, 0.18, 0.1, 0.05][n] || 0 },
};

function customWave(g, name) {
  if (!g.waves[name]) {
    const n = 24;
    const real = new Float32Array(n + 1);
    const imag = new Float32Array(n + 1);
    for (let i = 1; i <= n; i++) (WAVES[name].cos ? real : imag)[i] = WAVES[name].amp(i);
    g.waves[name] = g.ctx.createPeriodicWave(real, imag);
  }
  return g.waves[name];
}

function track(g, src, nodes) {
  g.live++;
  src.onended = () => {
    g.live--;
    for (let i = 0; i < nodes.length; i++) {
      try {
        nodes[i].disconnect();
      } catch (e) {
        // already gone
      }
    }
  };
}

// One shaped voice:  source(s) -> chug -> filters -> loudness -> dest
//   t, dur   start time and length in seconds
//   src      'noise', an oscillator type, or a name from WAVES
//   f        frequency: a number or [offset, hz] points; k multiplies all of it
//   mix      extra oscillators [[ratio, level], ...] following the same glide
//   env      loudness as [offset, level] points (times vol); without it the
//            pluck/hold envelope of tone() is used (a, hold, r)
//   fx       one filter or a list: { type, f (number or points), q, track (follow k) }
//   am       chug/tremolo { rate (number or points), depth 0..1, type }; a 'sawtooth'
//            chug starts each beat loud and lets it die away
//   vib      pitch wobble { rate, depth in Hz }
function patch(g, dest, o) {
  const ctx = g.ctx;
  const t = o.t;
  const k = o.k || 1;
  const amp = ctx.createGain();
  const chain = [amp];
  if (o.env) {
    amp.gain.value = 0;
    line(amp.gain, t, o.env, o.vol);
  } else {
    envelope(amp.gain, o);
  }
  amp.connect(dest);
  let input = amp;
  const fxs = o.fx ? (Array.isArray(o.fx) ? o.fx : [o.fx]) : [];
  for (let i = fxs.length - 1; i >= 0; i--) {
    const filter = ctx.createBiquadFilter();
    filter.type = fxs[i].type || 'lowpass';
    filter.Q.value = fxs[i].q === undefined ? 0.7 : fxs[i].q;
    glide(filter.frequency, t, fxs[i].f, fxs[i].track ? k : 1);
    filter.connect(input);
    chain.push(filter);
    input = filter;
  }
  const sources = [];
  if (o.am) {
    const chug = ctx.createGain();
    const depth = ctx.createGain();
    const lfo = ctx.createOscillator();
    const half = o.am.depth / 2;
    lfo.type = o.am.type || 'sine';
    chug.gain.value = 1 - half;
    depth.gain.value = lfo.type === 'sawtooth' ? -half : half;
    glide(lfo.frequency, t, o.am.rate, 1);
    lfo.connect(depth);
    depth.connect(chug.gain);
    chug.connect(input);
    chain.push(chug, depth);
    input = chug;
    sources.push(lfo);
  }
  if (o.src === 'noise') {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(g);
    src.loop = true;
    src.connect(input);
    sources.unshift(src);
  } else {
    const parts = [[1, 1]].concat(o.mix || []);
    const oscs = [];
    for (let i = 0; i < parts.length; i++) {
      const osc = ctx.createOscillator();
      if (Object.prototype.hasOwnProperty.call(WAVES, o.src)) osc.setPeriodicWave(customWave(g, o.src));
      else osc.type = o.src || 'sine';
      glide(osc.frequency, t, o.f, k * parts[i][0]);
      if (parts[i][1] === 1) {
        osc.connect(input);
      } else {
        const level = ctx.createGain();
        level.gain.value = parts[i][1];
        osc.connect(level);
        level.connect(input);
        chain.push(level);
      }
      oscs.push(osc);
    }
    if (o.vib) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = o.vib.rate;
      depth.gain.value = o.vib.depth;
      lfo.connect(depth);
      for (let i = 0; i < oscs.length; i++) depth.connect(oscs[i].frequency);
      chain.push(depth);
      sources.push(lfo);
    }
    for (let i = oscs.length - 1; i >= 0; i--) sources.unshift(oscs[i]);
  }
  // The first source takes the whole chain with it when it ends; they all end together.
  const stop = t + o.dur + 0.02;
  for (let i = 0; i < sources.length; i++) {
    track(g, sources[i], i === 0 ? [sources[i]].concat(chain) : [sources[i]]);
    if (o.src === 'noise' && i === 0) sources[i].start(t, Math.random() * 0.5);
    else sources[i].start(t);
    sources[i].stop(stop);
  }
}

// ---------------------------------------------------------------- notes

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function midiOf(token) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(token);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
const note = (token) => hz(midiOf(token));

function stepOf(opts, max) {
  const s = opts && Number.isFinite(Number(opts.step)) ? Math.floor(Number(opts.step)) : 0;
  return Math.max(0, Math.min(max, s));
}

// Major pentatonic from C5: C D E G A, then on into the next octave.
const PENTA = [0, 2, 4, 7, 9];
const pentaHz = (step) => hz(72 + PENTA[step % 5] + 12 * Math.floor(step / 5));

// ---------------------------------------------------------------- vehicle and animal voices

// Engines. f: idle pitch in Hz, up: how far the rev climbs, lp/q: muffler,
// hp: thins the fundamental so the overtones carry the sound (a tablet speaker plays
// next to nothing below 300 Hz), chug: firing rumble [idle, revved] in Hz,
// road: tyre noise level.
const ENGINES = {
  car: { src: 'sawtooth', f: 84, up: 1.7, hp: 190, lp: 800, q: 1.6, chug: [18, 30], depth: 0.5, lfo: 'sine', road: 0.12, vol: 0.21 },
  diesel: { src: 'sawtooth', f: 58, up: 1.6, hp: 140, lp: 650, q: 1.6, chug: [12, 19], depth: 0.8, lfo: 'sawtooth', road: 0.12, vol: 0.22 },
  // the animal cars share one soft "putt-putt" toy engine
  toy: { src: 'toy', f: 136, up: 1.35, hp: 240, lp: 1300, q: 0.8, chug: [10, 14], depth: 0.92, lfo: 'sawtooth', road: 0.05, vol: 0.23 },
  // the ninja karts: lighter and quicker than a car, and a little quieter
  kart: { src: 'sawtooth', f: 104, up: 1.8, hp: 220, lp: 1000, q: 1.2, chug: [24, 38], depth: 0.4, lfo: 'sine', road: 0.1, vol: 0.19 },
};

// Horns: two notes a third apart through a low-pass, so they are never shrill.
const CAR_HORN = { src: 'square', f: 400, ratio: 1.25, lp: 2200, gain: 0.85 };
const TOY_HORN = { src: 'toy', f: 520, ratio: 1.25, lp: 3000, gain: 1 };
const NOPE_HORN = { src: 'square', f: 392, ratio: 1.19, lp: 2000, gain: 0.95 };
const NOPE_TOY_HORN = { src: 'toy', f: 440, ratio: 1.19, lp: 2800, gain: 1 };
// the karts: a soft open fifth
const KART_HORN = { src: 'triangle', f: 587, ratio: 1.5, lp: 2600, gain: 1.4 };
const NOPE_KART_HORN = { src: 'triangle', f: 392, ratio: 1.19, lp: 2400, gain: 1.4 };

// City kinds, in type order.
const KINDS = [
  { engine: 'car', truck: false, horn: { src: 'square', f: 440, ratio: 1.25, lp: 2300, gain: 0.85 } }, // police
  { engine: 'diesel', truck: true, horn: { src: 'sawtooth', f: 185, ratio: 1.26, lp: 1700, gain: 1 } }, // fire: air horn
  { engine: 'car', truck: false, horn: { src: 'square', f: 494, ratio: 1.2, lp: 2300, gain: 0.85 } }, // ambulance
  { engine: 'diesel', truck: true, horn: { src: 'sawtooth', f: 247, ratio: 1.26, lp: 1900, gain: 1 } }, // roadwork truck
  { engine: 'diesel', truck: true, horn: { src: 'sawtooth', f: 208, ratio: 1.2, lp: 1800, gain: 1 } }, // bin lorry
  { engine: 'diesel', truck: true, horn: { src: 'square', f: 330, ratio: 1.25, lp: 2100, gain: 0.85 } }, // tow truck
];

// Who is making the sound: theme + opts -> engine, horn, size.
function who(opts, theme) {
  const raw = opts ? opts.type : undefined;
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw !== '' ? Number(raw) : NaN;
  const type = Number.isInteger(n) && n >= 0 && n <= 5 ? n : null;
  const animals = theme === 'animals';
  const ninja = theme === 'ninja';
  const big = !!opts && Number(opts.len) === 3;
  const kind = !animals && !ninja && type !== null ? KINDS[type] : null;
  return {
    type,
    animals,
    ninja,
    big,
    k: big ? 0.84 : 1, // long vehicles sound a minor third deeper
    engine: ENGINES[animals ? 'toy' : ninja ? 'kart' : kind ? kind.engine : 'car'],
    truck: kind ? kind.truck : false,
    horn: animals ? TOY_HORN : ninja ? KART_HORN : kind ? kind.horn : CAR_HORN,
  };
}

// Engine. Pulling out: catches, then revs up. away: accelerates, recedes and fades.
function engine(g, t, v, dur, away) {
  const e = v.engine;
  const f = e.f;
  const top = f * e.up;
  const o = away
    ? {
      f: [[0, f * 1.05], [dur * 0.55, top * 1.1], [dur, top * 0.92]],
      env: [[0, 0], [0.05, 0.85], [dur * 0.4, 1], [dur, 0]],
      lp: [[0, e.lp], [dur * 0.5, e.lp * 1.8], [dur, e.lp * 0.8]],
      rate: [[0, e.chug[1] * 0.75], [dur * 0.55, e.chug[1] * 1.05], [dur, e.chug[1] * 0.9]],
    }
    : {
      f: [[0, f * 0.8], [0.07, f * 1.04], [0.14, f * 0.98], [dur, top]],
      env: [[0, 0], [0.02, 1], [dur * 0.6, 0.9], [dur, 0]],
      lp: [[0, e.lp * 0.85], [dur, e.lp * 1.7]],
      rate: [[0, e.chug[0]], [dur, e.chug[1]]],
    };
  patch(g, g.sfx, {
    t, dur, k: v.k, src: e.src, f: o.f, env: o.env, vol: e.vol * (v.big ? 1.1 : 1),
    fx: [{ type: 'highpass', f: e.hp, q: 0.7, track: true }, { f: o.lp, q: e.q }],
    am: { rate: o.rate, depth: e.depth, type: e.lfo },
  });
  // tyres on the road
  patch(g, g.sfx, {
    t: t + 0.03, dur, src: 'noise', env: [[0, 0], [dur * 0.45, 1], [dur, 0]], vol: e.road,
    fx: { type: 'bandpass', f: [[0, 1300], [dur, 2400]], q: 0.8 },
  });
}

// pattern: [[start, length], ...]. Each honk scoops up into its pitch like a real horn.
function honk(g, t, h, k, pattern, vol) {
  const f = [];
  let end = 0;
  for (let i = 0; i < pattern.length; i++) {
    const s = pattern[i][0];
    if (s > 0) f.push([s - 0.002, h.f]);
    f.push([s, h.f * 0.96], [s + 0.03, h.f]);
    end = s + pattern[i][1];
  }
  patch(g, g.sfx, {
    t, dur: end, k, src: h.src, f, mix: [[h.ratio, 0.9]], env: held(pattern, 0.008, 0.035),
    vol: vol * h.gain, fx: { f: h.lp, q: 0.7 },
  });
}

// Air brake / hydraulics: a band of high noise with a sharp start.
function hiss(g, t, dur, vol) {
  patch(g, g.sfx, {
    t, dur, src: 'noise', a: 0.004, vol,
    fx: [{ type: 'highpass', f: 2800, q: 0.7 }, { type: 'lowpass', f: 5200, q: 0.5 }],
  });
}

// Door slam after the last passenger: low thump, a knock of body, a short clack.
function clunk(g, t, soft) {
  patch(g, g.sfx, { t, dur: 0.11, f: [[0, 175], [0.07, 60]], env: thud(0.11), vol: soft ? 0.14 : 0.16 });
  patch(g, g.sfx, { t, dur: 0.07, src: 'triangle', f: [[0, 420], [0.05, 170]], env: thud(0.07), vol: soft ? 0.11 : 0.13 });
  patch(g, g.sfx, { t, dur: 0.02, src: 'noise', a: 0.001, vol: soft ? 0.18 : 0.32, fx: { f: 1800, q: 0.7 } });
}

// What each city kind adds on top of its engine when it pulls out.
const SIGNS = [
  // police: "wee-oo" siren chirp
  (g, t) => {
    patch(g, g.sfx, {
      t: t + 0.1, dur: 0.34, src: 'triangle', f: [[0, 660], [0.14, 1020], [0.34, 640]],
      hold: true, a: 0.012, r: 0.06, vol: 0.1, fx: { f: 2600 },
    });
  },
  // fire engine: one deep air-horn honk
  (g, t, v) => {
    honk(g, t + 0.16, v.horn, v.k, [[0, 0.26]], 0.085);
  },
  // ambulance: quick high-low, stepping instead of gliding
  (g, t) => {
    patch(g, g.sfx, {
      t: t + 0.1, dur: 0.28, src: 'square', f: [[0, 784], [0.13, 784], [0.136, 523], [0.28, 523]],
      hold: true, a: 0.01, r: 0.05, vol: 0.052, fx: { f: 1900 },
    });
  },
  // roadwork truck: two reversing beeps
  (g, t) => {
    patch(g, g.sfx, {
      t: t + 0.16, dur: 0.23, src: 'triangle', f: 1040, env: held([[0, 0.07], [0.15, 0.07]], 0.006, 0.02),
      vol: 0.1, fx: { f: 3000 },
    });
  },
  // bin lorry: hydraulic whine and a hiss of air
  (g, t) => {
    patch(g, g.sfx, { t: t + 0.08, dur: 0.34, f: [[0, 300], [0.34, 600]], hold: true, a: 0.04, r: 0.09, vol: 0.055 });
    hiss(g, t + 0.2, 0.3, 0.26);
  },
  // tow truck: chain ratchet
  (g, t) => {
    const clicks = held([[0, 0.012, 1], [0.035, 0.012, 0.8], [0.07, 0.012, 0.9], [0.105, 0.012, 0.75], [0.14, 0.012, 0.85]], 0.0015, 0.008);
    patch(g, g.sfx, { t: t + 0.18, dur: 0.155, src: 'noise', env: clicks, vol: 0.32, fx: { type: 'bandpass', f: 2400, q: 2 } });
    patch(g, g.sfx, { t: t + 0.18, dur: 0.155, src: 'triangle', f: 1850, env: clicks, vol: 0.05 });
  },
];

// Ninja clans, in type order (fire, water, leaf, lightning, snow, shadow). No horns and
// no sirens: each clan answers with its own notes on a plucked string, a step higher
// per clan, in the scale of the ninja tune (A B C E F).
const KOTO = ['A4', 'B4', 'C5', 'E5', 'F5', 'A5', 'B5', 'C6', 'E6', 'F6'].map(note);

// One plucked string: a pick click, then a round note that dies away.
function pluck(g, t, f, vol, dur) {
  patch(g, g.sfx, {
    t, dur, src: 'triangle', f, mix: [[2, 0.3], [3, 0.1]],
    env: [[0, 0], [0.004, 1], [0.06, 0.4], [dur, 0]], vol, fx: { f: 3400 },
  });
  patch(g, g.sfx, { t, dur: 0.012, src: 'noise', a: 0.001, vol: vol * 0.9, fx: { type: 'bandpass', f: 2600, q: 1.2 } });
}

// A ninja dashes off: a quick breath of air.
function swish(g, t, dur, vol) {
  patch(g, g.sfx, {
    t, dur, src: 'noise', env: [[0, 0], [dur * 0.35, 1], [dur, 0]], vol,
    fx: { type: 'bandpass', f: [[0, 900], [dur * 0.5, 3000], [dur, 1700]], q: 1.3 },
  });
}

// Animal calls, in type order. One syllable each: pitch (f), loudness (env) and
// formant contours with offsets as a fraction of the syllable length.
const CALLS = [
  { // cat: "mew"
    src: 'sawtooth', len: 0.25, vol: 0.3,
    f: [[0, 500], [0.36, 700], [1, 550]],
    env: [[0, 0], [0.12, 1], [0.6, 0.85], [1, 0]],
    formant: [[0, 900], [0.36, 1600], [1, 1100]], q: 2.2, lp: 3200,
  },
  { // bunny: "boing", down and springing back up
    src: 'triangle', len: 0.11, vol: 0.15,
    f: [[0, 470], [0.28, 330], [1, 660]],
    env: [[0, 0], [0.05, 1], [0.6, 0.55], [1, 0]],
    lp: 2500,
  },
  { // chick: "cheep"
    src: 'sine', len: 0.045, vol: 0.055,
    f: [[0, 2500], [1, 4000]],
    env: [[0, 0], [0.12, 1], [0.6, 0.8], [1, 0]],
  },
  { // frog: one croak of a "ribbit"
    src: 'pulse', len: 0.1, vol: 0.15,
    f: [[0, 195], [1, 225]],
    env: [[0, 0], [0.08, 1], [0.8, 0.9], [1, 0]],
    am: { rate: 35, depth: 0.95, type: 'square' }, lp: 1400, lpq: 1.5,
  },
  { // fox: "yip"
    src: 'sawtooth', len: 0.1, vol: 0.2,
    f: [[0, 500], [0.75, 1100], [1, 950]],
    env: [[0, 0], [0.1, 1], [0.7, 0.9], [1, 0]],
    formant: [[0, 1500], [1, 1500]], q: 1.6, lp: 3200,
  },
  { // penguin: nasal "honk"
    src: 'pulse', len: 0.15, vol: 0.4,
    f: [[0, 300], [0.2, 328], [1, 305]],
    env: [[0, 0], [0.07, 1], [0.8, 1], [1, 0]],
    formant: [[0, 1200], [1, 1200]], q: 2.5, am: { rate: 48, depth: 0.3 },
  },
];

// Syllables per call: [start, pitch, length]. HELLO when pulling out, BYE (twice,
// higher, happier) when driving off full, OOPS for a bump.
const HELLO = [
  [[0, 1, 1]],
  [[0, 1, 1], [0.13, 1.12, 1]],
  [[0, 1, 1], [0.075, 1.06, 1], [0.15, 1, 1.1]],
  [[0, 1, 0.75], [0.11, 1.12, 1.3]],
  [[0, 1, 1]],
  [[0, 1, 1]],
];
const BYE = [
  [[0, 1.05, 0.7], [0.2, 1.25, 0.85]],
  [[0, 1.1, 1], [0.13, 1.4, 1.1]],
  [[0, 1, 1], [0.07, 1.08, 1], [0.16, 1.08, 1], [0.23, 1.16, 1.2]],
  [[0, 1, 0.7], [0.1, 1.15, 1], [0.24, 1.1, 0.7], [0.34, 1.3, 1.1]],
  [[0, 1, 0.9], [0.15, 1.22, 1.1]],
  [[0, 1, 0.65], [0.14, 1.19, 0.9]],
];
const OOPS = [[0, 0.94, 0.8]];

function sing(g, t, c, units, level) {
  const f = [];
  const env = [];
  const formant = [];
  let end = 0;
  for (let i = 0; i < units.length; i++) {
    const s = units[i][0];
    const p = units[i][1];
    const len = c.len * units[i][2];
    for (let j = 0; j < c.f.length; j++) f.push([s + c.f[j][0] * len, c.f[j][1] * p]);
    for (let j = 0; j < c.env.length; j++) env.push([s + c.env[j][0] * len, c.env[j][1]]);
    if (c.formant) for (let j = 0; j < c.formant.length; j++) formant.push([s + c.formant[j][0] * len, c.formant[j][1] * p]);
    end = s + len;
  }
  const fx = [];
  if (c.formant) fx.push({ type: 'bandpass', f: formant, q: c.q });
  if (c.lp) fx.push({ f: c.lp, q: c.lpq || 0.7 });
  patch(g, g.sfx, { t, dur: end, src: c.src, f, env, vol: c.vol * level, fx, am: c.am });
}

// ---------------------------------------------------------------- effects

// Seats fill as a rising run: semitones above the first seat.
const SEAT = [0, 2, 4, 7, 9, 12];

// Each effect: (g, t, opts, theme) -> schedules its voices on g.sfx starting at time t.
const SFX = {
  // UI button: a toy button, low knock of body plus a bright tick.
  tap(g, t) {
    patch(g, g.sfx, { t, dur: 0.07, f: [[0, 360], [0.04, 190]], env: [[0, 0], [0.002, 1], [0.02, 0.5], [0.07, 0]], vol: 0.15 });
    patch(g, g.sfx, {
      t, dur: 0.045, src: 'triangle', f: [[0, 760], [0.03, 600]],
      env: [[0, 0], [0.0015, 1], [0.012, 0.45], [0.045, 0]], vol: 0.12,
    });
    patch(g, g.sfx, { t, dur: 0.008, src: 'noise', a: 0.001, vol: 0.25, fx: { type: 'bandpass', f: 3600, q: 1.2 } });
  },

  // Vehicle starts and pulls out: engine catching and revving, tyres, and on top the
  // kind's own signature (siren chirp, air horn, beeps... or the animal's call).
  go(g, t, opts, theme) {
    const v = who(opts, theme);
    engine(g, t, v, v.big ? 0.56 : 0.5, false);
    if (v.type === null) return;
    if (v.animals) {
      sing(g, t + 0.12, CALLS[v.type], HELLO[v.type], 1);
    } else if (v.ninja) {
      // two notes going up, and off it dashes
      swish(g, t + 0.04, 0.3, 0.15);
      pluck(g, t + 0.12, KOTO[v.type], 0.12, 0.26);
      pluck(g, t + 0.22, KOTO[v.type + 2], 0.12, 0.34);
    } else {
      SIGNS[v.type](g, t, v);
    }
  },

  // Vehicle is blocked: rubbery bumper bonk, a tiny brake squeak, a short "hey" honk.
  bump(g, t, opts, theme) {
    const v = who(opts, theme);
    patch(g, g.sfx, { t, dur: 0.15, f: [[0, 210], [0.1, 85]], k: v.k, env: thud(0.15), vol: 0.17 });
    patch(g, g.sfx, {
      t, dur: 0.15, src: 'triangle', f: [[0, 420], [0.05, 210], [0.13, 265]], k: v.k,
      env: [[0, 0], [0.004, 1], [0.06, 0.45], [0.15, 0]], vol: 0.17,
    });
    patch(g, g.sfx, { t: t + 0.015, dur: 0.07, f: [[0, 1450], [0.06, 1900]], hold: true, a: 0.01, r: 0.03, vol: 0.03 });
    if (v.animals && v.type !== null) {
      sing(g, t + 0.13, CALLS[v.type], OOPS, 0.7);
    } else if (v.ninja && v.type !== null) {
      // the same two notes, coming down again
      pluck(g, t + 0.13, KOTO[v.type + 2], 0.09, 0.12);
      pluck(g, t + 0.21, KOTO[v.type], 0.09, 0.18);
    } else {
      honk(g, t + 0.13, v.horn, v.k, [[0, 0.075]], 0.085);
    }
  },

  // Vehicle arrives in a bay: brakes (squeak for cars, air-brake "psh" for trucks and
  // long vehicles), the body settling, then the handbrake click.
  park(g, t, opts, theme) {
    const v = who(opts, theme);
    if (v.big || v.truck) {
      hiss(g, t + 0.02, 0.26, v.animals ? 0.16 : 0.26);
    } else if (v.animals) {
      patch(g, g.sfx, { t, dur: 0.09, f: [[0, 1250], [0.04, 1650], [0.09, 1400]], hold: true, a: 0.008, r: 0.035, vol: 0.05 });
    } else {
      patch(g, g.sfx, { t, dur: 0.085, f: [[0, 2150], [0.05, 1750], [0.085, 1850]], hold: true, a: 0.008, r: 0.03, vol: 0.045 });
    }
    patch(g, g.sfx, { t: t + 0.05, dur: 0.11, src: 'triangle', f: [[0, 260], [0.08, 100]], k: v.k, env: thud(0.11), vol: 0.15 });
    const clicks = held([[0, 0.012, 1], [0.05, 0.012, 0.6]], 0.0015, 0.008);
    patch(g, g.sfx, {
      t: t + 0.2, dur: 0.065, src: 'noise', env: clicks, vol: v.animals ? 0.3 : 0.38,
      fx: { type: 'bandpass', f: 3000, q: 1.4 },
    });
    patch(g, g.sfx, { t: t + 0.2, dur: 0.03, f: [[0, 1300], [0.02, 700]], a: 0.001, vol: 0.07 });
  },

  // A figure hops into a seat: springy "thup" plus a light tock that steps up per
  // seat; the animals bounce and squeak a little. The last one slams the door.
  board(g, t, opts, theme) {
    const step = stepOf(opts, 5);
    const up = Math.pow(2, SEAT[step] / 12);
    const animals = theme === 'animals';
    if (animals) {
      patch(g, g.sfx, { t, dur: 0.08, f: [[0, 320], [0.03, 150], [0.075, 230]], k: 1 + step * 0.05, env: thud(0.08), vol: 0.1 });
      patch(g, g.sfx, {
        t: t + 0.004, dur: 0.05, f: [[0, 630], [0.04, 1020]], k: up,
        env: [[0, 0], [0.006, 1], [0.03, 0.6], [0.05, 0]], vol: 0.075,
      });
    } else {
      patch(g, g.sfx, { t, dur: 0.075, f: [[0, 300], [0.05, 95]], k: 1 + step * 0.05, env: thud(0.075), vol: 0.1 });
      patch(g, g.sfx, {
        t, dur: 0.045, src: 'triangle', f: [[0, 820], [0.016, 587]], k: up,
        env: [[0, 0], [0.002, 1], [0.014, 0.5], [0.045, 0]], vol: 0.1,
      });
    }
    if (opts && opts.last) clunk(g, t + 0.08, animals);
  },

  // Full vehicle drives away: a cheerful double honk in its own voice, and the
  // engine accelerating off into the distance.
  depart(g, t, opts, theme) {
    const v = who(opts, theme);
    if (v.animals && v.type !== null) {
      sing(g, t, CALLS[v.type], BYE[v.type], 1);
    } else if (v.ninja && v.type !== null) {
      // three notes running up the string, then the dash
      pluck(g, t, KOTO[v.type], 0.11, 0.2);
      pluck(g, t + 0.09, KOTO[v.type + 2], 0.11, 0.2);
      pluck(g, t + 0.18, KOTO[v.type + 4], 0.12, 0.42);
      swish(g, t + 0.14, 0.4, 0.13);
    } else if (v.ninja) {
      honk(g, t, v.horn, v.k, [[0, 0.09], [0.14, 0.17]], 0.085);
    } else if (!v.animals && v.type === 0) {
      // police: "whoop-whoop"
      patch(g, g.sfx, {
        t, dur: 0.3, src: 'triangle', f: [[0, 620], [0.11, 1000], [0.15, 620], [0.3, 1080]],
        env: held([[0, 0.11], [0.15, 0.15]], 0.01, 0.03), vol: 0.1, fx: { f: 2600 },
      });
    } else if (!v.animals && v.type === 2) {
      // ambulance: low-high, the happy way round
      patch(g, g.sfx, {
        t, dur: 0.3, src: 'square', f: [[0, 523], [0.11, 523], [0.116, 784], [0.3, 784]],
        env: held([[0, 0.105], [0.125, 0.175]], 0.01, 0.035), vol: 0.052, fx: { f: 1900 },
      });
    } else {
      honk(g, t, v.horn, v.k, [[0, 0.09], [0.14, 0.17]], 0.085);
    }
    engine(g, t + 0.1, v, v.big ? 0.76 : 0.72, true);
  },

  // No bay free: "meep-meep" in a small-car voice, a minor third, lower in mood.
  full(g, t, opts, theme) {
    const horn = theme === 'animals' ? NOPE_TOY_HORN : theme === 'ninja' ? NOPE_KART_HORN : NOPE_HORN;
    honk(g, t, horn, 1, [[0, 0.09], [0.15, 0.11]], 0.085);
  },

  // Level is stuck: three gentle notes going down.
  stuck(g, t) {
    tone(g, g.sfx, { t, dur: 0.3, type: 'triangle', f: note('E5'), vol: 0.2, a: 0.015 });
    tone(g, g.sfx, { t: t + 0.2, dur: 0.3, type: 'triangle', f: note('C5'), vol: 0.2, a: 0.015 });
    tone(g, g.sfx, { t: t + 0.4, dur: 0.55, type: 'triangle', f: note('A4'), f2: note('A4') * 0.97, vol: 0.2, a: 0.015 });
  },

  // Level completed: rising arpeggio into a held chord with a few sparkles.
  win(g, t) {
    const brass = { type: 'lowpass', f: 1700, q: 0.6 };
    const run = ['G4', 'C5', 'E5', 'G5'];
    for (let i = 0; i < run.length; i++) {
      tone(g, g.sfx, { t: t + i * 0.1, dur: 0.2, type: 'square', f: note(run[i]), vol: 0.12, a: 0.008, fx: brass });
    }
    const chord = ['C5', 'E5', 'G5', 'C6'];
    for (let i = 0; i < chord.length; i++) {
      tone(g, g.sfx, { t: t + 0.42, dur: 0.75, type: 'square', f: note(chord[i]), vol: 0.065, a: 0.01, hold: true, r: 0.4, fx: brass });
    }
    const sparkle = ['E6', 'G6', 'C7'];
    for (let i = 0; i < sparkle.length; i++) {
      tone(g, g.sfx, { t: t + 0.56 + i * 0.1, dur: 0.3, f: note(sparkle[i]), vol: 0.045, a: 0.003 });
    }
  },

  // Star on the win screen: sparkly ding, higher for each star.
  star(g, t, opts) {
    const f = note(['G5', 'C6', 'E6'][stepOf(opts, 2)]);
    tone(g, g.sfx, { t, dur: 0.5, f, vol: 0.22, a: 0.003 });
    tone(g, g.sfx, { t, dur: 0.25, f: f * 2, vol: 0.06, a: 0.003 });
    tone(g, g.sfx, { t: t + 0.02, dur: 0.12, f: f * 3, vol: 0.025, a: 0.002 });
  },

  // Coins awarded: bright short double ding.
  coin(g, t) {
    tone(g, g.sfx, { t, dur: 0.075, type: 'triangle', f: note('B5'), vol: 0.22, hold: true, a: 0.003, r: 0.015 });
    tone(g, g.sfx, { t: t + 0.075, dur: 0.36, type: 'triangle', f: note('E6'), vol: 0.22, a: 0.003 });
    tone(g, g.sfx, { t: t + 0.075, dur: 0.15, f: note('E7'), vol: 0.03, a: 0.003 });
  },

  // Hint booster: soft twinkle, up and down.
  hint(g, t) {
    const notes = ['C6', 'G6', 'E6', 'A6'];
    for (let i = 0; i < notes.length; i++) {
      const f = note(notes[i]);
      const last = i === notes.length - 1;
      tone(g, g.sfx, { t: t + i * 0.07, dur: last ? 0.42 : 0.22, f, vol: 0.11, a: 0.004 });
      tone(g, g.sfx, { t: t + i * 0.07, dur: 0.1, f: f * 2, vol: 0.02, a: 0.003 });
    }
  },

  // Undo booster: quick downward zip.
  undo(g, t) {
    tone(g, g.sfx, { t, dur: 0.19, type: 'triangle', f: 1300, f2: 220, bend: 0.16, vol: 0.2, hold: true, a: 0.005, r: 0.05 });
    noise(g, g.sfx, { t, dur: 0.17, vol: 0.07, a: 0.01, fx: { type: 'bandpass', f: 2400, f2: 500, q: 1.2 } });
  },

  // Whistle booster: two trilled tweets, kept low and soft.
  whistle(g, t) {
    const tweets = [[0, 0.1], [0.16, 0.2]];
    for (let i = 0; i < tweets.length; i++) {
      const t0 = t + tweets[i][0];
      const dur = tweets[i][1];
      const osc = tone(g, g.sfx, { t: t0, dur, f: 1560, f2: 1760, bend: 0.025, vol: 0.13, hold: true, a: 0.012, r: 0.03 });
      wobble(g, osc.frequency, { t: t0, dur, rate: 27, depth: 70 });
      noise(g, g.sfx, { t: t0, dur, vol: 0.1, hold: true, a: 0.01, r: 0.03, fx: { type: 'bandpass', f: 1760, q: 5 } });
    }
  },

  // Lift booster. City: a helicopter, rotor chopping, swelling and fading with a slight
  // rise. Animals: balloons, two stretchy rubber squeaks and an airy float upwards.
  // Ninjas: a kite, the wind taking it and the paper fluttering as it climbs.
  lift(g, t, opts, theme) {
    const v = who(opts, theme);
    if (v.ninja) {
      patch(g, g.sfx, {
        t, dur: 1.0, src: 'noise', env: [[0, 0], [0.35, 1], [1.0, 0]], vol: 0.4,
        fx: { type: 'bandpass', f: [[0, 450], [1.0, 2000]], q: 1 }, am: { rate: [[0, 9], [1.0, 16]], depth: 0.55 },
      });
      patch(g, g.sfx, {
        t: t + 0.12, dur: 0.85, src: 'triangle', f: [[0, 330], [0.85, 660]], k: v.k,
        env: [[0, 0], [0.3, 1], [0.85, 0]], vol: 0.11,
      });
      return;
    }
    if (v.animals) {
      patch(g, g.sfx, {
        t, dur: 0.3, f: [[0, 950], [0.11, 1500], [0.17, 1100], [0.3, 1750]],
        env: held([[0, 0.11], [0.17, 0.13]], 0.015, 0.04), vol: 0.08, vib: { rate: 38, depth: 55 },
      });
      patch(g, g.sfx, {
        t: t + 0.1, dur: 0.95, src: 'noise', env: [[0, 0], [0.4, 1], [0.95, 0]], vol: 0.38,
        fx: { type: 'bandpass', f: [[0, 500], [0.95, 2200]], q: 1 },
      });
      patch(g, g.sfx, { t: t + 0.15, dur: 0.85, f: [[0, 392], [0.85, 880]], k: v.k, env: [[0, 0], [0.3, 1], [0.85, 0]], vol: 0.09 });
      return;
    }
    const dur = 1.05;
    const rate = v.big ? 0.92 : 1;
    const swell = [[0, 0], [0.3, 1], [dur * 0.62, 0.9], [dur, 0]];
    // Every blade pass starts loud and dies away: chop-chop-chop.
    const chop = g.ctx.createGain();
    chop.gain.value = 0.5;
    chop.connect(g.sfx);
    wobble(g, chop.gain, { t, dur, rate: 12.5 * rate, rate2: 15.5 * rate, depth: -0.5, type: 'sawtooth', also: [chop] });
    patch(g, chop, { t, dur, src: 'noise', env: swell, vol: 0.7, fx: { f: [[0, 600], [dur, 900]], q: 1 } });
    patch(g, chop, { t, dur, src: 'triangle', f: [[0, 105], [dur, 125]], k: v.k, env: swell, vol: 0.14 });
    // turbine whine
    patch(g, g.sfx, { t, dur, f: [[0, 900], [dur * 0.5, 1200], [dur, 1120]], env: swell, vol: 0.02 });
  },

  // Extra bay unlocked: pop, then a sparkle going up.
  slot(g, t) {
    tone(g, g.sfx, { t, dur: 0.08, f: 320, f2: 780, bend: 0.05, vol: 0.3, a: 0.002 });
    const notes = ['C6', 'E6', 'G6'];
    for (let i = 0; i < notes.length; i++) {
      tone(g, g.sfx, { t: t + 0.09 + i * 0.06, dur: i === 2 ? 0.36 : 0.2, f: note(notes[i]), vol: 0.12, a: 0.003 });
    }
  },

  // Mystery vehicle reveals itself: "ta-da".
  reveal(g, t) {
    tone(g, g.sfx, { t, dur: 0.1, type: 'triangle', f: note('G5'), vol: 0.16, hold: true, a: 0.005, r: 0.03 });
    tone(g, g.sfx, { t, dur: 0.1, f: note('D5'), vol: 0.09, hold: true, a: 0.005, r: 0.03 });
    tone(g, g.sfx, { t: t + 0.13, dur: 0.48, type: 'triangle', f: note('C6'), vol: 0.17, a: 0.005 });
    tone(g, g.sfx, { t: t + 0.13, dur: 0.48, f: note('E5'), vol: 0.09, a: 0.005 });
    tone(g, g.sfx, { t: t + 0.13, dur: 0.48, f: note('G5'), vol: 0.09, a: 0.005 });
    tone(g, g.sfx, { t: t + 0.16, dur: 0.2, f: note('C7'), vol: 0.03, a: 0.003 });
  },

  // A sleeping vehicle is tapped: one soft snore, in and out.
  snore(g, t) {
    patch(g, g.sfx, { t, dur: 0.5, src: 'triangle', f: [[0, 105], [0.2, 150], [0.5, 92]], env: [[0, 0], [0.14, 1], [0.3, 0.55], [0.5, 0]], vol: 0.16 });
    patch(g, g.sfx, { t: t + 0.26, dur: 0.24, src: 'noise', env: [[0, 0], [0.08, 1], [0.24, 0]], vol: 0.035, fx: { type: 'bandpass', f: 1800, q: 1 } });
  },

  // A sleeping vehicle wakes up: three quick notes up.
  wake(g, t) {
    tone(g, g.sfx, { t, dur: 0.09, type: 'triangle', f: note('E5'), vol: 0.13, hold: true, a: 0.005, r: 0.03 });
    tone(g, g.sfx, { t: t + 0.1, dur: 0.09, type: 'triangle', f: note('G5'), vol: 0.14, hold: true, a: 0.005, r: 0.03 });
    tone(g, g.sfx, { t: t + 0.2, dur: 0.3, type: 'triangle', f: note('C6'), vol: 0.15, a: 0.005 });
  },

  // A barrier opens: a motor winding up, a clack, a bright note.
  gate(g, t) {
    patch(g, g.sfx, { t, dur: 0.28, src: 'triangle', f: [[0, 180], [0.26, 420]], env: [[0, 0], [0.02, 1], [0.24, 0.8], [0.28, 0]], vol: 0.1 });
    patch(g, g.sfx, { t: t + 0.28, dur: 0.02, src: 'noise', a: 0.001, vol: 0.2, fx: { type: 'bandpass', f: 2400, q: 1.2 } });
    tone(g, g.sfx, { t: t + 0.3, dur: 0.3, type: 'triangle', f: note('G5'), vol: 0.12, a: 0.004 });
  },

  // Daily gift: quick pentatonic run up into a ringing chord.
  gift(g, t) {
    for (let i = 0; i < 8; i++) {
      tone(g, g.sfx, { t: t + i * 0.05, dur: 0.14, type: 'triangle', f: pentaHz(i), vol: 0.13, a: 0.003 });
    }
    const chord = ['C6', 'E6', 'G6'];
    for (let i = 0; i < chord.length; i++) {
      tone(g, g.sfx, { t: t + 0.42, dur: 0.5, f: note(chord[i]), vol: 0.085, a: 0.004 });
    }
  },

  // Coins spent: metallic clink, then a cork pop.
  buy(g, t) {
    tone(g, g.sfx, { t, dur: 0.06, f: 2400, vol: 0.09, a: 0.001 });
    tone(g, g.sfx, { t, dur: 0.045, f: 3550, vol: 0.06, a: 0.001 });
    tone(g, g.sfx, { t: t + 0.05, dur: 0.09, f: 2850, vol: 0.08, a: 0.001 });
    tone(g, g.sfx, { t: t + 0.12, dur: 0.1, f: 540, f2: 200, bend: 0.07, vol: 0.3, a: 0.002 });
  },
};

// ---------------------------------------------------------------- sirens

// Quiet two-tone sirens for the city's emergency vehicles while they drive, in type
// order. Each has its own shape, register and tempo, and plays a full turn of its
// pattern within half a second:
//   police     gliding "wee-oo", high and quick
//   fire       stepping low-high "ta-tuu" a fourth apart, lower, slower and reedier
//   ambulance  stepping high-low "nee-naw" a fifth apart, quick
// Always filtered, with a soft start and end; far below the other effects.
const SIRENS = [
  { src: 'triangle', lp: 2000, vol: 0.018, glide: true, notes: [620, 960], beat: 0.21 },
  { src: 'sawtooth', lp: 1100, vol: 0.02, glide: false, notes: [349, 466], beat: 0.25 },
  { src: 'square', lp: 1500, vol: 0.0115, glide: false, notes: [784, 523], beat: 0.2 },
];
const SIREN_ATTACK = 0.07;
const SIREN_MAX = 8; // seconds: a siren nobody stops ends by itself
const SIREN_LIMIT = 6; // sirens at once
const SIREN_FADE = 0.12;

// Each extra siren lowers all of them, so that a road full of sirens is no louder
// than one. Down quickly when one joins (it is still fading in); back up slowly when
// one leaves, so that stopping several at once never swells.
function balanceSirens(g, at, joined) {
  const n = g.sirens.size;
  if (n === 0) return;
  g.sirenBus.gain.setTargetAtTime(Math.pow(n, -0.6), at, joined ? 0.012 : 0.3);
}

function startSiren(g, type, t) {
  const s = SIRENS[type];
  const ctx = g.ctx;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  osc.type = s.src;
  osc.frequency.value = s.notes[0];
  osc.frequency.setValueAtTime(s.notes[0], t);
  for (let i = 1; i * s.beat < SIREN_MAX + 0.3; i++) {
    if (s.glide) osc.frequency.exponentialRampToValueAtTime(s.notes[i % 2], t + i * s.beat);
    else osc.frequency.setValueAtTime(s.notes[i % 2], t + i * s.beat);
  }
  filter.type = 'lowpass';
  filter.frequency.value = s.lp;
  filter.Q.value = 0.6;
  amp.gain.value = 0;
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(s.vol, t + SIREN_ATTACK);
  amp.gain.setValueAtTime(s.vol, t + SIREN_MAX);
  amp.gain.linearRampToValueAtTime(0, t + SIREN_MAX + 0.2);
  osc.connect(filter);
  filter.connect(amp);
  amp.connect(g.sirenBus);
  const v = { osc, amp, t, vol: s.vol, done: false };
  g.sirens.add(v);
  balanceSirens(g, t, true);
  track(g, osc, [osc, filter, amp]);
  const cleanup = osc.onended;
  osc.onended = () => {
    cleanup();
    if (g.sirens.delete(v)) balanceSirens(g, ctx.currentTime, false);
  };
  osc.start(t);
  osc.stop(t + SIREN_MAX + 0.25);
  return v;
}

// hard: cut at once (the page is being hidden); otherwise a short fade.
function stopSiren(g, v, at, hard) {
  if (v.done) return;
  v.done = true;
  if (g.sirens.delete(v)) balanceSirens(g, at, false);
  try {
    if (hard) {
      v.amp.disconnect();
      v.osc.stop();
      return;
    }
    // Where the loudness contour of startSiren() is at that moment; the fade starts
    // from exactly there (a ramp would otherwise start at the last scheduled point).
    const el = at - v.t;
    let level = v.vol;
    if (el <= 0) level = 0;
    else if (el < SIREN_ATTACK) level = (v.vol * el) / SIREN_ATTACK;
    else if (el > SIREN_MAX) level = Math.max(0, v.vol * (1 - (el - SIREN_MAX) / 0.2));
    const gain = v.amp.gain;
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(level, at);
    gain.linearRampToValueAtTime(0, at + SIREN_FADE);
    v.osc.stop(at + SIREN_FADE + 0.03);
  } catch (e) {
    try {
      v.amp.disconnect();
    } catch (e2) {
      // already gone
    }
  }
}

function stopAllSirens(g, hard) {
  const at = g.ctx.currentTime;
  for (const v of Array.from(g.sirens)) stopSiren(g, v, at, hard);
}

// ---------------------------------------------------------------- music

// Four tunes in the manner of old tracker chiptunes: a pulse lead with vibrato, slides
// and an echo, chords played as one fast arpeggio, a bouncing bass, and drums made of
// a sine thump and noise. A tune is a set of four-bar patterns plus the order to play
// them in, like a tracker module. All melodies are written for this game.
//
// Pattern notation, sixteen steps to the bar:
//   ch     the chord of every half bar (eight names)
//   lead   notes with their length in sixteenths, "E5:3"; without a length a note
//          lasts an eighth; "-" is a rest, "~" ties on to the note before, "|" ends a bar
//   bass   one character per step: 1 3 5 8 = root, third, fifth, octave of the chord,
//          "_" holds the note, "." is silence
//   arp    one character per step: x starts the chord, "_" holds it, "." is silence
//   kick, snare, hat   one character per step: k, s, h is a hit; S and H are accents
//   Sixteen characters are one bar, repeated for the whole pattern; 64 spell out four.
//
// To keep a slow tablet cool nothing is scheduled per note. Every half bar is one
// chunk, and each instrument plays its part of a chunk on a single oscillator (snare
// and hat share one noise source), steered by scheduled pitch and loudness changes.

const bars = (a, b, c, d) => a + b + c + d;
const REST = '................';

const CITY = {
  bpm: 136,
  key: 'D major',
  sound: {
    level: 0.92,
    leadWaves: ['pulse25', 'pulse33', 'square', 'pulse33'], // the pulse width moves every half bar
    leadLp: 2400, leadVol: 0.055, vibCents: 14, vibRate: 6, porta: 0.022,
    arpWave: 'pulse25', arpLp: 1800, arpVol: 0.034, arpHz: 50, arpShape: [0, 1, 2], arpSus: 0.45,
    bassWave: 'pulse25', bassLp: 900, bassVol: 0.036,
    kickVol: 0.115, kickF: 480, kickLow: 55,
    snareF: 1900, snareVol: 0.22, snareLen: 0.12, hatF: 6500, hatVol: 0.05,
    echo: 0.3, echoFb: 0.35,
  },
  patterns: {
    // Arpeggio alone, then the bass and the kick walk in and a snare fill opens the door.
    intro: {
      ch: 'D D C C G G D D',
      lead: '-:16 | -:16 | -:8 G5 B5 D6:4 | A5:6 F#5 D5:4 - A5:1 C#6:1',
      arp: 'x..x..x.x..x..x.',
      bass: bars(REST, REST, '1_1_1_1_1_1_1_1_', '1_1_1_1_1_1_1_1_'),
      kick: bars(REST, REST, 'k...k...k...k...', 'k...k...k...k...'),
      snare: bars(REST, REST, REST, '........s.s.ssss'),
      hat: bars('h...h...h...h...', 'h...h...h...h...', 'h.h.h.h.h.h.h.h.', 'h.h.h.h.h.h.h.h.'),
    },
    // Main theme: a quick climb to the top note and a syncopated way down.
    A: {
      ch: 'D D A A Bm Bm G G',
      lead: `D5:1 F#5:1 A5 D6:3 A5:3 F#5 A5:4 | E5:1 A5:1 C#6 E6:3 C#6:3 A5 B5 C#6 |
             D6:3 B5:3 F#5 B5 D6 C#6 B5 | A5:3 G5:3 B5 D6:4 - A5:1 C#6:1`,
      arp: 'x.x.x.x.x.x.x.x.',
      bass: '1_8_1_8_1_8_1_8_',
      kick: 'k.....k.k.......',
      snare: '....s.......s...',
      hat: 'h.h.h.h.h.h.h.h.',
    },
    // The theme again, answered: it lands on the home note.
    A2: {
      ch: 'D D A A G G A D',
      lead: `D5:1 F#5:1 A5 D6:3 A5:3 F#5 A5:4 | E5:1 A5:1 C#6 E6:3 C#6:3 A5 E6:4 |
             D6 B5 G5 B5 D6:3 E6:3 D6 | C#6 E6 A5 C#6 D6:6 -`,
      arp: 'x.x.x.x.x.x.x.x.',
      bass: '1_8_1_8_1_8_1_8_',
      kick: 'k.....k.k.......',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s.......s.ss'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
    // Second theme: longer notes over a 3+3+2 push in bass, kick and arpeggio.
    B: {
      ch: 'G G A A F#m F#m Bm Bm',
      lead: `B5:4 D6 G5 B5:3 A5:3 G5 | A5:4 C#6 E5 A5:3 B5:3 C#6 |
             C#6:4 A5 F#5 A5 C#6 E6 C#6 | D6:6 B5 F#5 B5 D6 F#5`,
      arp: 'x__x__x_x__x__x_',
      bass: '1__1__8_1__1__5_',
      kick: 'k..k..k.k..k..k.',
      snare: '....s.......s...',
      hat: 'hhHhhhHhhhHhhhHh',
    },
    B2: {
      ch: 'G G A A D D A A',
      lead: `B5:4 D6 G5 B5:3 A5:3 G5 | A5:4 C#6 E5 A5 C#6 E6:4 |
             D6:3 E6:3 D6 A5 F#5 A5 D6 | C#6:3 B5:3 A5 E5:1 A5:1 C#6:1 E6:1 A5 -`,
      arp: 'x__x__x_x__x__x_',
      bass: '1__1__8_1__1__5_',
      kick: 'k..k..k.k..k..k.',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s...s.s.ssss'),
      hat: 'hhHhhhHhhhHhhhHh',
    },
    // Breakdown: the drums drop out, long notes ring in the echo.
    calm: {
      ch: 'Bm Bm G G D D A A',
      lead: 'F#5:6 B5 D6:8 | B5:6 A5 G5:8 | F#5:4 A5:4 D6:8 | E6:8 C#6:4 A5 -',
      arp: 'x_______x_______',
      bass: '1_______1_______',
      hat: bars(REST, REST, 'h...h...h...h...', 'h...h...h...h...'),
    },
    // The way back in: climbing eighths, a snare roll that doubles up.
    lift: {
      ch: 'G G G G A A A A',
      lead: `G5 B5 D6 B5 G5 B5 D6 B5 | B5 D6 B5 D6 B5 D6 E6 D6 | A5 C#6 E6 C#6 A5 C#6 E6 C#6 |
             E5:1 A5:1 C#6:1 E6:1 E5:1 A5:1 C#6:1 E6:1 A5:1 C#6:1 E6:1 C#6:1 E6:4`,
      arp: bars('x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.x.', 'xxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxx'),
      bass: '1_1_1_1_1_1_1_1_',
      kick: bars('k...k...k...k...', 'k...k...k...k...', 'k...k...k...k...', 'k.k.k.k.k.k.k.k.'),
      snare: bars(REST, REST, 's...s...s...s...', 's.s.s.s.ssssssss'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
  },
  order: ['intro', 'A', 'A2', 'B', 'B2', 'A', 'calm', 'lift', 'A', 'A2', 'B', 'B2'],
};

const ANIMALS = {
  bpm: 124,
  key: 'C major',
  sound: {
    level: 1,
    leadWaves: ['square', 'pulse33'],
    leadLp: 1900, leadVol: 0.055, vibCents: 18, vibRate: 5.5, porta: 0.04,
    // a twinkling broken chord, two notes to the sixteenth, up to the octave and back
    arpWave: 'triangle', arpLp: 2600, arpVol: 0.03, arpPerStep: 2, arpShape: [0, 1, 2, 3, 2, 1], arpSus: 0.5,
    bassWave: 'toy', bassLp: 700, bassVol: 0.05,
    kickVol: 0.11, kickF: 400, kickLow: 60,
    // lighter drums: a short rim tick for a snare, soft hats
    snareF: 2600, snareVol: 0.16, snareLen: 0.05, hatF: 7000, hatVol: 0.035,
    echo: 0.34, echoFb: 0.38,
  },
  patterns: {
    intro: {
      ch: 'C C C C F F G G',
      lead: '-:16 | -:16 | -:8 A5 C6 F5:4 | G5:4 B5:4 D6:4 -:4',
      arp: 'x___x___x___x___',
      bass: bars(REST, REST, '1...8...1...8...', '1...8...1...8...'),
      kick: bars(REST, REST, 'k.......k.......', 'k.......k.......'),
      snare: bars(REST, REST, REST, '....s.......s.s.'),
      hat: '..h...h...h...h.',
    },
    // Main theme: skipping long-short steps up and down the chord.
    A: {
      ch: 'C C F F C C G G',
      lead: `E5:3 G5:1 C6 G5 A5:3 G5:1 E5:4 | F5:3 A5:1 C6 A5 D6:3 C6:1 A5:4 |
             E5:3 G5:1 C6 E6 D6:3 C6:1 G5:4 | B5 D6 B5 G5 A5 B5 D6 -`,
      arp: '..x_..x_..x_..x_',
      bass: '1.8.5.8.1.8.5.8.',
      kick: 'k.......k.......',
      snare: '....s.......s...',
      hat: '..h...h...h...h.',
    },
    A2: {
      ch: 'C C F F Dm G C C',
      lead: `E5:3 G5:1 C6 G5 A5:3 G5:1 E5:4 | A5:3 C6:1 F5 A5 C6:3 D6:1 C6:4 |
             D6 A5 F5 A5 B5 D6 G5 B5 | C6:3 G5:1 E5 G5 C6:6 -`,
      arp: '..x_..x_..x_..x_',
      bass: '1.8.5.8.1.8.5.8.',
      kick: 'k.......k.......',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s.......s.s.'),
      hat: '..h...h...h...h.',
    },
    // Second theme: it starts each bar on a long note and tumbles after it.
    B: {
      ch: 'F F C C F F G G',
      lead: `A5:4 C6 F5 A5 C6 D6 C6 | G5:4 C6 E5 G5 C6 E6 C6 |
             A5:4 C6 F5 D6:3 C6:3 A5 | B5:3 D6:3 B5 G5 B5 D6 -`,
      arp: 'x___x___x___x___',
      bass: '1_..8.8.5_..8.8.',
      kick: 'k.....k.k.......',
      snare: '....s.......s...',
      hat: 'h.h.h.h.h.h.h.h.',
    },
    B2: {
      ch: 'Am Am F F Dm Dm G G',
      lead: `C6:3 A5:3 E5 A5 C6 E6:4 | D6:3 C6:3 A5 F5 A5 C6:4 |
             D6:3 A5:3 F5 D5 F5 A5 D6 | B5 G5 B5 D6 G5:1 B5:1 D6:1 B5:1 D6:4`,
      arp: 'x___x___x___x___',
      bass: '1_..8.8.5_..8.8.',
      kick: 'k.....k.k.......',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s...s.s.s.s.'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
    // Breakdown: no drums, slow notes drifting down, then a little climb.
    calm: {
      ch: 'F F Em Em Dm Dm G G',
      lead: 'C6:6 A5 F5:8 | B5:6 G5 E5:8 | A5:6 F5 D5:4 F5:4 | G5:4 B5:4 D6:6 -',
      arp: 'x_______x_______',
      bass: '1_______1_______',
      hat: bars(REST, REST, '..h...h...h...h.', '..h...h...h...h.'),
    },
    lift: {
      ch: 'F F G G F G G G',
      lead: `F5 A5 C6 A5 F5 A5 C6 A5 | G5 B5 D6 B5 G5 B5 D6 B5 | A5 C6 F5 C6 B5 D6 G5 D6 |
             G5:1 B5:1 D6:1 B5:1 G5:1 B5:1 D6:1 B5:1 D6 E6 D6 -`,
      arp: 'x_x_x_x_x_x_x_x_',
      bass: '1.1.1.1.1.1.1.1.',
      kick: 'k...k...k...k...',
      snare: bars(REST, REST, '....s.......s...', '....s...s.s.ssss'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
  },
  order: ['intro', 'A', 'A2', 'B', 'B2', 'calm', 'lift', 'A', 'A2', 'B', 'A2'],
};

// The ninja tune: A minor, the melody keeping to the five notes A B C E F of a
// Japanese scale. A bamboo flute for a lead, a plucked broken chord, taiko and wood block.
const NINJA = {
  bpm: 132,
  key: 'A minor',
  sound: {
    level: 1,
    leadWaves: ['triangle'], // round like a flute, with slides and a slow wobble
    leadLp: 3000, leadVol: 0.05, vibCents: 22, vibRate: 5.2, porta: 0.05,
    // one note to the sixteenth: root, fifth, octave, fifth, and never the third
    arpWave: 'pulse25', arpLp: 2200, arpVol: 0.03, arpPerStep: 1, arpShape: [0, 2, 3, 2], arpSus: 0.3,
    bassWave: 'pulse25', bassLp: 800, bassVol: 0.038,
    // a deep slow drum, and a wood block where the snare would be
    kickVol: 0.125, kickF: 330, kickLow: 48,
    snareF: 2300, snareVol: 0.17, snareLen: 0.05, hatF: 6800, hatVol: 0.036,
    echo: 0.36, echoFb: 0.4,
  },
  patterns: {
    // The drum alone, then the strings, and the flute steps out of the dark.
    intro: {
      ch: 'Am Am Am Am F F Em Em',
      lead: '-:16 | -:16 | -:8 E5 F5 A5:4 | B5:6 A5 F5:4 - E5:1 F5:1',
      arp: bars(REST, 'x___....x___....', 'x___....x___....', 'x___x___x___x___'),
      bass: bars(REST, REST, '1...1...1...1...', '1.1.1.1.1.1.1.1.'),
      kick: bars('k.......k.......', 'k.......k.....k.', 'k...k...k...k...', 'k...k...k.k.k.k.'),
      snare: bars(REST, REST, REST, '........s.s.ssss'),
      hat: '..h...h...h...h.',
    },
    // Main theme: up the scale on tiptoe, a leap to the top, and back down.
    A: {
      ch: 'Am Am F F Am Am Em Em',
      lead: `A5:3 B5:1 C6 E6:4 C6 B5 A5 | F5:3 A5:1 C6 A5:4 F5 A5 C6 |
             E6:3 C6:1 B5 A5:4 E5 A5 B5 | B5:4 E5 B5 E6:4 - E5:1 F5:1`,
      arp: 'x___..x_x___..x_',
      bass: '1.1.8.1.1.1.8.5.',
      kick: 'k.....k.k.......',
      snare: '....s.......s...',
      hat: 'h.h.h.h.h.h.h.h.',
    },
    // The theme again, and this time it comes home.
    A2: {
      ch: 'Am Am F F Dm Em Am Am',
      lead: `A5:3 B5:1 C6 E6:4 C6 B5 A5 | F5:3 A5:1 C6 F6:4 E6 C6 A5 |
             D6 A5 F5 A5 B5 E5 G5 B5 | C6:3 B5:1 A5 E5 A5:6 -`,
      arp: 'x___..x_x___..x_',
      bass: '1.1.8.1.1.1.8.5.',
      kick: 'k.....k.k.......',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s.......s.ss'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
    // Second theme: a long note at the top of every bar, over a 3+3+2 run.
    B: {
      ch: 'F F C C Dm Dm Em Em',
      lead: `C6:4 A5 F5 A5:3 C6:3 A5 | E6:4 C6 G5 C6:3 E6:3 C6 |
             D6:4 A5 F5 A5 D6 F6 D6 | E6:6 B5 G5 B5 E6 B5`,
      arp: 'x__x__x_x__x__x_',
      bass: '1__1__8_1__1__5_',
      kick: 'k..k..k.k..k..k.',
      snare: '....s.......s...',
      hat: 'hhHhhhHhhhHhhhHh',
    },
    B2: {
      ch: 'F F C C Dm Em Am Am',
      lead: `C6:4 A5 F5 A5:3 C6:3 A5 | E6:4 C6 G5 C6 E6 G5 C6 |
             D6:3 F6:3 D6 B5 G5 B5 E6 | C6:3 B5:3 A5 E5:1 A5:1 C6:1 E6:1 A5 -`,
      arp: 'x__x__x_x__x__x_',
      bass: '1__1__8_1__1__5_',
      kick: 'k..k..k.k..k..k.',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s...s.s.ssss'),
      hat: 'hhHhhhHhhhHhhhHh',
    },
    // Breakdown: the flute alone in the garden, one drum beat to the bar.
    calm: {
      ch: 'Am Am F F Dm Dm Em Em',
      lead: 'E5:6 A5 C6:8 | A5:6 C6 F5:8 | D5:4 F5:4 A5:8 | B5:8 E5:4 B5 -',
      arp: 'x_______x_______',
      bass: '1_______1_______',
      kick: 'k...............',
      hat: bars(REST, REST, '..h...h...h...h.', '..h...h...h...h.'),
    },
    // The way back in: running eighths and a drum roll that doubles up.
    lift: {
      ch: 'F F F F Em Em Em Em',
      lead: `F5 A5 C6 A5 F5 A5 C6 A5 | A5 C6 A5 C6 A5 C6 F6 C6 | E5 G5 B5 G5 E5 G5 B5 G5 |
             E5:1 G5:1 B5:1 E6:1 E5:1 G5:1 B5:1 E6:1 G5:1 B5:1 E6:1 B5:1 E6:4`,
      arp: bars('x_x_x_x_x_x_x_x_', 'x_x_x_x_x_x_x_x_', 'x___x___x___x___', 'x___x___x___x___'),
      bass: '1_1_1_1_1_1_1_1_',
      kick: bars('k...k...k...k...', 'k...k...k...k...', 'k...k...k...k...', 'k.k.k.k.k.k.k.k.'),
      snare: bars(REST, REST, 's...s...s...s...', 's.s.s.s.ssssssss'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
  },
  order: ['intro', 'A', 'A2', 'B', 'B2', 'A', 'calm', 'lift', 'A', 'A2', 'B', 'B2'],
};

// The second tune of every theme, in the manner of the music of 90s demos, cracktros
// and key generators: E minor and fast, a saw lead that runs up and down broken chords,
// a galloping octave bass, a kick on every beat and the chords as one buzzing arpeggio.
const DEMO = {
  bpm: 150,
  key: 'E minor',
  sound: {
    level: 1,
    leadWaves: ['sawtooth'],
    leadLp: 2600, leadVol: 0.05, vibCents: 20, vibRate: 6.5, porta: 0.028,
    // root, third, fifth, octave, fifty notes a second
    arpWave: 'square', arpLp: 2000, arpVol: 0.03, arpHz: 50, arpShape: [0, 1, 2, 3], arpSus: 0.5,
    bassWave: 'square', bassLp: 850, bassVol: 0.038,
    kickVol: 0.115, kickF: 440, kickLow: 52,
    snareF: 2100, snareVol: 0.2, snareLen: 0.1, hatF: 7000, hatVol: 0.045,
    echo: 0.32, echoFb: 0.4,
  },
  patterns: {
    // The buzzing chord and a kick, the bass gallops in, a run up the dominant.
    intro: {
      ch: 'Em Em Em Em C C D B',
      lead: `-:16 | -:16 | -:16 |
             D5:1 F#5:1 A5:1 D6:1 F#5:1 A5:1 D6:1 F#6:1 B5:1 D#6:1 F#6:1 D#6:1 B5 D#6`,
      arp: bars('x_______x_______', 'x_______x_______', 'x___x___x___x___', 'x___x___x_x_x_x_'),
      bass: bars(REST, REST, '1181118111811181', '1181118111811181'),
      kick: bars('k.......k.......', 'k...k...k...k...', 'k...k...k...k...', 'k...k...k...k...'),
      snare: bars(REST, REST, REST, '....s.......ssss'),
      hat: bars(REST, '..h...h...h...h.', '..h...h...h...h.', '..h...h...h...h.'),
    },
    // Main theme: one long note and two quick ones, stepping down the chord.
    A: {
      ch: 'Em Em C C G G D D',
      lead: `E6 B5:1 E6:1 D6 B5:1 D6:1 B5 G5:1 B5:1 A5 G5 |
             E6 C6:1 E6:1 D6 C6:1 D6:1 C6 G5:1 C6:1 E6:4 |
             D6 B5:1 D6:1 B5 G5:1 B5:1 G5 D5:1 G5:1 B5 D6 |
             F#5:3 A5:3 D6 F#6:4 - B5:1 D6:1`,
      arp: '..x_..x_..x_..x_',
      bass: '1181118111811181',
      kick: 'k...k...k...k...',
      snare: '....s.......s...',
      hat: '..H...H...H...H.',
    },
    // The theme again, up to its top note and home.
    A2: {
      ch: 'Em Em C C D D Em Em',
      lead: `E6 B5:1 E6:1 D6 B5:1 D6:1 B5 G5:1 B5:1 A5 G5 |
             E6 C6:1 E6:1 D6 C6:1 D6:1 C6 E6 G6:4 |
             F#6 D6:1 F#6:1 E6 D6:1 E6:1 D6 A5:1 D6:1 F#5 A5 |
             G5 B5 E6:3 B5:3 E6:4 -`,
      arp: '..x_..x_..x_..x_',
      bass: '1181118111811181',
      kick: 'k...k...k...k...',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s.......s.ss'),
      hat: '..H...H...H...H.',
    },
    // Second theme: long notes that sing over a held chord and a broken beat.
    B: {
      ch: 'C C D D Bm Bm Em Em',
      lead: `G5:6 E5 G5 C6 E6:4 | F#6:6 D6 A5 D6 F#6 E6 |
             D6:6 B5 F#5 B5 D6 F#6 | E6:8 B5 G5 B5 E6`,
      arp: 'x_______x_______',
      bass: '1__1__1_1__1__8_',
      kick: 'k.....k...k.....',
      snare: '....s.......s...',
      hat: 'h.h.h.h.h.h.h.h.',
    },
    B2: {
      ch: 'C C D D Em Em B B',
      lead: `G5:6 E5 G5 C6 E6:4 | F#6:4 E6 D6 A5 D6 E6 F#6 |
             G6:3 F#6:3 E6 B5 E6 G5 B5 |
             F#5:1 B5:1 D#6:1 F#6:1 F#5:1 B5:1 D#6:1 F#6:1 B5:1 D#6:1 F#6:1 D#6:1 F#6:4`,
      arp: 'x_______x_______',
      bass: '1__1__1_1__1__8_',
      kick: 'k.....k...k.....',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s...s.s.ssss'),
      hat: 'h.h.h.h.h.h.h.h.',
    },
    // The solo: sixteenths up and down each chord, the chords stepping down to the dominant.
    C: {
      ch: 'Em Em D D C C B B',
      lead: `E5:1 G5:1 B5:1 E6:1 B5:1 G5:1 B5:1 E6:1 G6:1 E6:1 B5:1 E6:1 B5:1 G5:1 B5:1 G5:1 |
             D5:1 F#5:1 A5:1 D6:1 A5:1 F#5:1 A5:1 D6:1 F#6:1 D6:1 A5:1 D6:1 A5:1 F#5:1 A5:1 F#5:1 |
             C5:1 E5:1 G5:1 C6:1 G5:1 E5:1 G5:1 C6:1 E6:1 C6:1 G5:1 C6:1 G5:1 E5:1 G5:1 E5:1 |
             B4:1 D#5:1 F#5:1 B5:1 F#5:1 D#5:1 F#5:1 B5:1 D#6:1 B5:1 F#5:1 B5:1 D#6 F#6`,
      arp: 'x___x___x___x___',
      bass: '1181118111811181',
      kick: 'k...k...k...k...',
      snare: bars('....s.......s...', '....s.......s...', '....s.......s...', '....s...s.s.ssss'),
      hat: 'hhHhhhHhhhHhhhHh',
    },
    // Breakdown: the drums drop out, long notes ring in the echo.
    calm: {
      ch: 'C C D D Em Em Em Em',
      lead: 'E6:6 C6 G5:8 | F#5:6 A5 D6:8 | E6:4 B5:4 G5:8 | E5:4 G5:4 B5:6 -',
      arp: 'x_______x_______',
      bass: '1_______1_______',
      hat: bars(REST, REST, '..h...h...h...h.', '..h...h...h...h.'),
    },
    // The way back in: climbing eighths, a snare roll that doubles up.
    lift: {
      ch: 'C C C C D D B B',
      lead: `E5 G5 C6 G5 E5 G5 C6 G5 | G5 C6 E6 C6 G5 C6 E6 C6 | F#5 A5 D6 A5 F#5 A5 D6 F#6 |
             B5:1 D#6:1 F#6:1 D#6:1 B5:1 D#6:1 F#6:1 D#6:1 F#6:1 D#6:1 B5:1 D#6:1 F#6:4`,
      arp: bars('x_x_x_x_x_x_x_x_', 'x_x_x_x_x_x_x_x_', 'xxxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxxx'),
      bass: '1_1_1_1_1_1_1_1_',
      kick: bars('k...k...k...k...', 'k...k...k...k...', 'k...k...k...k...', 'k.k.k.k.k.k.k.k.'),
      snare: bars(REST, REST, 's...s...s...s...', 's.s.s.s.ssssssss'),
      hat: '..h...h...h...h.',
    },
  },
  order: ['intro', 'A', 'A2', 'B', 'B2', 'C', 'A', 'A2', 'calm', 'lift', 'C', 'A', 'A2'],
};

const DEGREE = { 1: 0, 3: 'third', 5: 7, 8: 12 };
// Thin pulses are quieter than a square at the same peak: even them out.
const WAVE_GAIN = { square: 1, pulse33: 1.25, pulse25: 1.5, triangle: 1.6, sawtooth: 1.6, toy: 1.3, sine: 1.4 };

function chordOf(token) {
  const m = /^([A-G])([#b]?)(m?)$/.exec(token);
  if (!m) return null;
  const pc = (SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return { pc, third: m[3] ? 3 : 4 };
}

// One row of a pattern as 64 characters, or null.
function rowOf(text, problems, what) {
  if (!text) return null;
  if (text.length === 64) return text;
  if (text.length === 16) return text + text + text + text;
  problems.push(`${what} has ${text.length} steps`);
  return null;
}

// Turns patterns + order into the list of half-bar chunks the player schedules.
function compile(def) {
  const sd = 15 / def.bpm; // seconds per sixteenth
  const s = Object.assign({}, def.sound);
  for (const k of ['leadVol', 'arpVol', 'bassVol', 'kickVol', 'snareVol', 'hatVol']) s[k] *= s.level;
  const problems = [];
  const count = def.order.length * 8;
  const chunks = [];
  for (let i = 0; i < count; i++) chunks.push({ n: i, lead: [], vib: false, arp: null, bass: [], kick: [], snare: [], hat: [] });
  const lead = []; // every lead note of the tune: { step, len, f }

  def.order.forEach((name, at) => {
    const pat = def.patterns[name];
    if (!pat) {
      problems.push('no pattern called ' + name);
      return;
    }
    const chords = pat.ch.trim().split(/\s+/).map(chordOf);
    if (chords.length !== 8 || chords.indexOf(null) >= 0) {
      problems.push(name + ': needs eight chords');
      return;
    }
    if (pat.lead) {
      const barList = pat.lead.split('|');
      if (barList.length !== 4) problems.push(`${name}: lead has ${barList.length} bars`);
      barList.forEach((bar, b) => {
        let pos = 0;
        for (const tok of bar.trim().split(/\s+/)) {
          const m = /^([A-G][#b]?\d|-|~)(?::(\d+))?$/.exec(tok);
          if (!m) {
            problems.push(`${name}: lead token "${tok}"`);
            continue;
          }
          const len = m[2] ? Number(m[2]) : 2;
          if (m[1] === '~') {
            if (lead.length) lead[lead.length - 1].len += len;
          } else if (m[1] !== '-') {
            lead.push({ step: at * 64 + b * 16 + pos, len, f: note(m[1]) });
          }
          pos += len;
        }
        if (pos !== 16) problems.push(`${name}: lead bar ${b + 1} has ${pos} steps`);
      });
    }
    const bass = rowOf(pat.bass, problems, name + ': bass');
    const arp = rowOf(pat.arp, problems, name + ': arp');
    const kick = rowOf(pat.kick, problems, name + ': kick');
    const snare = rowOf(pat.snare, problems, name + ': snare');
    const hat = rowOf(pat.hat, problems, name + ': hat');
    for (let h = 0; h < 8; h++) {
      const c = chunks[at * 8 + h];
      const chord = chords[h];
      const from = h * 8;
      // how long the thing that starts at step i of this half bar lasts
      const run = (row, i, hold) => {
        let len = 1;
        while (i + len < 8 && row[from + i + len] === hold) len++;
        return len;
      };
      for (let i = 0; i < 8; i++) {
        if (bass && DEGREE[bass[from + i]] !== undefined) {
          const semi = DEGREE[bass[from + i]];
          // G2..F#3: low enough to be a bass, high enough for a tablet's speaker
          const root = (chord.pc >= 7 ? 36 : 48) + chord.pc;
          c.bass.push({ t: i * sd, d: run(bass, i, '_') * sd * 0.88, f: hz(root + (semi === 'third' ? chord.third : semi)) });
        }
        if (arp && arp[from + i] === 'x') {
          if (!c.arp) {
            const root = (chord.pc <= 6 ? 60 : 48) + chord.pc; // G3..F#4
            const tones = [0, chord.third, 7, 12];
            c.arp = { gates: [], f: s.arpShape.map((k) => hz(root + tones[k])) };
          }
          c.arp.gates.push({ t: i * sd, d: run(arp, i, '_') * sd });
        }
        if (kick && kick[from + i] === 'k') c.kick.push({ t: i * sd, v: s.kickVol });
        const sn = snare ? snare[from + i] : '.';
        if (sn === 's' || sn === 'S') {
          c.snare.push({ t: i * sd, d: Math.min(s.snareLen, run(snare, i, '.') * sd), v: s.snareVol * (sn === 'S' ? 1.3 : 1) });
        }
        const hh = hat ? hat[from + i] : '.';
        if (hh === 'h') c.hat.push({ t: i * sd, d: 0.03, v: s.hatVol });
        if (hh === 'H') c.hat.push({ t: i * sd, d: 0.07, v: s.hatVol * 1.4 });
      }
    }
  });

  for (let i = 0; i < lead.length; i++) {
    const n = lead[i];
    const prev = i > 0 ? lead[i - 1] : null;
    const c = chunks[Math.floor(n.step / 8)];
    if (!c) continue;
    const d = n.len * sd * 0.94;
    // a note that follows straight on slides in from the one before
    const slide = prev && prev.step + prev.len === n.step && prev.f !== n.f;
    c.lead.push({ t: (n.step % 8) * sd, d, f: n.f, from: slide ? prev.f : 0 });
    if (d >= 0.3) c.vib = true;
  }

  const offs = new Float64Array(count);
  for (let i = 0; i < count; i++) offs[i] = i * 8 * sd;
  return {
    steps: chunks,
    offs,
    len: count * 8 * sd,
    sd,
    sound: s,
    arpStep: s.arpHz ? 1 / s.arpHz : sd / s.arpPerStep,
    info: {
      bpm: def.bpm,
      key: def.key,
      order: def.order.slice(),
      patterns: Object.keys(def.patterns).length,
      seconds: count * 8 * sd,
      problems,
    },
  };
}

const TUNES = { city: compile(CITY), animals: compile(ANIMALS), ninja: compile(NINJA), demo: compile(DEMO) };
const hasTune = (id) => Object.prototype.hasOwnProperty.call(TUNES, id);
// What plays for a requested tune: the theme's own tune and the demo tune take turns,
// each played once through. Asked for by itself (the test page), the demo tune loops.
const SECOND = 'demo';
const playlistOf = (id) => (id === SECOND ? [id] : [id, SECOND]);

// The band of one running tune: a filter per instrument and the echo behind the lead.
// All of it lives as long as the tune plays; the notes come and go through it.
function setupBand(g, bus, tune) {
  const ctx = g.ctx;
  const s = tune.sound;
  const nodes = [];
  const filter = (type, f, q) => {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(bus);
    nodes.push(n);
    return n;
  };
  const lead = filter('lowpass', s.leadLp, 0.6);
  const arp = filter('lowpass', s.arpLp, 0.6);
  const bass = filter('lowpass', s.bassLp, 0.7);
  const snare = filter('bandpass', s.snareF, 0.8);
  const hat = filter('highpass', s.hatF, 0.7);
  // Echo: a dotted eighth behind the lead, each repeat duller and softer.
  const send = ctx.createGain();
  const delay = ctx.createDelay(1);
  const damp = filter('lowpass', 1700, 0.5);
  const again = ctx.createGain();
  send.gain.value = s.echo;
  delay.delayTime.value = 3 * tune.sd;
  again.gain.value = s.echoFb;
  lead.connect(send);
  send.connect(delay);
  delay.connect(damp);
  damp.connect(again);
  again.connect(delay);
  nodes.push(send, delay, again);
  const ins = { sound: s, arpStep: tune.arpStep, lead, arp, bass, snare, hat, kick: bus, nodes, live: new Set(), lfo: null };
  // One vibrato wobble for the whole tune; each long lead note takes its share of it.
  const lfo = ctx.createOscillator();
  lfo.frequency.value = s.vibRate;
  track(g, lfo, [lfo]);
  const cleanup = lfo.onended;
  ins.live.add(lfo);
  lfo.onended = () => {
    ins.live.delete(lfo);
    cleanup();
  };
  lfo.start();
  ins.lfo = lfo;
  return ins;
}

function setWave(g, osc, name) {
  if (Object.prototype.hasOwnProperty.call(WAVES, name)) osc.setPeriodicWave(customWave(g, name));
  else osc.type = name;
}

// Starts a source of the band and keeps it on the band's list until it has ended,
// so that stopping the tune can stop what is still scheduled.
function bandStart(g, ins, src, nodes, t0, t1, offset) {
  track(g, src, nodes);
  const cleanup = src.onended;
  if (g.live > g.liveMax) g.liveMax = g.live;
  ins.live.add(src);
  src.onended = () => {
    ins.live.delete(src);
    cleanup();
  };
  if (offset === undefined) src.start(t0);
  else src.start(t0, offset);
  src.stop(t1);
}

// Lead: one pulse oscillator for the half bar. Notes that follow on slide into each
// other; long notes get a vibrato that comes in late.
function bandLead(g, ins, t, c) {
  const ctx = g.ctx;
  const s = ins.sound;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const nodes = [osc, amp];
  const wave = s.leadWaves[c.n % s.leadWaves.length];
  const vol = s.leadVol * (WAVE_GAIN[wave] || 1);
  setWave(g, osc, wave);
  osc.frequency.value = c.lead[0].f;
  amp.gain.value = 0;
  let wob = null;
  if (c.vib) {
    wob = ctx.createGain();
    wob.gain.value = 0;
    ins.lfo.connect(wob);
    wob.connect(osc.detune);
    // when the notes have ended the wobble lets go of its share again
    nodes.push(wob, { disconnect: () => ins.lfo.disconnect(wob) });
  }
  let end = 0;
  for (let i = 0; i < c.lead.length; i++) {
    const n = c.lead[i];
    const t0 = t + n.t;
    const t1 = t0 + n.d;
    if (n.from) {
      osc.frequency.setValueAtTime(n.from, t0);
      osc.frequency.exponentialRampToValueAtTime(n.f, t0 + Math.min(s.porta, n.d * 0.4));
    } else {
      osc.frequency.setValueAtTime(n.f, t0);
    }
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.008, n.d * 0.2));
    amp.gain.linearRampToValueAtTime(vol * 0.7, t0 + Math.min(0.12, n.d * 0.5));
    amp.gain.setValueAtTime(vol * 0.7, t1 - Math.min(0.03, n.d * 0.25));
    amp.gain.linearRampToValueAtTime(0, t1);
    if (wob && n.d >= 0.3) {
      wob.gain.setValueAtTime(0, t0);
      wob.gain.linearRampToValueAtTime(s.vibCents, t0 + 0.22);
      wob.gain.setValueAtTime(0, t1);
    }
    end = t1;
  }
  osc.connect(amp);
  amp.connect(ins.lead);
  bandStart(g, ins, osc, nodes, t + c.lead[0].t, end + 0.02);
}

// Chord: one oscillator hopping through the chord's notes much faster than anyone
// can play; the gates give it its rhythm.
function bandArp(g, ins, t, c) {
  const ctx = g.ctx;
  const s = ins.sound;
  const a = c.arp;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const vol = s.arpVol * (WAVE_GAIN[s.arpWave] || 1);
  setWave(g, osc, s.arpWave);
  osc.frequency.value = a.f[0];
  amp.gain.value = 0;
  const last = a.gates[a.gates.length - 1];
  const end = last.t + last.d;
  for (let i = 0; i < a.gates.length; i++) {
    const t0 = t + a.gates[i].t;
    const t1 = t0 + a.gates[i].d;
    // every stroke starts again from the bottom of the chord
    for (let k = 0, x = 0; x < a.gates[i].d - 0.001; k++, x += ins.arpStep) {
      osc.frequency.setValueAtTime(a.f[k % a.f.length], t0 + x);
    }
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    amp.gain.linearRampToValueAtTime(vol * s.arpSus, t0 + Math.min(0.14, a.gates[i].d * 0.6));
    amp.gain.setValueAtTime(vol * s.arpSus, t1 - 0.012);
    amp.gain.linearRampToValueAtTime(0, t1);
  }
  osc.connect(amp);
  amp.connect(ins.arp);
  bandStart(g, ins, osc, [osc, amp], t + a.gates[0].t, t + end + 0.02);
}

function bandBass(g, ins, t, c) {
  const ctx = g.ctx;
  const s = ins.sound;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  const vol = s.bassVol * (WAVE_GAIN[s.bassWave] || 1);
  setWave(g, osc, s.bassWave);
  osc.frequency.value = c.bass[0].f;
  amp.gain.value = 0;
  let end = 0;
  for (let i = 0; i < c.bass.length; i++) {
    const n = c.bass[i];
    const t0 = t + n.t;
    const t1 = t0 + n.d;
    osc.frequency.setValueAtTime(n.f, t0);
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(vol, t0 + 0.006);
    amp.gain.linearRampToValueAtTime(vol * 0.75, t0 + Math.min(0.08, n.d * 0.5));
    amp.gain.setValueAtTime(vol * 0.75, t1 - 0.02);
    amp.gain.linearRampToValueAtTime(0, t1);
    end = t1;
  }
  osc.connect(amp);
  amp.connect(ins.bass);
  bandStart(g, ins, osc, [osc, amp], t + c.bass[0].t, end + 0.02);
}

// Kick: a sine that drops from a knock to a thump, once per hit.
function bandKick(g, ins, t, c) {
  const ctx = g.ctx;
  const s = ins.sound;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.frequency.value = s.kickF;
  amp.gain.value = 0;
  let end = 0;
  for (let i = 0; i < c.kick.length; i++) {
    const t0 = t + c.kick[i].t;
    const v = c.kick[i].v;
    osc.frequency.setValueAtTime(s.kickF, t0);
    osc.frequency.exponentialRampToValueAtTime(s.kickLow, t0 + 0.08);
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(v, t0 + 0.003);
    amp.gain.linearRampToValueAtTime(v * 0.35, t0 + 0.06);
    amp.gain.linearRampToValueAtTime(0, t0 + 0.13);
    end = t0 + 0.13;
  }
  osc.connect(amp);
  amp.connect(ins.kick);
  bandStart(g, ins, osc, [osc, amp], t + c.kick[0].t, end + 0.02);
}

// Snare and hat: one noise source, a loudness contour for each on its own filter.
function bandNoise(g, ins, t, c) {
  const ctx = g.ctx;
  const src = ctx.createBufferSource();
  const nodes = [src];
  src.buffer = noiseBuffer(g);
  src.loop = true;
  let start = Infinity;
  let end = 0;
  if (c.snare.length) {
    const amp = ctx.createGain();
    amp.gain.value = 0;
    for (let i = 0; i < c.snare.length; i++) {
      const h = c.snare[i];
      const t0 = t + h.t;
      amp.gain.setValueAtTime(0, t0);
      amp.gain.linearRampToValueAtTime(h.v, t0 + 0.002);
      amp.gain.linearRampToValueAtTime(h.v * 0.3, t0 + h.d * 0.4);
      amp.gain.linearRampToValueAtTime(0, t0 + h.d);
      start = Math.min(start, t0);
      end = Math.max(end, t0 + h.d);
    }
    src.connect(amp);
    amp.connect(ins.snare);
    nodes.push(amp);
  }
  if (c.hat.length) {
    const amp = ctx.createGain();
    amp.gain.value = 0;
    for (let i = 0; i < c.hat.length; i++) {
      const h = c.hat[i];
      const t0 = t + h.t;
      amp.gain.setValueAtTime(0, t0);
      amp.gain.linearRampToValueAtTime(h.v, t0 + 0.001);
      amp.gain.linearRampToValueAtTime(0, t0 + h.d);
      start = Math.min(start, t0);
      end = Math.max(end, t0 + h.d);
    }
    src.connect(amp);
    amp.connect(ins.hat);
    nodes.push(amp);
  }
  bandStart(g, ins, src, nodes, start, end + 0.02, Math.random() * 0.5);
}

// A player is one running tune with its own fade bus. It starts at the top of the
// order list; the test page can start it at another pattern. A tune that takes over
// from the one before it (fadeIn 0) starts at full level: its first note is on the beat.
function makePlayer(g, id, startAt, pattern, fadeIn = FADE_IN) {
  const tune = TUNES[id];
  const bus = g.ctx.createGain();
  bus.gain.value = fadeIn > 0 ? 0 : 1;
  if (fadeIn > 0) {
    bus.gain.setValueAtTime(0, startAt);
    bus.gain.linearRampToValueAtTime(1, startAt + fadeIn);
  }
  // The fade-out has a gain of its own, so that stopping never has to cut into a
  // fade-in that is still under way.
  const out = g.ctx.createGain();
  out.gain.value = 1;
  bus.connect(out);
  out.connect(g.music);
  const idx = pattern > 0 ? (Math.floor(pattern) * 8) % tune.steps.length : 0;
  return { id, tune, bus, out, ins: setupBand(g, bus, tune), loopStart: startAt - tune.offs[idx], idx };
}

const stepTime = (p) => p.loopStart + p.tune.offs[p.idx];

// Schedules the next half bar of the tune, starting at time t. True when that was the
// last one: the tune starts again, or the next one takes over, at stepTime(p).
function playStep(g, p, t) {
  const c = p.tune.steps[p.idx];
  const ins = p.ins;
  const only = p.only; // dev: one instrument by itself, to measure the mix
  if (c.lead.length && (!only || only === 'lead')) bandLead(g, ins, t, c);
  if (c.arp && (!only || only === 'arp')) bandArp(g, ins, t, c);
  if (c.bass.length && (!only || only === 'bass')) bandBass(g, ins, t, c);
  if (c.kick.length && (!only || only === 'kick')) bandKick(g, ins, t, c);
  if ((c.snare.length || c.hat.length) && (!only || only === 'noise')) bandNoise(g, ins, t, c);
  p.idx++;
  if (p.idx < p.tune.steps.length) return false;
  p.idx = 0;
  p.loopStart += p.tune.len;
  return true;
}

// Fades a tune out and ends everything that is still scheduled for it once it is
// silent. No click, nothing left running.
function fadeOutPlayer(p, at) {
  p.out.gain.setValueAtTime(1, at);
  p.out.gain.linearRampToValueAtTime(0, at + FADE_OUT);
  for (const src of Array.from(p.ins.live)) {
    try {
      src.stop(at + FADE_OUT + 0.03);
    } catch (e) {
      // it ends by itself then
    }
  }
}

// Takes a silent player out of the graph, with whatever of it still runs (its vibrato).
function unplugPlayer(p) {
  try {
    for (const src of Array.from(p.ins.live)) src.stop();
    p.out.disconnect();
    p.bus.disconnect();
    for (const n of p.ins.nodes) n.disconnect();
  } catch (e) {
    // already gone
  }
}

// ---------------------------------------------------------------- state

let graph = null; // built on the first unlock()
let unlocked = false;
let sfxOn = true;
let musicOn = true;
let wantTune = null; // last requested tune id, kept while music is off or locked
let turn = 0; // whose turn it is in the playlist of that tune
let player = null;
let tails = []; // tunes that have handed over: nothing but their echo, dying away
let timer = null;
let queuedAsleep = 0; // effects accepted while the context was not running yet
let sfxTheme = 'city'; // which voices the effects use; independent of the music
const VOICES = ['city', 'animals', 'ninja'];
const voicesOf = (id) => (VOICES.indexOf(id) >= 0 ? id : 'city');
let firstPattern = 0; // dev only: where in its order list a tune starts
const lastSfx = {}; // name:type:step -> context time of the last trigger

const isHidden = () => hasDocument && document.visibilityState === 'hidden';

function wake() {
  if (!graph || isHidden()) return;
  const ctx = graph.ctx;
  if (ctx.state !== 'running' && ctx.state !== 'closed') {
    const p = ctx.resume();
    if (p && p.catch) p.catch(() => {});
  }
}

function sleep() {
  if (!graph) return;
  const ctx = graph.ctx;
  if (ctx.state === 'running') {
    const p = ctx.suspend();
    if (p && p.catch) p.catch(() => {});
  }
}

// The tune has played its last half bar: the next one of the playlist takes over on
// the beat, without a fade. The old band stays until its echo has died away.
function handOver(g, p) {
  const list = playlistOf(p.list);
  if (list.length < 2) return p;
  const at = stepTime(p);
  const id = list[(turn + 1) % list.length];
  const next = makePlayer(g, id, at, 0, 0);
  next.list = p.list;
  turn = (turn + 1) % list.length;
  p.doneAt = at + TAIL;
  tails.push(p);
  player = next;
  return next;
}

// Lookahead scheduler: every tick, schedule the steps that fall within AHEAD seconds.
function pump() {
  let p = player;
  if (!p || !graph) return;
  try {
    const now = graph.ctx.currentTime;
    while (tails.length && tails[0].doneAt < now) unplugPlayer(tails.shift());
    const due = stepTime(p);
    // After a long stall (janky frame, throttled timer) skip ahead instead of
    // firing a burst of late notes.
    if (due < now - 0.03) p.loopStart += now + 0.06 - due;
    for (let guard = 0; guard < 64; guard++) {
      const t = stepTime(p);
      if (t > now + AHEAD) break;
      if (playStep(graph, p, t)) p = handOver(graph, p);
    }
  } catch (e) {
    // never let a scheduling problem reach the game
  }
}

function startTimer() {
  if (timer === null && player && !isHidden()) timer = setInterval(pump, TICK_MS);
}

function stopTimer() {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function stopPlayer() {
  if (!player) return;
  // the echo of a tune that has just handed over goes with it
  const going = tails.concat(player);
  tails = [];
  player = null;
  stopTimer();
  for (const p of going) {
    try {
      fadeOutPlayer(p, graph.ctx.currentTime);
    } catch (e) {
      // fall through to the disconnect below
    }
  }
  setTimeout(() => going.forEach(unplugPlayer), (FADE_OUT + 0.15) * 1000);
}

// Brings the playing tune in line with what was asked for. Music that starts (again)
// starts with the tune whose turn it is, from the top.
function syncMusic() {
  if (!graph || !unlocked) return;
  const target = musicOn ? wantTune : null;
  if (player && player.list !== target) stopPlayer();
  if (target && !player) {
    try {
      const list = playlistOf(target);
      player = makePlayer(graph, list[turn % list.length], graph.ctx.currentTime + 0.06, firstPattern);
      player.list = target;
    } catch (e) {
      player = null;
    }
    pump();
  }
  startTimer();
}

// ---------------------------------------------------------------- offline rendering (dev only)

// events: [{ t, sfx, opts, theme }], [{ t, siren: type, dur }] and/or
// [{ t, music, from, dur, once, follows }]. Resolves with an AudioBuffer. Without theme
// an effect uses the voices chosen with setTheme(); a siren without dur runs until it
// stops by itself; a tune starts at pattern number `from` of its order list and plays on
// unless dur stops it or `once` lets it end after its last pattern. `follows` starts it
// without a fade-in, as a tune that takes over from the one before it (dev/play.mjs).
function render(seconds, events) {
  if (!OAC) return Promise.reject(new Error('OfflineAudioContext is not available'));
  const rate = 44100;
  const ctx = new OAC(1, Math.ceil(rate * seconds), rate);
  const g = buildGraph(ctx);
  const sirenActs = []; // starts and stops, played back in time order below
  for (const ev of events) {
    const t = (ev.t || 0) + 0.01;
    if (ev.sfx && Object.prototype.hasOwnProperty.call(SFX, ev.sfx)) {
      SFX[ev.sfx](g, t, ev.opts || {}, ev.theme ? voicesOf(ev.theme) : sfxTheme);
    }
    if (ev.siren !== undefined && SIRENS[ev.siren]) {
      const run = { type: ev.siren, v: null };
      sirenActs.push({ at: t, run, start: true });
      if (ev.dur) sirenActs.push({ at: t + ev.dur, run, start: false });
    }
    if (ev.music) {
      // With dur the tune is stopped the way the game stops it: whatever was
      // scheduled ahead by then is faded out and ended.
      const p = makePlayer(g, hasTune(ev.music) ? ev.music : 'city', t, ev.from, ev.follows ? 0 : FADE_IN);
      p.only = ev.only || null; // 'lead' | 'arp' | 'bass' | 'kick' | 'noise'
      const until = ev.dur ? Math.min(seconds, t + ev.dur + AHEAD) : seconds;
      while (stepTime(p) < until) {
        if (playStep(g, p, stepTime(p)) && ev.once) break;
      }
      if (ev.dur) fadeOutPlayer(p, t + ev.dur);
    }
  }
  sirenActs.sort((a, b) => a.at - b.at);
  for (const act of sirenActs) {
    if (act.start) act.run.v = startSiren(g, act.run.type, act.at);
    else if (act.run.v) stopSiren(g, act.run.v, act.at, false);
  }
  return ctx.startRendering();
}

// ---------------------------------------------------------------- public API

export const audio = {
  unlock() {
    try {
      if (!AC) return;
      if (!graph) graph = buildGraph(new AC({ latencyHint: 'interactive' }));
      unlocked = true;
      if (isHidden()) sleep();
      else wake();
      syncMusic();
    } catch (e) {
      // no sound, but the game goes on
    }
  },

  setSfx(on) {
    sfxOn = !!on;
    if (!sfxOn) audio.sirensOff();
  },

  setMusic(on) {
    musicOn = !!on;
    try {
      syncMusic();
    } catch (e) {
      // ignore
    }
  },

  // Voices for the effects only; the tune is chosen with music().
  setTheme(themeId) {
    const next = voicesOf(themeId);
    if (next !== sfxTheme) audio.sirensOff();
    sfxTheme = next;
  },

  // Quiet looping siren for a driving emergency vehicle. Returns the function that
  // stops it (short fade; calling it twice is fine). Starts nothing, and still returns
  // a function, for kinds without a siren, with effects off or before unlock().
  siren(type) {
    const nothing = () => {};
    try {
      if (!sfxOn || !graph || !unlocked || isHidden() || sfxTheme !== 'city') return nothing;
      if (typeof type !== 'number' || !Object.prototype.hasOwnProperty.call(SIRENS, type)) return nothing;
      const g = graph;
      if (g.ctx.state !== 'running') wake();
      if (g.live > MAX_LIVE || g.sirens.size >= SIREN_LIMIT) return nothing;
      const v = startSiren(g, type, g.ctx.currentTime + 0.005);
      return () => {
        try {
          stopSiren(g, v, g.ctx.currentTime, false);
        } catch (e) {
          // ignore
        }
      };
    } catch (e) {
      return nothing;
    }
  },

  sirensOff() {
    try {
      if (graph) stopAllSirens(graph, false);
    } catch (e) {
      // ignore
    }
  },

  sfx(name, opts) {
    try {
      if (!sfxOn || !graph || !unlocked || isHidden()) return;
      if (!Object.prototype.hasOwnProperty.call(SFX, name)) return;
      const ctx = graph.ctx;
      if (ctx.state === 'running') {
        queuedAsleep = 0;
      } else {
        // The context may still be waking up from unlock(): let a couple of
        // effects through, but do not pile up a burst for later.
        wake();
        if (++queuedAsleep > 2) return;
      }
      if (graph.live > MAX_LIVE) return;
      const now = ctx.currentTime;
      // Two vehicles can fill the same seat number at the same moment: only the very
      // same event (name, kind and seat) counts as a duplicate.
      const o = opts || {};
      const key = name + ':' + (o.type === undefined ? '' : o.type) + ':' + (o.step === undefined ? '' : o.step);
      if (lastSfx[key] !== undefined && now >= lastSfx[key] && now - lastSfx[key] < 0.03) return;
      lastSfx[key] = now;
      SFX[name](graph, now + 0.005, o, sfxTheme);
    } catch (e) {
      // ignore
    }
  },

  music(themeId) {
    try {
      const before = wantTune;
      if (themeId === null || themeId === undefined || themeId === false) wantTune = null;
      else wantTune = hasTune(themeId) ? themeId : 'city';
      // another theme starts with its own tune
      if (wantTune !== before) turn = 0;
      syncMusic();
    } catch (e) {
      // ignore
    }
  },

  // For dev/audio-test.html only; the game does not need this.
  _debug: {
    get ctx() {
      return graph ? graph.ctx : null;
    },
    get output() {
      return graph ? graph.out : null;
    },
    get live() {
      return graph ? graph.live : 0;
    },
    get playing() {
      return player ? player.id : null;
    },
    get theme() {
      return sfxTheme;
    },
    get sirens() {
      return graph ? graph.sirens.size : 0;
    },
    sfxNames: Object.keys(SFX),
    tuneNames: Object.keys(TUNES),
    tuneLength: (id) => (hasTune(id) ? TUNES[id].len : 0),
    tuneInfo: (id) => (hasTune(id) ? TUNES[id].info : null),
    // the most sources alive at once since the last reset, counted when music starts one
    get liveMax() {
      return graph ? graph.liveMax : 0;
    },
    resetLiveMax() {
      if (graph) graph.liveMax = graph.live;
    },
    // where in its order list the next tune starts (0 = from the top, as in the game)
    startAtPattern(n) {
      firstPattern = n > 0 ? Math.floor(n) : 0;
    },
    render,
  },
};

// ---------------------------------------------------------------- page lifecycle

if (hasDocument && document.addEventListener) {
  // A tablet in a pocket must be silent: freeze the context while hidden.
  document.addEventListener('visibilitychange', () => {
    try {
      if (isHidden()) {
        stopTimer();
        // the clock is about to freeze: cut the sirens now, a fade would wait for it
        if (graph) stopAllSirens(graph, true);
        sleep();
      } else if (unlocked) {
        wake();
        startTimer();
      }
    } catch (e) {
      // ignore
    }
  });
}

if (hasWindow && window.addEventListener) {
  window.addEventListener('pagehide', () => {
    try {
      stopTimer();
      if (graph) stopAllSirens(graph, true);
      sleep();
    } catch (e) {
      // ignore
    }
  });
  window.addEventListener('pageshow', () => {
    try {
      if (unlocked && !isHidden()) {
        wake();
        startTimer();
      }
    } catch (e) {
      // ignore
    }
  });
  // Once the game has unlocked audio, any later touch also wakes a context
  // that the browser put to sleep (phone call, long pause, failed resume).
  const nudge = () => {
    if (unlocked) wake();
  };
  window.addEventListener('pointerdown', nudge, { capture: true, passive: true });
  window.addEventListener('keydown', nudge, { capture: true, passive: true });
}
