// Instappen! sound module.
// Everything is synthesized with the Web Audio API: no audio files, no libraries.
//
//   audio.unlock()          call from a user gesture; creates/resumes the AudioContext
//   audio.setSfx(on)        effects on/off
//   audio.setMusic(on)      music on/off (the last requested tune resumes when turned on)
//   audio.sfx(name, opts)   one-shot effect, e.g. audio.sfx('board', { step: 3 })
//   audio.music(themeId)    'city' | 'animals' | null
//
// Every method is safe before unlock() and when Web Audio is missing (it does nothing).
//
// Signal path:  voices -> sfx bus  \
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
const MAX_LIVE = 40; // live sound sources before new effects are dropped
const FLOOR = 0.0008; // "silence" for exponential decays

// ---------------------------------------------------------------- graph

function buildGraph(ctx) {
  const g = { ctx, live: 0, noiseBuf: null };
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
  osc.frequency.setValueAtTime(o.rate, o.t);
  if (o.rate2) osc.frequency.linearRampToValueAtTime(o.rate2, o.t + o.dur);
  depth.gain.value = o.depth;
  osc.connect(depth);
  depth.connect(param);
  voice(g, osc, [osc, depth].concat(o.also || []), o.t, o.t + o.dur + 0.04);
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

// ---------------------------------------------------------------- effects

// Rubbery pitch curve for 'bump': starts high and wobbles down to rest.
const BOING = (() => {
  const n = 64;
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    curve[i] = 165 + 120 * Math.exp(-4.5 * x) * Math.cos(2 * Math.PI * 4.5 * x);
  }
  return curve;
})();

// Each effect: (g, t, opts) -> schedules its voices on g.sfx starting at time t.
const SFX = {
  // UI button: tiny soft pop.
  tap(g, t) {
    tone(g, g.sfx, { t, dur: 0.07, f: 880, f2: 520, bend: 0.045, vol: 0.24, a: 0.002 });
  },

  // Vehicle starts driving: short engine rev sliding up, plus a whoosh.
  go(g, t) {
    tone(g, g.sfx, {
      t, dur: 0.3, type: 'square', f: 95, f2: 310, bend: 0.26, vol: 0.15, a: 0.02, hold: true, r: 0.1,
      fx: { type: 'lowpass', f: 700, f2: 1900, q: 0.7 },
    });
    noise(g, g.sfx, { t: t + 0.05, dur: 0.27, vol: 0.1, a: 0.1, fx: { type: 'bandpass', f: 700, f2: 2600, q: 0.9 } });
  },

  // Vehicle is blocked: soft bonk with a rubbery wobble after it.
  bump(g, t) {
    tone(g, g.sfx, { t, dur: 0.09, f: 210, f2: 95, vol: 0.2, a: 0.003 });
    // Linear fade instead of a pluck, so the wobble stays audible to the end.
    tone(g, g.sfx, { t, dur: 0.34, type: 'triangle', curve: BOING, vol: 0.22, a: 0.004, hold: true, r: 0.3 });
  },

  // Vehicle arrives in a bay: small thud, then a tick.
  park(g, t) {
    tone(g, g.sfx, { t, dur: 0.14, type: 'triangle', f: 175, f2: 78, bend: 0.08, vol: 0.34, a: 0.003 });
    noise(g, g.sfx, { t: t + 0.08, dur: 0.035, vol: 0.16, a: 0.001, fx: { type: 'bandpass', f: 3200, q: 1.5 } });
  },

  // A figure hops in: very short pluck, one pentatonic step higher per seat.
  board(g, t, opts) {
    tone(g, g.sfx, { t, dur: 0.12, type: 'triangle', f: pentaHz(stepOf(opts, 9)), vol: 0.16, a: 0.003 });
  },

  // Full vehicle drives away: toot-TOOT, then a whoosh.
  depart(g, t) {
    const horn = { type: 'lowpass', f: 1300, q: 0.7 };
    tone(g, g.sfx, { t, dur: 0.1, type: 'square', f: note('G4'), vol: 0.1, hold: true, a: 0.008, fx: horn });
    tone(g, g.sfx, { t, dur: 0.1, type: 'square', f: note('B4'), vol: 0.1, hold: true, a: 0.008, fx: horn });
    tone(g, g.sfx, { t: t + 0.13, dur: 0.2, type: 'square', f: note('C5'), vol: 0.1, hold: true, a: 0.008, r: 0.06, fx: horn });
    tone(g, g.sfx, { t: t + 0.13, dur: 0.2, type: 'square', f: note('E5'), vol: 0.1, hold: true, a: 0.008, r: 0.06, fx: horn });
    noise(g, g.sfx, { t: t + 0.22, dur: 0.4, vol: 0.13, a: 0.15, fx: { type: 'bandpass', f: 500, f2: 2800, q: 0.8 } });
  },

  // All bays occupied: soft low "uh-uh".
  full(g, t) {
    tone(g, g.sfx, { t, dur: 0.1, type: 'triangle', f: 330, f2: 311, vol: 0.21, hold: true, a: 0.01, r: 0.04 });
    tone(g, g.sfx, { t: t + 0.16, dur: 0.15, type: 'triangle', f: 262, f2: 240, vol: 0.21, hold: true, a: 0.01, r: 0.07 });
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

  // Lift booster: rising whoosh with a rotor flutter.
  lift(g, t) {
    const flutter = g.ctx.createGain();
    flutter.gain.value = 0.62;
    flutter.connect(g.sfx);
    wobble(g, flutter.gain, { t, dur: 0.64, rate: 13, rate2: 21, depth: 0.38, also: [flutter] });
    noise(g, flutter, { t, dur: 0.62, vol: 0.34, a: 0.28, fx: { type: 'bandpass', f: 350, f2: 1900, q: 1.1 } });
    tone(g, flutter, { t, dur: 0.62, type: 'triangle', f: 190, f2: 520, vol: 0.2, hold: true, a: 0.2, r: 0.22 });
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

// ---------------------------------------------------------------- music

// Note data. One token per grid step ('.' is a rest), '|' only separates bars for reading.
// The grid has two steps per beat; a track with every: 2 has one token per beat.

const CITY = {
  bpm: 112,
  beats: 4,
  swing: 0.57, // off-beat eighths land a little late: bouncy
  transpose: 0,
  chords: { C: ['E4', 'G4'], Am: ['E4', 'A4'], F: ['F4', 'A4'], G: ['D4', 'G4'] },
  tracks: [
    // Melody, A A B A.
    { ins: 'lead', vol: 0.1, off: 0.85, max: 2, notes: `
      G4 C5 E5 .  G5 .  E5 .  | A5 .  G5 E5 .  C5 .  .  | F5 .  A5 .  G5 F5 E5 .  | D5 .  G4 .  B4 D5 .  .  |
      G4 C5 E5 .  G5 .  E5 .  | A5 .  G5 E5 .  C5 .  .  | F5 .  A5 F5 D5 .  B4 .  | C5 .  .  G4 C5 .  .  .  |
      A4 .  C5 .  F5 .  C5 .  | G4 .  C5 .  E5 .  C5 .  | A4 .  C5 .  F5 E5 D5 C5 | D5 .  B4 .  G4 A4 B4 .  |
      G4 C5 E5 .  G5 .  E5 .  | A5 .  G5 E5 .  C5 .  .  | F5 .  A5 F5 D5 .  G5 .  | E5 .  D5 .  C5 .  .  .  |` },
    // Walking bass, one note per beat.
    { ins: 'bass', vol: 0.105, every: 2, notes: `
      C3 E3 G3 E3 | A2 C3 E3 G3 | F3 A3 C4 A3 | G3 F3 E3 D3 |
      C3 E3 G3 E3 | A2 C3 E3 G3 | F3 A3 G3 B3 | C3 G3 E3 C3 |
      F3 A3 C4 A3 | C3 E3 G3 E3 | F3 A3 C4 A3 | G3 F3 E3 D3 |
      C3 E3 G3 E3 | A2 C3 E3 G3 | F3 A3 G3 B3 | C3 G3 C3 .  |` },
    // Short off-beat chord stabs.
    { ins: 'stab', vol: 0.04, notes: `
      .  .  .  C  .  .  .  C  | .  .  .  Am .  .  .  Am | .  .  .  F  .  .  .  F  | .  .  .  G  .  .  .  G  |
      .  .  .  C  .  .  .  C  | .  .  .  Am .  .  .  Am | .  .  .  F  .  .  .  G  | .  .  .  C  .  .  .  .  |
      .  F  .  F  .  F  .  F  | .  C  .  C  .  C  .  C  | .  F  .  F  .  F  .  F  | .  G  .  G  .  G  .  .  |
      .  .  .  C  .  .  .  C  | .  .  .  Am .  .  .  Am | .  .  .  F  .  .  .  G  | .  .  .  C  .  .  .  .  |` },
    // Noise ticks: h = hat, s = soft snare-like tick.
    { perc: { h: 'hat', s: 'snare' }, vol: 1, notes: `
      .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  s  |
      .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  .  |
      h  h  s  h  h  h  s  h  | h  h  s  h  h  h  s  h  | h  h  s  h  h  h  s  h  | .  h  s  h  .  h  s  s  |
      .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  h  | .  h  s  h  .  h  s  h  | .  h  s  h  .  .  s  .  |` },
  ],
  // Shared filters for the whole tune keep the per-note node count small.
  setup(g, bus) {
    const mk = (type, f, q) => {
      const n = g.ctx.createBiquadFilter();
      n.type = type;
      n.frequency.value = f;
      n.Q.value = q;
      n.connect(bus);
      return n;
    };
    const lead = mk('lowpass', 1500, 0.5);
    const bass = mk('lowpass', 420, 0.5);
    const hat = mk('highpass', 6500, 0.7);
    const snare = mk('bandpass', 1900, 0.8);
    return { lead, bass, hat, snare, stab: bus, nodes: [lead, bass, hat, snare] };
  },
  voices: {
    lead(g, ins, t, ev) {
      tone(g, ins.lead, { t, dur: Math.max(0.2, ev.d), type: 'square', f: ev.f[0], vol: ev.v, a: 0.008 });
    },
    bass(g, ins, t, ev) {
      tone(g, ins.bass, { t, dur: 0.3, type: 'square', f: ev.f[0], vol: ev.v, a: 0.01 });
    },
    stab(g, ins, t, ev) {
      for (let i = 0; i < ev.f.length; i++) {
        tone(g, ins.stab, { t, dur: 0.13, type: 'triangle', f: ev.f[i], vol: ev.v, a: 0.005 });
      }
    },
    hat(g, ins, t, ev) {
      noise(g, ins.hat, { t, dur: 0.04, vol: 0.09 * ev.v, a: 0.001 });
    },
    snare(g, ins, t, ev) {
      noise(g, ins.snare, { t, dur: 0.08, vol: 0.11 * ev.v, a: 0.001 });
    },
  },
};

const ANIMALS = {
  bpm: 96,
  beats: 3, // a slow, cosy waltz
  swing: 0.5,
  transpose: -2, // written in C, sounds in B flat
  chords: {},
  tracks: [
    // Music-box melody, A A B A. Short plucks only: no sustained notes.
    { ins: 'box', vol: 0.17, off: 0.88, notes: `
      E5 .  G5 .  E5 .  | F5 .  A5 .  F5 .  | E5 .  G5 E5 C5 .  | D5 .  B4 .  D5 .  |
      E5 .  G5 .  E5 .  | F5 .  A5 .  C6 .  | B5 .  G5 .  D5 .  | C5 .  E5 .  G5 .  |
      A5 .  F5 .  A5 .  | G5 .  E5 .  G5 .  | A5 .  F5 A5 C6 .  | B5 .  A5 .  G5 .  |
      E5 .  G5 .  E5 .  | F5 .  A5 .  C6 .  | B5 .  G5 .  D5 .  | C5 .  .  .  .  .  |` },
    // Kalimba-like broken chords underneath, filling the gaps between melody notes.
    { ins: 'acc', vol: 0.085, notes: `
      C4 E4 .  G4 .  E4 | C4 F4 .  A4 .  F4 | C4 E4 .  G4 .  E4 | B3 D4 .  G4 .  D4 |
      C4 E4 .  G4 .  E4 | C4 F4 .  A4 .  F4 | B3 D4 .  G4 .  D4 | C4 E4 .  G4 .  E4 |
      C4 F4 .  A4 .  F4 | C4 E4 .  G4 .  E4 | C4 F4 .  A4 .  F4 | B3 D4 .  G4 .  D4 |
      C4 E4 .  G4 .  E4 | C4 F4 .  A4 .  F4 | B3 D4 .  G4 .  D4 | C4 E4 G4 C5 .  .  |` },
  ],
  setup(g, bus) {
    const soft = g.ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 4200;
    soft.Q.value = 0.5;
    soft.connect(bus);
    return { box: soft, acc: soft, nodes: [soft] };
  },
  voices: {
    box(g, ins, t, ev) {
      tone(g, ins.box, { t, dur: 0.75, f: ev.f[0], vol: ev.v, a: 0.004 });
      tone(g, ins.box, { t, dur: 0.2, f: ev.f[0] * 4, vol: ev.v * 0.12, a: 0.002 });
    },
    acc(g, ins, t, ev) {
      tone(g, ins.acc, { t, dur: 0.45, type: 'triangle', f: ev.f[0], vol: ev.v, a: 0.004 });
    },
  },
};

// Turns the readable note data into per-step event lists.
function compile(def) {
  const beat = 60 / def.bpm;
  const stepDur = beat / 2;
  let count = 0;
  const parsed = def.tracks.map((tr) => {
    const tokens = tr.notes.replace(/\|/g, ' ').trim().split(/\s+/);
    const every = tr.every || 1;
    count = Math.max(count, tokens.length * every);
    return { tr, tokens, every };
  });
  const steps = [];
  for (let i = 0; i < count; i++) steps.push([]);
  for (const { tr, tokens, every } of parsed) {
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok === '.') continue;
      const step = i * every;
      const onBeat = step % 2 === 0;
      let v = tr.vol * (onBeat ? 1 : tr.off === undefined ? 1 : tr.off);
      if (tr.perc) {
        if (tr.perc[tok]) steps[step].push({ ins: tr.perc[tok], f: null, d: 0, v });
        continue;
      }
      const names = def.chords[tok] || [tok];
      const f = [];
      for (const name of names) {
        const m = midiOf(name);
        if (m !== null) f.push(hz(m + def.transpose));
      }
      if (!f.length) continue;
      let gap = 1;
      while (i + gap < tokens.length && tokens[i + gap] === '.') gap++;
      const len = Math.min(gap * every, tr.max || 2);
      steps[step].push({ ins: tr.ins, f, d: len * stepDur * 0.92, v });
    }
  }
  const offs = new Float64Array(count);
  for (let i = 0; i < count; i++) offs[i] = Math.floor(i / 2) * beat + (i % 2 ? def.swing * beat : 0);
  return { steps, offs, len: (count / 2) * beat, voices: def.voices, setup: def.setup };
}

const TUNES = { city: compile(CITY), animals: compile(ANIMALS) };
const hasTune = (id) => Object.prototype.hasOwnProperty.call(TUNES, id);

// A player is one running tune with its own fade bus.
function makePlayer(g, id, startAt) {
  const tune = TUNES[id];
  const bus = g.ctx.createGain();
  bus.gain.setValueAtTime(0, startAt);
  bus.gain.linearRampToValueAtTime(1, startAt + FADE_IN);
  bus.connect(g.music);
  return { id, tune, bus, ins: tune.setup(g, bus), loopStart: startAt, idx: 0 };
}

const stepTime = (p) => p.loopStart + p.tune.offs[p.idx];

function playStep(g, p, t) {
  const events = p.tune.steps[p.idx];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    p.tune.voices[ev.ins](g, p.ins, t, ev);
  }
  p.idx++;
  if (p.idx >= p.tune.steps.length) {
    p.idx = 0;
    p.loopStart += p.tune.len;
  }
}

// ---------------------------------------------------------------- state

let graph = null; // built on the first unlock()
let unlocked = false;
let sfxOn = true;
let musicOn = true;
let wantTune = null; // last requested tune id, kept while music is off or locked
let player = null;
let timer = null;
let queuedAsleep = 0; // effects accepted while the context was not running yet
const lastSfx = {}; // name -> context time of the last trigger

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

// Lookahead scheduler: every tick, schedule the steps that fall within AHEAD seconds.
function pump() {
  const p = player;
  if (!p || !graph) return;
  try {
    const now = graph.ctx.currentTime;
    const due = stepTime(p);
    // After a long stall (janky frame, throttled timer) skip ahead instead of
    // firing a burst of late notes.
    if (due < now - 0.03) p.loopStart += now + 0.06 - due;
    for (let guard = 0; guard < 64; guard++) {
      const t = stepTime(p);
      if (t > now + AHEAD) break;
      playStep(graph, p, t);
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
  const p = player;
  if (!p) return;
  player = null;
  stopTimer();
  try {
    const now = graph.ctx.currentTime;
    const gain = p.bus.gain;
    if (gain.cancelAndHoldAtTime) {
      gain.cancelAndHoldAtTime(now);
    } else {
      const v = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(v, now);
    }
    gain.linearRampToValueAtTime(0, now + FADE_OUT);
  } catch (e) {
    // fall through to the disconnect below
  }
  setTimeout(() => {
    try {
      p.bus.disconnect();
      for (const n of p.ins.nodes) n.disconnect();
    } catch (e) {
      // already gone
    }
  }, (FADE_OUT + 0.15) * 1000);
}

// Brings the playing tune in line with what was asked for.
function syncMusic() {
  if (!graph || !unlocked) return;
  const target = musicOn ? wantTune : null;
  if (player && player.id !== target) stopPlayer();
  if (target && !player) {
    try {
      player = makePlayer(graph, target, graph.ctx.currentTime + 0.06);
    } catch (e) {
      player = null;
    }
    pump();
  }
  startTimer();
}

// ---------------------------------------------------------------- offline rendering (dev only)

// events: [{ t, sfx, opts }] and/or [{ t, music }]. Resolves with an AudioBuffer.
function render(seconds, events) {
  if (!OAC) return Promise.reject(new Error('OfflineAudioContext is not available'));
  const rate = 44100;
  const ctx = new OAC(1, Math.ceil(rate * seconds), rate);
  const g = buildGraph(ctx);
  for (const ev of events) {
    const t = (ev.t || 0) + 0.01;
    if (ev.sfx && Object.prototype.hasOwnProperty.call(SFX, ev.sfx)) SFX[ev.sfx](g, t, ev.opts || {});
    if (ev.music) {
      const p = makePlayer(g, hasTune(ev.music) ? ev.music : 'city', t);
      while (stepTime(p) < seconds) playStep(g, p, stepTime(p));
    }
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
  },

  setMusic(on) {
    musicOn = !!on;
    try {
      syncMusic();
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
      const key = name + (opts && opts.step !== undefined ? ':' + opts.step : '');
      if (lastSfx[key] !== undefined && now >= lastSfx[key] && now - lastSfx[key] < 0.03) return;
      lastSfx[key] = now;
      SFX[name](graph, now + 0.005, opts || {});
    } catch (e) {
      // ignore
    }
  },

  music(themeId) {
    try {
      if (themeId === null || themeId === undefined || themeId === false) wantTune = null;
      else wantTune = hasTune(themeId) ? themeId : 'city';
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
    sfxNames: Object.keys(SFX),
    tuneNames: Object.keys(TUNES),
    tuneLength: (id) => (hasTune(id) ? TUNES[id].len : 0),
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
