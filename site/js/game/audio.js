// All sound, made with Web Audio: there are no sound files.
// Everything is worked out once, when the game opens, by a background worker (or in small slices on browsers that can't),
// and is only played back during the game, so it costs the TV almost nothing.

// ---------- Building blocks ----------

const TAU = 2 * Math.PI, TABLE = 2048;

let seed = 1; // the same numbers on every device, so every device sounds the same
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const noise = () => random() * 2 - 1;
const between = (a, b) => a + (b - a) * random();
const any = (list) => list[Math.floor(random() * list.length)];
const hertz = (note) => 440 * 2 ** ((note - 69) / 12); // 69 = the A above middle C
const blank = (rate, seconds) => new Float32Array(Math.round(rate * seconds));

// The value at time t on a line through [time, value] points
function curve(points, t) {
  let i = 1;
  while (i < points.length - 1 && points[i][0] < t) i++;
  const [t0, a] = points[i - 1], [t1, b] = points[i];
  return a + (b - a) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
}

// Lets the low, middle or high part of a sound through, and can be swept while it runs
class Filter {
  constructor(rate, hz, q = 0.7) { this.rate = rate; this.k = 1 / q; this.s1 = 0; this.s2 = 0; this.v1 = 0; this.v2 = 0; this.tune(hz); }

  tune(hz) {
    const g = Math.tan(Math.PI * Math.min(0.48, hz / this.rate));
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  step(x) {
    const v3 = x - this.s2;
    this.v1 = this.a1 * this.s1 + this.a2 * v3;
    this.v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * this.v1 - this.s1;
    this.s2 = 2 * this.v2 - this.s2;
  }

  low(x) { this.step(x); return this.v2; }

  band(x) { this.step(x); return this.v1 * this.k; }

  high(x) { this.step(x); return x - this.k * this.v1 - this.v2; }

  // The same as low(), for a whole list at once
  lowAll(list) {
    const { a1, a2, a3 } = this;
    let { s1, s2 } = this;
    for (let i = 0; i < list.length; i++) {
      const v3 = list[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      list[i] = v2;
    }
    this.s1 = s1;
    this.s2 = s2;
  }
}

// One turn of a wave, with no overtones too high for the sample rate: those would come back as harsh false tones
const WAVES = {
  saw: (h) => 1 / h,
  square: (h) => (h % 2) / h,
  reed: (h) => (h % 2 ? 1 : 0.55) / h ** 0.9,
  flute: (h) => [0, 1, 0.32, 0.14, 0.05, 0.02][h] || 0,
  voice: (h) => 1 / h,
  shout: (h) => h ** -0.4,
};
const tables = new Map();
function wave(kind, hz, rate) {
  const count = Math.max(1, Math.floor(2 ** (Math.floor(2 * Math.log2((0.45 * rate) / hz)) / 2)));
  const key = kind + count;
  if (tables.has(key)) return tables.get(key);
  const sine = Float32Array.from({ length: TABLE }, (_, i) => Math.sin((TAU * i) / TABLE));
  const table = new Float32Array(TABLE + 1);
  let power = 0;
  for (let h = 1; h <= count; h++) {
    const a = WAVES[kind](h);
    if (!a) continue;
    power += (a * a) / 2;
    for (let i = 0; i < TABLE; i++) table[i] += a * sine[(i * h) % TABLE];
  }
  for (let i = 0; i < TABLE; i++) table[i] *= 0.5 / Math.sqrt(power);
  table[TABLE] = table[0];
  tables.set(key, table);
  return table;
}

// Adds one layer to a sound, scaled so that its loudest point is exactly `gain`. sample(t) gives its value at t seconds
function layer(out, rate, gain, sample, at = 0, seconds = Infinity) {
  const from = Math.round(at * rate), part = new Float32Array(Math.min(out.length - from, Math.ceil(seconds * rate)));
  let peak = 1e-9;
  for (let i = 0; i < part.length; i++) {
    part[i] = sample(i / rate);
    if (Math.abs(part[i]) > peak) peak = Math.abs(part[i]);
  }
  for (let i = 0; i < part.length; i++) out[from + i] += (part[i] * gain) / peak;
}

// One ringing overtone that dies away: a string bed, a wooden blade, a bell
function ring(out, rate, at, hz, gain, fade) {
  const from = Math.round(at * rate), r = Math.exp(-1 / (rate * fade)), w = (TAU * hz) / rate;
  const a = 2 * r * Math.cos(w), b = r * r, end = Math.min(out.length, from + Math.ceil(rate * fade * 9));
  let y1 = -gain * Math.sin(w) / r, y2 = -gain * Math.sin(2 * w) / b; // so that it starts at zero, without a click
  for (let i = from; i < end; i++) {
    const y = a * y1 - b * y2;
    y2 = y1;
    y1 = y;
    out[i] += y;
  }
}

// One synth note: slightly detuned waves through a filter that opens and closes.
// In a loop, a note that runs past the end goes on at the start, so the seam can't be heard.
const BLOCK = 32, bench = new Float64Array(BLOCK); // worked out 32 samples at a time, because that's much faster
function synth(out, rate, at, seconds, hz, o) {
  const { kind = 'saw', voices = 1, spread = 0.12, gain = 1, attack = 0.004, fade = 0.3, hold = 0, release = 0.04, cut = 800, open = 0, close = 0.1, q = 0.8, shake = 0, bend = 1, air = 0, loop = true } = o;
  const table = wave(kind, hz, rate), n = out.length, blocks = Math.ceil(((seconds + release * 4) * rate) / BLOCK), scale = gain / Math.sqrt(voices);
  const phase = [], step = [];
  for (let v = 0; v < voices; v++) {
    phase.push(voices > 1 ? random() : 0);
    step.push((hz * 2 ** (((voices > 1 ? (2 * v) / (voices - 1) - 1 : 0) * spread + noise() * spread * 0.2) / 12)) / rate);
  }
  const loud = (t) => scale * Math.min(1, t / attack) * (hold + (1 - hold) * Math.exp(-t / fade)) * (t > seconds ? Math.exp((seconds - t) / release) : 1);
  const filter = new Filter(rate, cut, q);
  let level = 0, j = Math.round(at * rate) % n;
  for (let b = 0; b < blocks; b++) {
    const t = (b * BLOCK) / rate, turn = (1 + (bend - 1) * Math.exp(-t / 0.03)) * (1 + shake * Math.min(1, t / 0.3) * Math.sin(TAU * 5.4 * t));
    for (let i = 0; i < BLOCK; i++) bench[i] = air ? air * noise() : 0;
    for (let v = 0; v < voices; v++) {
      const move = step[v] * turn;
      let at0 = phase[v];
      for (let i = 0; i < BLOCK; i++) {
        at0 += move;
        if (at0 >= 1) at0 -= 1;
        const p = at0 * TABLE, k = p | 0;
        bench[i] += table[k] + (table[k + 1] - table[k]) * (p - k);
      }
      phase[v] = at0;
    }
    if (open) filter.tune(cut + open * Math.exp(-t / close));
    filter.lowAll(bench);
    const climb = (loud(t + BLOCK / rate) - level) / BLOCK;
    for (let i = 0; i < BLOCK; i++) {
      out[j] += bench[i] * (level += climb);
      if (++j === n) { if (!loop) return; j = 0; }
    }
  }
}

// The soft tail of a big hall: eight echoes of different lengths that keep feeding each other
const SPAN = 256;
class Tail {
  constructor(rate, decay) {
    this.lines = [31.3, 36.7, 41.1, 47.9, 53.3, 61.7, 67.1, 73.9].map((ms) => {
      const line = new Float32Array(Math.round((ms * rate) / 1000));
      return { line, at: 0, soft: 0, keep: 10 ** ((-3 * line.length) / rate / decay), out: new Float32Array(SPAN) };
    });
    this.dark = 1 - Math.exp((-TAU * 4200) / rate); // high tones die first
    this.sum = new Float32Array(SPAN);
  }

  run(left, right, from, to, wet) {
    const { lines, dark, sum } = this;
    for (let start = from; start < to; start += SPAN) { // shorter than the shortest echo, so whole spans can be read before they are written
      const m = Math.min(SPAN, to - start);
      sum.fill(0);
      for (const l of lines) {
        const { line, keep, out } = l;
        let { at, soft } = l;
        for (let i = 0; i < m; i++) {
          soft += (line[at] - soft) * dark;
          out[i] = soft * keep;
          sum[i] += out[i];
          if (++at === line.length) at = 0;
        }
        l.soft = soft;
      }
      for (let k = 0; k < 8; k++) {
        const { line, out } = lines[k], dry = k % 2 ? right : left;
        let { at } = lines[k];
        for (let i = 0; i < m; i++) {
          line[at] = out[i] - sum[i] * 0.25 + dry[start + i] * 0.5;
          if (++at === line.length) at = 0;
        }
        lines[k].at = at;
      }
      if (!wet) continue;
      for (let k = 0; k < 8; k++) {
        const { out } = lines[k], side = k % 2 ? right : left, g = k % 4 < 2 ? wet : -wet;
        for (let i = 0; i < m; i++) side[start + i] += out[i] * g;
      }
    }
  }
}

// A stereo piece of tape to put sounds on. With loop = true its end runs on into its start.
class Tape {
  constructor(rate, seconds, loop = false) { this.rate = rate; this.loop = loop; this.left = blank(rate, seconds); this.right = blank(rate, seconds); }

  // Adds a ready piece at any moment, loudness, side (-1..1) and speed
  put(piece, at, gain = 1, pan = 0, speed = 1) {
    const { left, right, loop } = this, n = left.length, end = Math.floor((piece.length - 1) / speed);
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, r = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    for (let i = 0, j = Math.round(at * this.rate) % n; i < end; j = 0) {
      const stop = Math.min(end, i + n - j);
      for (; i < stop; i++, j++) {
        const p = i * speed, k = p | 0, v = piece[k] + (piece[k + 1] - piece[k]) * (p - k);
        left[j] += v * l;
        right[j] += v * r;
      }
      if (!loop) return;
    }
  }

  // The same note on both sides, detuned a little differently, which makes it wide
  note(at, seconds, hz, o) { synth(this.left, this.rate, at, seconds, hz, { loop: this.loop, ...o }); synth(this.right, this.rate, at, seconds, hz, { loop: this.loop, ...o }); }

  // Echoes in time with the music, jumping from side to side
  * echo(seconds, gain, times) {
    const { left, right } = this, dry = left.map((v, i) => (v + right[i]) / 2);
    for (let k = 1; k <= times; k++) {
      yield;
      shift(dry, k % 2 ? right : left, Math.round(k * seconds * this.rate), gain ** k, this.loop);
    }
  }

  // The arena around it: one clear echo from the far stand, then a soft tail that takes `decay` seconds to die away
  * hall(wet, decay, slap = 0) {
    const { left, right, rate } = this, n = left.length;
    if (slap) for (const [out, seconds] of [[left, 0.121], [right, 0.154]]) {
      const d = Math.round(seconds * rate);
      for (let i = n - 1; i > d; i--) out[i] += (out[i - d] + out[i - d - 1]) * 0.5 * slap;
    }
    const tail = new Tail(rate, decay);
    if (this.loop) { // a loop goes round once first, so that its tail is already there at the start
      for (let at = 0; at < n; at += 4096) { tail.run(left, right, at, Math.min(n, at + 4096), 0); yield; }
    }
    for (let at = 0; at < n; at += 4096) { tail.run(left, right, at, Math.min(n, at + 4096), wet); yield; }
  }

  // Dips on every beat, as if the kick drum pushed it aside
  * pump(beat, depth) {
    const n = this.left.length, one = Math.round(beat * this.rate * 8) / 8, dip = Float32Array.from({ length: Math.ceil(one) + 1 }, (_, i) => 1 - depth * Math.max(0, 1 - (2 * i) / one) ** 2 * Math.min(1, (1 - i / one) * 40));
    for (const out of [this.left, this.right]) {
      for (let at = 0; at < n; at += one) for (let i = 0, j = Math.round(at); i < one && j < n; i++, j++) out[j] *= dip[i];
      yield;
    }
  }

  // Sets the loudest point of a clip and lets its end fade out
  peak(top) { return peak([this.left, this.right], top); }

  // Sets how loud a loop is on average, and rounds off its highest points
  * average(target, mono = false) {
    const sides = mono ? [this.left] : [this.left, this.right];
    let sum = 0;
    for (const out of sides) { sum += power(out); yield; }
    const g = target / Math.sqrt(sum / sides.length / this.left.length + 1e-12);
    for (const out of sides) { soften(out, g); yield; }
    return sides;
  }
}

function shift(from, to, by, gain, loop) {
  const n = from.length;
  for (let i = by; i < n; i++) to[i] += from[i - by] * gain;
  if (loop) for (let i = 0; i < by; i++) to[i] += from[n - by + i] * gain;
}

function power(out) {
  let sum = 0;
  for (let i = 0; i < out.length; i++) sum += out[i] * out[i];
  return sum;
}

function soften(out, gain) {
  for (let i = 0; i < out.length; i++) {
    const v = out[i] * gain, a = Math.abs(v);
    out[i] = a < 0.6 ? v : Math.sign(v) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
  }
}

function peak(sides, top) {
  let high = 1e-9;
  for (const out of sides) for (let i = 0; i < out.length; i++) high = Math.max(high, Math.abs(out[i]));
  for (const out of sides) {
    const n = out.length, end = Math.min(n, 900);
    for (let i = 0; i < n; i++) out[i] *= (top / high) * Math.min(1, (n - 1 - i) / end);
  }
  return sides;
}

// ---------- Rackets, bats and balls ----------

// Something hit by something: a snap, a ringing body, a low thump and a breath of air, all starting at once.
// snap and air: [loudness, pitch, fade in ms]. body: a list of [pitch, loudness, fade in ms]. thump: [loudness, from, to, fade in ms].
// pop: how much higher the body starts before it settles. Tight strings do that a lot, which is what makes a "pop"; wood hardly does.
const GONE = 0.009; // after nine times its fade (here in ms -> s) a layer can't be heard any more
function knock(rate, { seconds = 0.3, snap, body = [], thump, air, pop = 0.06, drive = 1 }) {
  const out = blank(rate, seconds);
  if (snap) {
    const f = new Filter(rate, snap[1], 0.6);
    layer(out, rate, snap[0], (t) => f.band(noise()) * Math.exp((-t * 1000) / snap[2]) * Math.min(1, t * 4000), 0, snap[2] * GONE);
  }
  for (const [hz, gain, ms] of body) {
    let turn = 0;
    layer(out, rate, gain, (t) => Math.sin((turn += (TAU * hz * (1 + pop * Math.exp(-t * 220))) / rate)) * Math.exp((-t * 1000) / ms), 0, ms * GONE);
  }
  if (thump) {
    const [gain, from, to, ms] = thump;
    let turn = 0;
    layer(out, rate, gain, (t) => Math.sin((turn += (TAU * (to + (from - to) * Math.exp((-t * 3000) / ms))) / rate)) * Math.exp((-t * 1000) / ms), 0, ms * GONE);
  }
  if (air) {
    const f = new Filter(rate, air[1], 0.5);
    layer(out, rate, air[0], (t) => f.band(noise()) * Math.exp((-t * 1000) / air[2]) * Math.min(1, t * 200), 0, air[2] * GONE);
  }
  if (drive > 1) for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * drive);
  return out;
}

const VARY = [1, 0.955, 1.04, 0.98]; // the same hit never sounds exactly the same twice

const HITS = {
  smash: {
    knock: { snap: [1, 3000, 13], body: [[640, 0.5, 30], [1060, 0.65, 24], [1790, 0.5, 15], [2850, 0.35, 8]], thump: [0.85, 230, 78, 46], air: [0.42, 1900, 42], pop: 0.5, drive: 2.2 },
    top: 0.98, wet: 0.42, decay: 1.1, slap: 0.22, tail: 0.75,
  },
  clear: { knock: { snap: [0.4, 2300, 7], body: [[470, 0.8, 27], [820, 0.6, 19], [1380, 0.3, 11]], thump: [0.55, 240, 125, 34], air: [0.13, 1300, 45], pop: 0.55, drive: 1.5 }, top: 0.9, wet: 0.26, decay: 0.8, tail: 0.4 },
  drive: { knock: { snap: [0.75, 3500, 6], body: [[840, 0.8, 16], [1420, 0.6, 11], [2380, 0.4, 7]], thump: [0.45, 300, 165, 22], air: [0.12, 2100, 30], pop: 0.45, drive: 1.8 }, top: 0.9, wet: 0.22, decay: 0.7, tail: 0.3 },
  drop: { knock: { snap: [0.4, 3300, 5], body: [[980, 0.6, 14], [1640, 0.35, 9]], thump: [0.28, 330, 200, 18], pop: 0.3 }, top: 0.62, wet: 0.16, decay: 0.6, tail: 0.2 },
  serve: { knock: { snap: [0.4, 2900, 6], body: [[680, 0.75, 21], [1150, 0.5, 14], [1900, 0.22, 8]], thump: [0.4, 270, 145, 26], air: [0.1, 1600, 36], pop: 0.45, drive: 1.4 }, top: 0.8, wet: 0.2, decay: 0.7, tail: 0.3 },
  // Cricket: the middle of a willow bat, further out, and the thin outside edge
  sweet: {
    knock: { snap: [0.9, 2400, 8], body: [[405, 0.65, 30], [690, 0.75, 27], [1130, 0.8, 21], [1850, 0.5, 13], [2950, 0.3, 7]], thump: [0.7, 200, 92, 40], air: [0.24, 1500, 36], drive: 2 },
    top: 0.97, wet: 0.36, decay: 1.3, slap: 0.24, tail: 0.75,
  },
  dull: { knock: { snap: [0.35, 1200, 6], body: [[235, 0.8, 24], [405, 0.5, 17], [790, 0.22, 9]], thump: [0.7, 155, 88, 36], drive: 1.2 }, top: 0.75, wet: 0.16, decay: 0.8, tail: 0.25 },
  edge: { knock: { snap: [0.7, 4300, 5], body: [[1380, 0.35, 11], [2280, 0.6, 13], [3700, 0.35, 7]], air: [0.1, 3000, 18] }, top: 0.6, wet: 0.2, decay: 0.8, tail: 0.25 },
};

function* hit(kind, rate, i) {
  const { knock: k, top, wet, decay, slap, tail } = HITS[kind], v = VARY[i];
  const body = k.body.map(([hz, gain, ms]) => [hz * v * between(0.985, 1.015), gain * between(0.75, 1.25), ms * between(0.85, 1.15)]);
  const thump = k.thump && [k.thump[0] * between(0.85, 1.15), k.thump[1] * v * between(0.94, 1.06), k.thump[2] * v * between(0.94, 1.06), k.thump[3]];
  const tape = new Tape(rate, 0.3 + tail);
  tape.put(knock(rate, { ...k, body, thump }), 0);
  yield;
  yield* tape.hall(wet, decay, slap);
  return tape.peak(top);
}

// The racket cutting the air: soft and low for a gentle swing, a sharp rip for a hard one
function* whoosh(rate, i) {
  const seconds = [0.34, 0.28, 0.24][i], high = [800, 1400, 2200][i], out = blank(rate, seconds);
  for (const [gain, pitch, q] of [[1, 1, 1.4], [0.45, 2.1, 2.2]]) {
    const f = new Filter(rate, 300, q);
    layer(out, rate, gain, (t) => {
      const shape = Math.sin(Math.PI * Math.sqrt(0.02 + (0.98 * t) / seconds)); // quickly there, slowly gone
      f.tune((240 + high * shape ** 2) * pitch);
      return f.band(noise()) * shape ** 1.4;
    });
  }
  yield;
  const tape = new Tape(rate, seconds);
  tape.put(out, 0);
  return tape.peak([0.35, 0.5, 0.65][i]);
}

// The shuttle caught by the net: a soft blow, then the cords flutter and rustle
function* net(rate, i) {
  const tape = new Tape(rate, 0.55);
  tape.put(knock(rate, { snap: [0.5, 1700, 9], body: [[310, 0.6, 24], [520, 0.35, 14]], thump: [0.5, 190, 110, 32], pop: 0.2 }), 0, 0.8);
  for (let t = 0.012, gain = 0.6; t < 0.42; t += between(0.016, 0.034), gain *= 0.86) {
    tape.put(knock(rate, { seconds: 0.05, snap: [1, between(1800, 4300), between(4, 10)] }), t, gain, noise() * 0.5, 0.96 + i * 0.04);
  }
  yield;
  yield* tape.hall(0.12, 0.6);
  return tape.peak(0.55);
}

// The cork touches the floor, hops twice, and the feathers brush the mat
function* floor(rate, i) {
  const tape = new Tape(rate, 0.42), v = VARY[i];
  for (const [t, gain] of [[0, 1], [0.074 * v, 0.34], [0.121 * v, 0.14]]) {
    tape.put(knock(rate, { seconds: 0.12, snap: [0.35, 3400, 4], body: [[870 * v, 0.7, 11], [1640 * v, 0.4, 6]], thump: [0.5, 240, 140, 18] }), t, gain);
  }
  tape.put(knock(rate, { seconds: 0.2, air: [1, 4200, 38] }), 0.01, 0.12, 0.2);
  yield;
  yield* tape.hall(0.18, 0.6);
  return tape.peak(0.5);
}

function* step(rate, i) {
  const out = knock(rate, { seconds: 0.14, body: [[330 * VARY[i], 0.4, 10]], thump: [0.8, 160 * VARY[i], 86, 22], air: [0.4, 950, 24] }), f = new Filter(rate, 2300, 0.8);
  layer(out, rate, 0.18, (t) => f.band(noise()) * Math.sin(Math.PI * Math.min(1, t / 0.05)), 0.028, 0.05); // the sole rolls off
  yield;
  return peak([out], 0.42);
}

// Rubber on a shiny floor: it grips and slips, which makes a short chirp
function* squeak(rate, i) {
  const seconds = [0.1, 0.13, 0.085][i], base = [980, 860, 1150][i], out = blank(rate, seconds + 0.02), f = new Filter(rate, 2700, 1.6);
  const table = wave('saw', 1600, rate);
  let turn = 0, slip = 0;
  layer(out, rate, 1, (t) => {
    const x = Math.min(1, t / seconds);
    slip += (noise() - slip) * 0.02;
    turn = (turn + (base * (1 + 0.42 * Math.sin(Math.PI * x ** 0.7) + slip * 0.5)) / rate) % 1;
    return f.band(table[(turn * TABLE) | 0]) * Math.sin(Math.PI * x) ** 0.7 * (1 + slip * 3);
  });
  yield;
  return peak([out], 0.2);
}

// Three stumps and two bails flying: every piece of wood rings in its own pitch
function* stumps(rate, i) {
  const tape = new Tape(rate, 1);
  tape.put(knock(rate, { snap: [1, 2300, 7], body: [[520, 0.6, 26], [880, 0.6, 22]], thump: [0.6, 180, 95, 40], drive: 1.8 }), 0);
  yield;
  for (let t = 0.03, gain = 0.8; t < 0.5; t += between(0.03, 0.085), gain *= 0.83) {
    const hz = any([740, 910, 1130, 1420, 1780]) * between(0.96, 1.04);
    tape.put(knock(rate, { seconds: 0.18, snap: [0.4, hz * 3, 3], body: [[hz, 1, 34], [hz * 2.76, 0.5, 15], [hz * 5.4, 0.2, 6]] }), t, gain, noise() * 0.7, VARY[i]);
    yield;
  }
  yield* tape.hall(0.3, 1, 0.15);
  return tape.peak(0.92);
}

function* mono(rate, top, options) {
  yield;
  return peak([knock(rate, options)], top);
}
const caught = (rate, i) => mono(rate, 0.7, { seconds: 0.16, snap: [0.9, 1150 * VARY[i], 11], body: [[330 * VARY[i], 0.4, 14]], thump: [0.8, 165, 98, 32], air: [0.2, 650, 40], drive: 1.5 });
const bounce = (rate, i) => mono(rate, 0.6, { seconds: 0.16, snap: [0.35, 1500, 6], body: [[290 * VARY[i], 0.7, 17], [470 * VARY[i], 0.35, 10]], thump: [0.7, 150 * VARY[i], 84, 30], air: [0.25, 2600, 30], pop: 0.25, drive: 1.3 });

// ---------- Menus, countdown and chimes ----------
// All in the notes C D E G A, which fit every tune below.

const BELL = [[1, 1, 1], [2, 0.42, 0.6], [3.01, 0.2, 0.4], [5.2, 0.08, 0.16]], WOOD = [[1, 1, 1], [3.9, 0.28, 0.25], [9.2, 0.08, 0.1]], WARM = [[1, 1, 1], [2, 0.18, 0.7], [3, 0.05, 0.4]];

function chime(tape, at, note, gain, fade, parts = BELL, pan = 0) {
  const l = gain * (1 - pan * 0.5), r = gain * (1 + pan * 0.5);
  for (const [ratio, g, f] of parts) {
    const hz = hertz(note) * ratio;
    if (hz > tape.rate * 0.45) continue;
    ring(tape.left, tape.rate, at, hz, l * g, fade * f);
    ring(tape.right, tape.rate, at, hz, r * g, fade * f);
  }
}

// A brass section playing one chord
function* brass(tape, at, seconds, notes, gain) {
  for (const n of notes) {
    tape.note(at, seconds, hertz(n), { voices: 3, spread: 0.09, gain, attack: 0.018, hold: 0.75, fade: 0.35, release: 0.05, cut: 1100, open: 3600, close: 0.22, q: 0.7, bend: 0.985 });
    yield;
  }
}

function* cymbal(tape, at, gain, fade) {
  for (const pan of [-0.7, 0.7]) {
    const piece = blank(tape.rate, fade * 4), f = new Filter(tape.rate, 5200, 0.6);
    layer(piece, tape.rate, 1, (t) => f.high(noise()) * Math.exp(-t / fade) * Math.min(1, t * 700));
    tape.put(piece, at, gain * 0.6, pan);
    yield;
  }
}

const UI = {
  move: { seconds: 0.1, top: 0.2, * play(t) { chime(t, 0, 91, 1, 0.014, WOOD); } },
  pick: { seconds: 0.6, top: 0.42, wet: 0.16, * play(t) { chime(t, 0, 79, 0.8, 0.09, BELL, -0.3); chime(t, 0.06, 84, 1, 0.16, BELL, 0.3); } },
  back: { seconds: 0.45, top: 0.32, wet: 0.12, * play(t) { chime(t, 0, 76, 1, 0.07, WARM); chime(t, 0.07, 72, 0.9, 0.1, WARM); } },
  ready: { seconds: 1.3, top: 0.5, wet: 0.22, * play(t) { for (const [i, n] of [72, 76, 79, 84].entries()) { chime(t, i * 0.075, n, 0.9, 0.32, BELL, i * 0.3 - 0.45); yield; } } },
  count: {
    seconds: 0.5, top: 0.6, wet: 0.14,
    * play(t) { t.put(knock(t.rate, { thump: [0.8, 220, 98, 60], snap: [0.25, 3000, 4] }), 0); chime(t, 0, 67, 0.9, 0.12, WARM); chime(t, 0, 79, 0.5, 0.1); },
  },
  go: {
    seconds: 1.3, top: 0.75, wet: 0.25,
    * play(t) { t.put(knock(t.rate, { thump: [1, 230, 62, 110], snap: [0.4, 3200, 8] }), 0, 1.3); yield* brass(t, 0, 0.42, [60, 67, 72, 76, 79], 0.55); yield* cymbal(t, 0, 0.45, 0.22); chime(t, 0, 91, 0.4, 0.3); },
  },
  point: {
    seconds: 1.5, top: 0.55, wet: 0.26,
    * play(t, i) { for (const [k, n] of (i ? [79, 84, 88, 91] : [76, 79, 84, 88]).entries()) { chime(t, k * 0.07, n, 0.75 + k * 0.1, k === 3 ? 0.42 : 0.2, BELL, k * 0.4 - 0.6); yield; } yield* brass(t, 0.21, 0.2, [72, 76, 79], 0.16); },
  },
  lost: {
    seconds: 1.2, top: 0.4, wet: 0.16,
    * play(t, i) { for (const [k, n] of (i ? [67, 64, 57] : [69, 64, 60]).entries()) { t.note(k * 0.13, k === 2 ? 0.34 : 0.11, hertz(n - 12), { kind: 'square', voices: 2, gain: 1, attack: 0.012, hold: 0.6, cut: 620, q: 0.7, bend: 1.03, release: 0.07 }); chime(t, k * 0.13, n, 0.3, 0.13, WARM); yield; } },
  },
  perfect: {
    seconds: 1.4, top: 0.5, wet: 0.35,
    * play(t) { for (const [k, n] of [84, 86, 88, 91, 93, 96].entries()) { chime(t, k * 0.034, n, 0.45 + k * 0.11, 0.1 + k * 0.05, BELL, k % 2 ? 0.7 : -0.7); yield; } yield* cymbal(t, 0.12, 0.14, 0.18); },
  },
  // Won the match: a fanfare over kettledrums, with bells running up at the end
  win: {
    seconds: 5, top: 0.85, wet: 0.36,
    * play(t) {
      for (const [at, long, notes] of [[0, 0.1, [67, 72]], [0.14, 0.1, [67, 72]], [0.28, 0.1, [67, 72]], [0.42, 0.42, [60, 64, 67, 72]], [0.98, 0.2, [65, 69, 72, 77]], [1.26, 0.2, [67, 71, 74, 79]], [1.54, 1.9, [60, 67, 72, 76, 79, 84]]]) {
        yield* brass(t, at, long, notes, 0.5);
      }
      for (const [at, hz] of [[0.42, 131], [0.7, 98], [0.84, 98], [0.98, 87], [1.26, 98], [1.54, 65], [1.82, 98], [1.96, 65]]) { t.put(knock(t.rate, { seconds: 0.6, thump: [1, hz * 1.5, hz, 190], snap: [0.15, 900, 12] }), at, 0.8); yield; }
      yield* cymbal(t, 1.54, 0.5, 0.7);
      for (let k = 0; k < 10; k++) { chime(t, 1.68 + k * 0.075, [72, 76, 79, 84, 88][k % 5] + (k > 4 ? 12 : 0), 0.34, 0.35, BELL, k % 2 ? 0.6 : -0.6); yield; }
    },
  },
  // Lost the match: warm and friendly, so that you want another go
  lose: {
    seconds: 3.6, top: 0.5, wet: 0.35,
    * play(t) {
      for (const [at, long, notes] of [[0, 0.5, [57, 60, 64]], [0.55, 0.5, [53, 57, 60]], [1.1, 1.3, [48, 55, 60, 64]]]) {
        for (const n of notes) { yield; t.note(at, long, hertz(n), { voices: 3, spread: 0.1, gain: 0.6, attack: 0.06, hold: 0.8, release: 0.16, cut: 900, open: 500, close: 0.3, q: 0.6 }); }
        yield;
      }
      for (const [at, n] of [[0, 76], [0.28, 74], [0.55, 72], [0.83, 69], [1.1, 72], [1.38, 76], [1.66, 79]]) chime(t, at, n, 0.55, 0.4, WARM);
    },
  },
};

const jingle = (kind) => function* make(rate, i) {
  const { seconds, top, wet, play } = UI[kind], tape = new Tape(rate, seconds);
  yield* play(tape, i);
  if (wet) yield* tape.hall(wet, 1);
  return tape.peak(top);
};

// ---------- People ----------

// Where the mouth rings for each vowel, for a grown man
const VOWELS = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [280, 2250, 2900], o: [500, 860, 2400], u: [320, 870, 2240], uh: [600, 1190, 2390], er: [490, 1450, 1900] };

// One voice: a buzz from the throat, shaped by a mouth that glides from vowel to vowel.
// pitch: [time, Hz] points. mouth: [time, vowel, loudness] points. size: 1 man, 1.17 woman, 1.3 child.
function speak(rate, seconds, { kind = 'voice', pitch, mouth, size = 1, breath = 0.1, rough = 0 }) {
  const out = blank(rate, Math.ceil((seconds * rate) / BLOCK) * BLOCK / rate), table = wave(kind, Math.max(...pitch.map((p) => p[1])), rate);
  const loud = mouth.map(([t, , g]) => [t, g]), shape = [0, 1, 2].map((k) => mouth.map(([t, v]) => [t, VOWELS[v][k] * size]));
  const width = [90, 110, 160, 280, 380], fixed = [3400 * size, 4500 * size], old = new Float64Array(10);
  let turn = random(), wander = 0, grit = 0, level = 0;
  for (let from = 0; from < out.length; from += BLOCK) {
    const t = from / rate;
    wander += (noise() * 0.09 - wander) * 0.08;
    const move = (curve(pitch, t) * (1 + wander)) / rate, climb = (curve(loud, t) - level) / BLOCK;
    for (let i = 0; i < BLOCK; i++) {
      grit += (noise() - grit) * 0.012;
      turn += move * (1 + grit * rough);
      turn -= turn | 0;
      const p = turn * TABLE, k = p | 0;
      bench[i] = (table[k] + (table[k + 1] - table[k]) * (p - k) + noise() * breath) * (1 + grit * rough * 6);
    }
    for (let k = 0; k < 5; k++) { // each ring lets one part of the buzz through
      const hz = k < 3 ? curve(shape[k], t) : fixed[k - 3], r = Math.exp((-Math.PI * width[k]) / rate);
      const c = -r * r, b = 2 * r * Math.cos((TAU * hz) / rate), a = 1 - b - c;
      let y1 = old[k], y2 = old[k + 5];
      for (let i = 0; i < BLOCK; i++) {
        const y = a * bench[i] + b * y1 + c * y2;
        y2 = y1;
        bench[i] = y1 = y;
      }
      old[k] = y1;
      old[k + 5] = y2;
    }
    for (let i = 0; i < BLOCK; i++) out[from + i] = bench[i] * (level += climb);
  }
  return even(out);
}

// Gives every voice the same average loudness, so that the crowd can be mixed by distance alone
function even(out) {
  const g = 0.1 / Math.sqrt(power(out) / out.length + 1e-12);
  for (let i = 0; i < out.length; i++) out[i] *= g;
  return out;
}

const PEOPLE = {
  // Somebody chatting: a few made-up syllables with an "s" or a "t" here and there
  talk(rate) {
    const size = any([1, 1, 1.08, 1.17, 1.17, 1.25]), base = size < 1.1 ? between(100, 165) : between(180, 260);
    const pitch = [], mouth = [], hiss = [];
    let t = 0.02;
    for (let k = Math.floor(between(4, 9)); k > 0; k--) {
      const long = between(0.1, 0.23), v = any(['a', 'e', 'i', 'o', 'u', 'uh', 'er']), w = any(['uh', 'e', 'i', 'er', v]), g = between(0.45, 1);
      pitch.push([t, base * between(0.9, 1.3)]);
      mouth.push([t, v, 0], [t + long * 0.25, v, g], [t + long * 0.7, w, g * 0.7], [t + long, w, 0]);
      if (random() < 0.4) hiss.push(t + long);
      t += long + between(0.015, 0.08);
    }
    pitch.push([t, base * 0.82]);
    const out = speak(rate, t + 0.05, { pitch, mouth, size, breath: 0.12 });
    for (const at of hiss) {
      const f = new Filter(rate, between(4200, 6800), 1.2), long = between(0.04, 0.09);
      layer(out, rate, between(0.05, 0.13), (x) => f.band(noise()) * Math.sin(Math.PI * Math.min(1, x / long)), at - 0.02, long);
    }
    return out;
  },

  // Somebody shouting: "yeah!", "woo!", "aaah!", "hey!", "go!"
  shout(rate, i) {
    const size = any([1, 1, 1, 1.17, 1.17, 1.3]), p = size < 1.1 ? between(190, 320) : between(330, 520), long = between(0.7, 1.35);
    const [pitch, mouth, seconds] = [
      [[[0, 0.9], [0.14, 1.22], [long * 0.6, 1.12], [long, 0.72]], [[0, 'i', 0], [0.05, 'i', 0.8], [0.17, 'e', 1], [long * 0.75, 'a', 0.8], [long - 0.05, 'uh', 0]], long],
      [[[0, 1], [long * 0.45, 1.75], [long, 1.15]], [[0, 'u', 0], [0.07, 'u', 1], [long * 0.8, 'u', 0.8], [long - 0.04, 'u', 0]], long],
      [[[0, 1], [0.12, 1.3], [long * 0.8, 1.22], [long, 0.9]], [[0, 'a', 0], [0.06, 'a', 1], [long * 0.8, 'a', 0.85], [long - 0.05, 'uh', 0]], long],
      [[[0, 1.1], [0.1, 1.35], [0.42, 0.85]], [[0, 'e', 0], [0.04, 'e', 1], [0.2, 'i', 0.8], [0.38, 'i', 0]], 0.42],
      [[[0, 1], [0.15, 1.3], [long * 0.8, 0.9]], [[0, 'o', 0], [0.05, 'o', 1], [long * 0.5, 'o', 0.9], [long * 0.75, 'u', 0]], long * 0.8],
    ][i % 5];
    return speak(rate, seconds, { kind: 'shout', pitch: pitch.map(([t, k]) => [t, k * p]), mouth, size, breath: 0.16, rough: i % 5 === 2 ? 0.7 : between(0.1, 0.4) });
  },

  // "Ohhh!": up in surprise, then sinking down
  ooh(rate) {
    const size = any([1, 1, 1.17, 1.17, 1.25]), p = size < 1.1 ? between(135, 210) : between(230, 340), long = between(1, 1.5);
    return speak(rate, long, {
      pitch: [[0, p], [0.13, p * 1.38], [0.35, p * 1.25], [long, p * 0.72]], size, breath: 0.2, rough: 0.1,
      mouth: [[0, 'uh', 0], [0.06, 'o', 0.8], [0.16, 'o', 1], [long * 0.6, 'o', 0.65], [long * 0.85, 'u', 0.3], [long - 0.04, 'u', 0]],
    });
  },

  // One clap of two hands: a short burst with a hollow ring
  clap(rate) {
    const out = blank(rate, 0.09), hz = between(950, 1900), f = new Filter(rate, hz, 1.8), h = new Filter(rate, hz * 2.7, 1), fade = between(0.007, 0.014);
    layer(out, rate, 1, (t) => (f.band(noise()) + 0.4 * h.band(noise())) * (Math.exp(-t / fade) + 0.08 * Math.exp(-t / 0.03)) * Math.min(1, t * 3000));
    return out;
  },
};
const HOW_MANY = { talk: 30, shout: 40, ooh: 14, clap: 16 };

const cast = new Map(); // everyone who was ever made, to be used many times at other speeds and places
function* people(kind, rate) {
  if (!cast.has(kind)) {
    const list = [];
    for (let i = 0; i < HOW_MANY[kind]; i++) { list.push(PEOPLE[kind](rate, i)); yield; }
    cast.set(kind, list);
  }
  return cast.get(kind);
}

// Many people at once. when() gives each one's starting moment. A few sit close by, most are far away.
function* gather(tape, list, count, when, { near = 0.25, slow = 0.86, fast = 1.18, gain = 1 } = {}) {
  for (let i = 0; i < count; i++) {
    tape.put(any(list), when(i), gain * (near + (1 - near) * random() ** 5), noise() * 0.9, between(slow, fast));
    if (i % 4 === 3) yield;
  }
}

// The hall before play and between points: hundreds of people chatting, with a call here and there
function* murmur(rate) {
  const tape = new Tape(rate, 12.5, true), any0 = () => random() * 12.5;
  yield* gather(tape, yield* people('talk', rate), 330, any0);
  yield* gather(tape, yield* people('shout', rate), 16, any0, { gain: 0.5 });
  yield* gather(tape, yield* people('clap', rate), 60, any0, { gain: 0.3 });
  yield* tape.hall(0.42, 1.5);
  return yield* tape.average(0.1);
}

// The hall in a long rally: everybody shouting and clapping
function* roar(rate) {
  const tape = new Tape(rate, 9.7, true), any0 = () => random() * 9.7;
  yield* gather(tape, yield* people('shout', rate), 620, any0, { near: 0.3 });
  yield* gather(tape, yield* people('clap', rate), 700, any0, { gain: 0.9 });
  yield* tape.hall(0.45, 1.7);
  return yield* tape.average(0.1);
}

const CHEERS = [{ seconds: 1.9, voices: 24, hands: 40, late: 0.35 }, { seconds: 3.1, voices: 120, hands: 220, late: 1.3 }, { seconds: 5, voices: 360, hands: 700, late: 3 }];
const cheer = (size) => function* make(rate) {
  const { seconds, voices, hands, late } = CHEERS[size], tape = new Tape(rate, seconds);
  // Most people jump up at once, the others join in
  const when = () => (random() < 0.45 ? Math.min(0.5, -Math.log(1 - random()) * 0.1) : late * random() ** 1.15);
  yield* gather(tape, yield* people('shout', rate), voices, when, { near: 0.35 });
  yield* gather(tape, yield* people('clap', rate), hands, () => 0.15 + (seconds - 0.8) * random() ** 1.5, { gain: 0.8 });
  yield* tape.hall(0.4, 1.5);
  return tape.peak(0.9);
};

function* gasp(rate) {
  const tape = new Tape(rate, 2.3);
  yield* gather(tape, yield* people('ooh', rate), 90, () => Math.min(0.3, -Math.log(1 - random()) * 0.07), { near: 0.4, slow: 0.9, fast: 1.12 });
  yield* tape.hall(0.4, 1.4);
  return tape.peak(0.85);
}

// Every pair of hands keeps its own rhythm
const applause = (size) => function* make(rate) {
  const seconds = [1.7, 2.8, 4.4][size], tape = new Tape(rate, seconds), hands = yield* people('clap', rate);
  for (let k = [14, 36, 80][size]; k > 0; k--) {
    const mine = any(hands), pan = noise() * 0.9, gain = 0.25 + 0.75 * random() ** 3, pace = between(0.19, 0.31), stop = seconds * between(0.4, 0.85);
    for (let t = random() * 0.45; t < stop; t += pace * between(0.94, 1.06)) tape.put(mine, t, gain * between(0.7, 1) * Math.min(1, (stop - t) * 2.5), pan, between(0.97, 1.03));
    yield;
  }
  yield* tape.hall(0.3, 1.2);
  return tape.peak(0.75);
};

// Now and then, from somewhere in the stands
function* whistle(rate, i) {
  const seconds = [0.75, 0.5, 0.95][i], out = blank(rate, seconds), path = [[[0, 1900], [0.12, 2750], [0.4, 2850], [0.75, 2000]], [[0, 2400], [0.5, 3100]], [[0, 1900], [0.2, 2700], [0.42, 2050], [0.6, 2900], [0.95, 2150]]][i];
  const f = new Filter(rate, 2600, 1);
  let turn = 0;
  layer(out, rate, 1, (t) => {
    turn += (TAU * curve(path, t) * (1 + 0.012 * Math.sin(TAU * 24 * t))) / rate;
    return (Math.sin(turn) + 0.12 * Math.sin(2 * turn) + 0.25 * f.band(noise())) * Math.min(1, t * 30, (seconds - t) * 14);
  });
  yield;
  const tape = new Tape(rate, seconds + 1);
  tape.put(out, 0, 1, [-0.6, 0.5, 0.2][i]);
  yield* tape.hall(0.6, 1.5);
  return tape.peak(0.4);
}

function* horn(rate, i) {
  const tape = new Tape(rate, 2.6);
  for (const [at, long] of [[[0, 0.9]], [[0, 0.22], [0.32, 0.8]]][i]) {
    for (const n of [57, 62, 64]) tape.note(at, long, hertz(n), { voices: 2, spread: 0.12, attack: 0.05, hold: 1, release: 0.06, cut: 1300, q: 1.1, bend: 0.94, loop: false });
    yield;
  }
  yield* tape.hall(0.8, 1.9);
  return tape.peak(0.4);
}

// A big drum in the far stand, answered by clapping
function* drum(rate, i) {
  const tape = new Tape(rate, 3.4), hands = yield* people('clap', rate), boom = knock(rate, { seconds: 0.5, thump: [1, 150, 82, 120], snap: [0.12, 700, 14], drive: 1.4 });
  for (const t of [[0, 0.36, 0.72, 0.9, 1.08, 1.44, 1.62], [0, 0.4, 0.8, 1, 1.2, 1.6]][i]) {
    tape.put(boom, t, 1, 0.3 - i * 0.7);
    for (let k = 0; k < 18; k++) tape.put(any(hands), t + 0.02 + random() * 0.035, 0.2 * random(), noise() * 0.8, between(0.9, 1.1));
    yield;
  }
  yield* tape.hall(0.7, 1.8);
  return tape.peak(0.45);
}

// ---------- Music ----------
// Two tunes, each made of parts that loop in step. During play only their loudness changes.

const FAST = 60 / 128, LAZY = 60 / 100; // seconds per beat: 8 bars last 15 s and 19.2 s

const kick = (rate) => knock(rate, { seconds: 0.4, thump: [1, 185, 47, 120], snap: [0.28, 3200, 4], drive: 1.9 });
function clap(rate) {
  const out = knock(rate, { seconds: 0.32, body: [[192, 0.5, 46], [331, 0.25, 26]] }), f = new Filter(rate, 1700, 0.8), h = new Filter(rate, 5200, 0.6);
  layer(out, rate, 0.8, (t) => { const x = noise(); return (f.band(x) + 0.5 * h.band(x)) * (t < 0.024 ? Math.exp(-(t % 0.012) / 0.005) : Math.exp(-(t - 0.024) / 0.075)); });
  return out;
}
// Hi-hats: several clashing high tones and noise, with everything low taken out
function hat(rate, fade) {
  const out = blank(rate, fade * 5), f = new Filter(rate, 7600, 0.8), tones = [2130, 2937, 3411, 4427, 5213, 6321];
  layer(out, rate, 1, (t) => {
    let x = noise() * 2.2;
    for (const hz of tones) x += (hz * t) % 1 < 0.5 ? 0.5 : -0.5;
    return f.high(x) * Math.exp(-t / fade) * Math.min(1, t * 2500);
  });
  return out;
}
function conga(rate, hz) { return knock(rate, { seconds: 0.25, body: [[hz, 1, 55], [hz * 1.6, 0.35, 22], [hz * 2.4, 0.15, 12]], snap: [0.25, 2200, 5] }); }

function* beat(rate) {
  const tape = new Tape(rate, FAST * 32, true), low = kick(rate), snare = clap(rate), step = FAST / 4;
  for (let bar = 0; bar < 8; bar++) {
    for (let k = 0; k < 16; k++) {
      const fill = bar === 7 && k >= 8, at = (bar * 16 + k) * step;
      if (k % 4 === 0 && !(fill && k === 12)) tape.put(low, at, 1);
      if (k % 8 === 4) tape.put(snare, at, 0.62);
      if ((bar % 4 === 3 && k === 14) || (bar % 2 && k === 15)) tape.put(snare, at, 0.22, 0, 1.12);
      if (fill && k > 8) tape.put(snare, at, 0.16 + (k - 8) * 0.05, 0, 1 + (k - 8) * 0.02);
    }
    yield;
  }
  return yield* tape.average(0.12, true);
}

function* tops(rate) {
  const tape = new Tape(rate, FAST * 16, true), step = FAST / 4, high = conga(rate, 392), low = conga(rate, 262), shut = hat(rate, 0.022);
  yield;
  const open = hat(rate, 0.085);
  yield;
  for (let k = 0; k < 64; k++) {
    const at = (k + (k % 2 ? 0.12 : 0)) * step, s = k % 16;
    tape.put(shut, at, [0.42, 0.2, 0.34, 0.24][k % 4] * between(0.85, 1.1), 0.25);
    if (k % 4 === 2) tape.put(open, at, 0.42, -0.25);
    if ([3, 6, 11].includes(s)) tape.put(high, at, 0.5, -0.55);
    if (s === 14 || (s === 8 && k > 32)) tape.put(low, at, 0.5, 0.5);
    yield;
  }
  yield* tape.hall(0.1, 0.7);
  return yield* tape.average(0.07);
}

const CHORDS = [[57, 60, 64, 67], [57, 60, 65, 67], [55, 60, 64, 67], [55, 59, 62, 67], [57, 60, 64, 67], [57, 60, 65, 69], [57, 60, 62, 65], [55, 59, 62, 67]];
const ROOTS = [33, 29, 36, 31, 33, 29, 38, 31];

function* bass(rate) {
  const tape = new Tape(rate, FAST * 32, true), step = FAST / 4;
  for (let bar = 0; bar < 8; bar++) {
    for (const [k, long, up] of [[0, 2, 0], [3, 2, 0], [6, 1.5, 0], [8, 2, 0], [11, 1.5, 0], [13, 1, 12], [14, 1.5, bar % 2 ? 7 : 0]]) {
      const hz = hertz(ROOTS[bar] + up);
      synth(tape.left, rate, (bar * 16 + k) * step, long * step * 0.9, hz, { voices: 2, spread: 0.07, hold: 0.55, fade: 0.14, release: 0.02, cut: 210, open: 1500, close: 0.075, q: 1.2 });
      synth(tape.left, rate, (bar * 16 + k) * step, long * step * 0.9, hz * 2, { kind: 'square', gain: 0.3, hold: 0.4, fade: 0.1, release: 0.02, cut: 700, q: 0.7 });
    }
    yield;
  }
  yield* tape.pump(FAST, 0.6);
  return yield* tape.average(0.12, true);
}

function* pad(rate) {
  const tape = new Tape(rate, FAST * 32, true);
  for (let bar = 0; bar < 8; bar++) {
    for (const n of [ROOTS[bar] + 12, ...CHORDS[bar]]) {
      tape.note(bar * FAST * 4, FAST * 3.9, hertz(n), { voices: 3, spread: 0.14, attack: 0.3, hold: 1, release: 0.28, cut: 750, open: 900, close: 0.9, q: 0.6 });
      yield;
    }
  }
  yield* tape.hall(0.45, 2.2);
  return yield* tape.average(0.08);
}

function* arp(rate) {
  const tape = new Tape(rate, FAST * 32, true), order = [0, 2, 1, 3, 2, 4, 3, 5, 4, 2, 3, 1, 5, 3, 4, 2];
  for (let k = 0; k < 128; k++) {
    const chord = CHORDS[k >> 4], n = order[k % 16], note = chord[n % 4] + (n > 3 ? 24 : 12);
    tape.note(k * FAST * 0.25, 0.08, hertz(note), { voices: 2, spread: 0.08, gain: [1, 0.55, 0.75, 0.6][k % 4], hold: 0, fade: 0.1, release: 0.03, cut: 900, open: 4200, close: 0.05, q: 1.3 });
    if (k % 4 === 3) yield;
  }
  yield* tape.echo(FAST * 0.75, 0.42, 4);
  yield* tape.pump(FAST, 0.3);
  yield* tape.hall(0.16, 1.4);
  return yield* tape.average(0.07);
}

// Bright chords on the off-beats, and a cymbal at the top of the loop
function* stab(rate) {
  const tape = new Tape(rate, FAST * 32, true);
  for (let bar = 0; bar < 8; bar++) {
    for (const [k, long, gain] of [[0, 1.6, 1], [3, 1.6, 0.85], [6, 1.6, 0.95], [10, 1.4, 0.8], [13, 1.4, 0.7]]) {
      for (const n of CHORDS[bar]) tape.note((bar * 16 + k) * FAST * 0.25, long * FAST * 0.25, hertz(n + 12), { voices: 4, spread: 0.2, gain, hold: 0.35, fade: 0.09, release: 0.05, cut: 1000, open: 5200, close: 0.09, q: 0.8 });
      yield;
    }
  }
  yield* cymbal(tape, 0, 1.6, 0.6);
  yield* tape.pump(FAST, 0.35);
  yield* tape.hall(0.25, 1.3);
  return yield* tape.average(0.08);
}

// The tune: [start, length, note] in sixteenths, bar by bar
const TUNE = [
  [[0, 3, 76], [3, 3, 81], [6, 2, 79], [8, 3, 76], [11, 1, 74], [12, 4, 76]],
  [[0, 3, 72], [3, 3, 77], [6, 2, 76], [8, 3, 72], [11, 1, 69], [12, 4, 72]],
  [[0, 3, 76], [3, 3, 79], [6, 2, 76], [8, 3, 74], [11, 1, 72], [12, 4, 74]],
  [[0, 3, 71], [3, 3, 74], [6, 2, 79], [8, 6, 74]],
  [[0, 3, 76], [3, 3, 81], [6, 2, 84], [8, 3, 83], [11, 1, 81], [12, 4, 79]],
  [[0, 3, 81], [3, 3, 84], [6, 2, 81], [8, 3, 79], [11, 1, 77], [12, 4, 76]],
  [[0, 3, 77], [3, 3, 81], [6, 2, 86], [8, 3, 84], [11, 1, 81], [12, 4, 77]],
  [[0, 3, 79], [3, 3, 81], [6, 2, 83], [8, 6, 86]],
  [[0, 6, 81], [6, 2, 76], [8, 7, 79]],
  [[0, 6, 81], [6, 2, 84], [8, 5, 81], [14, 2, 79]],
  [[0, 6, 79], [6, 2, 76], [8, 4, 72], [12, 4, 76]],
  [[0, 10, 74], [12, 2, 76], [14, 2, 79]],
  [[0, 3, 81], [3, 3, 81], [6, 2, 84], [8, 6, 88], [14, 2, 86]],
  [[0, 3, 84], [3, 3, 81], [6, 2, 77], [8, 5, 81], [14, 2, 79]],
  [[0, 2, 77], [2, 2, 79], [4, 2, 81], [6, 2, 84], [8, 4, 86], [12, 4, 84]],
  [[0, 3, 83], [3, 3, 86], [6, 2, 79], [8, 2, 81], [10, 2, 83], [12, 4, 86]],
];

function* lead(rate) {
  const tape = new Tape(rate, FAST * 64, true), step = FAST / 4;
  for (const [bar, notes] of TUNE.entries()) {
    for (const [k, long, n] of notes) {
      const at = (bar * 16 + k) * step, seconds = long * step * 0.88;
      tape.note(at, seconds, hertz(n - 12), { voices: 3, spread: 0.13, attack: 0.008, hold: 0.7, fade: 0.2, release: 0.05, cut: 1500, open: 3200, close: 0.14, q: 0.9, shake: 0.006, bend: 0.975 });
      tape.note(at, seconds, hertz(n), { kind: 'square', gain: 0.3, attack: 0.01, hold: 0.6, fade: 0.2, release: 0.05, cut: 3800, q: 0.7, shake: 0.006 });
      yield;
    }
  }
  yield* tape.echo(FAST * 0.75, 0.32, 3);
  yield* tape.hall(0.2, 1.6);
  return yield* tape.average(0.09);
}

// ---- Cricket: a slower, swinging street-party groove with a big two-headed drum, reeds, a plucked string and a flute

const SWING = 0.6; // where the second half of each beat falls
const swung = (bar, eighth) => (bar * 4 + (eighth >> 1) + (eighth % 2 ? SWING : 0)) * LAZY;

function* dhol(rate) {
  const tape = new Tape(rate, LAZY * 16, true), low = kick(rate);
  yield;
  const snap = clap(rate);
  yield;
  const jingles = hat(rate, 0.05);
  yield;
  const boom = knock(rate, { seconds: 0.35, thump: [1, 165, 88, 95], snap: [0.2, 1500, 6], drive: 1.6 });
  yield;
  const slap = (hz) => knock(rate, { seconds: 0.16, snap: [0.7, 3100, 12], body: [[hz, 0.7, 26], [hz * 1.51, 0.5, 16], [hz * 2.3, 0.3, 9]], drive: 1.4 }), tight = [slap(455), slap(470)];
  yield;
  for (let bar = 0; bar < 4; bar++) {
    for (let e = 0; e < 8; e++) {
      const at = swung(bar, e), last = bar === 3 && e > 3;
      if ([0, 5, 6].includes(e)) tape.put(boom, at, e ? 0.85 : 1, -0.12);
      tape.put(tight[e % 2], at, [1, 0.5, 0.75, 0.55, 0.9, 0.45, 0.6, 0.8][e] * 0.62, 0.22);
      if (e % 4 === 2 || last) tape.put(tight[0], at + LAZY * 0.8, 0.26, 0.22);
      if (e % 4 === 0) tape.put(low, at, 0.75);
      if (e % 4 === 2) tape.put(snap, at, 0.5);
      tape.put(jingles, at, e % 2 ? 0.42 : 0.2, -0.45);
      yield;
    }
  }
  yield* tape.hall(0.14, 0.9);
  return yield* tape.average(0.12);
}

const FIELD_CHORDS = [[57, 62, 65], [55, 60, 64], [57, 60, 65], [55, 59, 62], [57, 62, 65], [55, 60, 64], [55, 59, 62], [57, 62, 65]];
const FIELD_ROOTS = [38, 36, 41, 43, 38, 36, 43, 38];

function* fieldBass(rate) {
  const tape = new Tape(rate, LAZY * 32, true);
  for (let bar = 0; bar < 8; bar++) {
    for (const [e, long, up] of [[0, 0.8, 0], [3, 0.3, 0], [4, 0.5, 0], [5, 0.3, 7], [6, 0.5, 12], [7, 0.3, 0]]) {
      synth(tape.left, rate, swung(bar, e), long * LAZY, hertz(FIELD_ROOTS[bar] + up), { voices: 2, spread: 0.06, hold: 0.5, fade: 0.2, release: 0.03, cut: 260, open: 1100, close: 0.09, q: 1, bend: 0.96 });
    }
    yield;
  }
  return yield* tape.average(0.12, true);
}

function* reeds(rate) {
  const tape = new Tape(rate, LAZY * 32, true);
  for (let bar = 0; bar < 8; bar++) {
    for (const n of FIELD_CHORDS[bar]) {
      tape.note(bar * LAZY * 4, LAZY * 3.8, hertz(n), { kind: 'reed', voices: 2, spread: 0.08, gain: 0.35, attack: 0.08, hold: 1, release: 0.1, cut: 1300, q: 0.6 });
      for (const [e, long] of [[1, 0.28], [3, 0.28], [6, 0.4], [7, 0.28]]) tape.note(swung(bar, e), long * LAZY, hertz(n + 12), { voices: 3, spread: 0.1, attack: 0.01, hold: 0.5, fade: 0.12, cut: 1300, open: 3000, close: 0.12, q: 0.8, bend: 0.98 });
      yield;
    }
  }
  yield* tape.hall(0.22, 1.2);
  return yield* tape.average(0.08);
}

// A plucked string: a burst of noise running round and round, a little softer each time
function pluck(rate, hz, seconds) {
  const out = blank(rate, seconds), length = rate / hz - 0.5, whole = Math.floor(length), line = new Float32Array(whole), rest = length - whole, k = (1 - rest) / (1 + rest);
  for (let i = 0; i < whole; i++) line[i] = noise();
  const middle = line.reduce((a, b) => a + b, 0) / whole;
  for (let i = 0; i < whole; i++) line[i] -= middle; // or it would thump
  for (let i = 0, j = 0, last = 0, x1 = 0, y1 = 0; i < out.length; i++) {
    const x = (line[j] + last) * 0.4985;
    last = line[j];
    const y = k * (x - y1) + x1; // the part of a sample that is left over keeps it in tune
    x1 = x;
    y1 = y;
    out[i] = line[j] * Math.min(1, (out.length - i) / 400);
    line[j] = y;
    if (++j === whole) j = 0;
  }
  return even(out);
}

const RIFF = [[74, 74, 77, 74, 79, 77, 74, 72], [72, 72, 76, 72, 79, 76, 74, 72], [77, 77, 81, 77, 84, 81, 79, 77], [79, 0, 74, 71, 74, 79, 0, 0], 0, 0, 0, [74, 0, 77, 79, 81, 0, 0, 0]];
const FLUTE = [[4, 0, 1.6, 81], [4, 3, 0.8, 79], [4, 5, 0.5, 77], [4, 6, 0.9, 79], [5, 0, 1.6, 76], [5, 3, 0.4, 74], [5, 4, 1.6, 72], [6, 0, 0.6, 74], [6, 1, 0.4, 79], [6, 2, 1.4, 83], [6, 5, 0.4, 81], [6, 6, 0.9, 79]]; // bar, eighth, beats, note

function* streetTune(rate) {
  const tape = new Tape(rate, LAZY * 32, true);
  for (const [bar, notes] of RIFF.entries()) {
    for (let e = 0; notes && e < 8; e++) if (notes[e]) tape.put(pluck(rate, hertz(notes[e]), 0.7), swung(bar, e), e % 2 ? 0.55 : 0.8, 0.15);
    yield;
  }
  for (const [bar, e, long, n] of FLUTE) {
    tape.note(swung(bar, e), long * LAZY, hertz(n), { kind: 'flute', gain: 0.3, attack: 0.05, hold: 0.9, release: 0.08, cut: 4200, q: 0.7, shake: 0.011, bend: 0.95, air: 0.05 });
    yield;
  }
  yield* tape.echo(LAZY * 0.6, 0.3, 3);
  yield* tape.hall(0.2, 1.4);
  return yield* tape.average(0.09);
}

// ---------- Everything there is, in the order it is made ----------
// count: how many versions. gap: seconds before the same sound may start again. thin: loops with little treble need fewer samples.

const SOUNDS = {
  move: { make: jingle('move'), gap: 0.03 }, pick: { make: jingle('pick') }, back: { make: jingle('back') },
  smash: { make: (rate, i) => hit('smash', rate, i), count: 4 },
  clear: { make: (rate, i) => hit('clear', rate, i), count: 4 },
  drive: { make: (rate, i) => hit('drive', rate, i), count: 4 },
  drop: { make: (rate, i) => hit('drop', rate, i), count: 4 },
  serve: { make: (rate, i) => hit('serve', rate, i), count: 3 },
  whoosh: { make: whoosh, count: 3 },
  net: { make: net, count: 3 }, floor: { make: floor, count: 3 },
  step: { make: step, count: 4, gap: 0.09 }, squeak: { make: squeak, count: 3, gap: 0.2 },
  ready: { make: jingle('ready'), thin: 2 }, count: { make: jingle('count') }, go: { make: jingle('go'), thin: 2 },
  pad: { make: pad, thin: 3 }, arp: { make: arp, thin: 2 }, tops: { make: tops }, bass: { make: bass, thin: 3 },
  murmur: { make: murmur, thin: 2 },
  beat: { make: beat }, stab: { make: stab, thin: 2 }, lead: { make: lead, thin: 3 },
  point: { make: jingle('point'), count: 2, thin: 2 }, lost: { make: jingle('lost'), count: 2, thin: 2 }, perfect: { make: jingle('perfect'), thin: 2 },
  cheer0: { make: cheer(0), count: 2, thin: 2, gap: 0.5 }, cheer1: { make: cheer(1), count: 2, thin: 2, gap: 0.6 }, cheer2: { make: cheer(2), count: 2, thin: 2, gap: 1 },
  gasp: { make: gasp, count: 2, thin: 2, gap: 0.8 },
  clap0: { make: applause(0), count: 2, thin: 2, gap: 0.6 }, clap1: { make: applause(1), count: 2, thin: 2, gap: 0.6 }, clap2: { make: applause(2), thin: 2, gap: 1 },
  roar: { make: roar, thin: 2 },
  win: { make: jingle('win'), thin: 2 }, lose: { make: jingle('lose'), thin: 2 },
  whistle: { make: whistle, count: 3, thin: 2, gap: 1 }, horn: { make: horn, count: 2, thin: 2, gap: 3 }, drum: { make: drum, count: 2, thin: 2, gap: 4 },
  sweet: { make: (rate, i) => hit('sweet', rate, i), count: 3 }, dull: { make: (rate, i) => hit('dull', rate, i), count: 3 }, edge: { make: (rate, i) => hit('edge', rate, i), count: 3 },
  stumps: { make: stumps, count: 2, gap: 0.3 }, caught: { make: caught, count: 3 }, bounce: { make: bounce, count: 3 },
  // Only made when the cricket music is first asked for, to save the TV 12 MB of memory. The drums are ready first.
  dhol: { make: dhol, later: true }, fieldBass: { make: fieldBass, thin: 3, later: true }, reeds: { make: reeds, thin: 2, later: true }, streetTune: { make: streetTune, thin: 2, later: true },
};

// Makes them one by one. It stops often (yields nothing), and yields every sound that is finished.
function* makeAll(rate, later) {
  let n = 0;
  for (const [name, { make, count = 1, thin = 1, later: late = false }] of Object.entries(SOUNDS)) {
    for (let i = 0; i < count; i++) {
      seed = ++n * 7919;
      if (late !== later) continue;
      const sides = yield* make(rate / thin, i);
      yield { name, rate: rate / thin, sides };
    }
  }
  tables.clear();
  cast.clear();
}

// ---------- Playing ----------

// How loud each part of the music is: [when calm, at full energy, energy where it starts to change, energy where it is there]
const MUSIC = {
  menu: { tune: 'main', cut: [2400, 5200], parts: { pad: [1.3, 1.2, 0, 1], arp: [0.6, 1, 0, 1], bass: [0.42, 0.7, 0, 1], tops: [0.2, 0.5, 0, 1] } },
  rest: { tune: 'main', cut: [800, 1800], parts: { pad: [1.3, 1.3, 0, 1], arp: [0.4, 0.7, 0, 1], bass: [0.5, 0.75, 0, 1], beat: [0.36, 0.55, 0, 1] } },
  match: { tune: 'main', cut: [2000, 17000], parts: { beat: [0.7, 1, 0, 0.5], bass: [0.75, 0.95, 0, 0.5], pad: [0.55, 0.35, 0.3, 0.8], tops: [0, 0.72, 0.12, 0.4], stab: [0, 0.8, 0.3, 0.6], arp: [0, 0.75, 0.45, 0.75], lead: [0, 0.78, 0.62, 0.88] } },
  cricket: { tune: 'field', cut: [2200, 17000], parts: { dhol: [0.7, 1, 0, 0.5], fieldBass: [0.7, 0.95, 0, 0.5], reeds: [0, 0.85, 0.2, 0.5], streetTune: [0, 1, 0.45, 0.8] } },
};
const TUNES = { main: ['pad', 'arp', 'tops', 'bass', 'beat', 'stab', 'lead'], field: ['dhol', 'fieldBass', 'reeds', 'streetTune'] };
const MUSIC_LEVEL = 0.36;
const PAST_IT = 2500; // ms: a spoken line that had to wait longer than this is old news

const unit = (v, other) => (v >= 0 ? Math.min(1, v) : v < 0 ? 0 : other); // keeps 0..1, also when it's missing
const side = (v) => (v > -1 ? Math.min(1, v) : v <= -1 ? -1 : 0);
const wobble = (by) => 1 + (Math.random() * 2 - 1) * by;

function gainTo(context, out, value = 1) {
  const g = context.createGain();
  g.gain.value = value;
  g.connect(out);
  return g;
}

// A fixed number of places where short sounds can play. When all are taken, the one that is nearly over makes room.
class Channels {
  constructor(context, out, count) {
    this.context = context;
    this.list = Array.from({ length: count }, () => {
      const level = context.createGain();
      let pan;
      if (context.createStereoPanner) pan = context.createStereoPanner();
      else { // old Safari
        pan = context.createPanner();
        pan.panningModel = 'equalpower';
      }
      level.connect(pan);
      pan.connect(out);
      return { level, pan, source: null, end: 0 };
    });
  }

  play(buffer, gain, pan, speed) {
    const now = this.context.currentTime;
    let c = this.list[0];
    for (let i = 1; i < this.list.length; i++) if (this.list[i].end < c.end) c = this.list[i];
    if (c.source && c.end > now) c.source.stop();
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    c.level.gain.value = gain;
    if (c.pan.pan) c.pan.pan.value = pan;
    else c.pan.setPosition(pan, 0, 1 - Math.abs(pan));
    source.connect(c.level);
    source.start();
    c.source = source;
    c.end = now + buffer.duration / speed;
  }
}

// Loops that run side by side in step. A loop that is finished later joins in at the right place.
class Loops {
  constructor(context, out, names) {
    this.context = context;
    this.running = false;
    this.from = 0;
    this.timer = 0;
    this.parts = names.map((name) => ({ name, gain: gainTo(context, out, 0), buffer: null, source: null, level: 0 }));
  }

  add(name, buffer) {
    const part = this.parts.find((p) => p.name === name);
    if (!part) return;
    part.buffer = buffer;
    if (this.running) this.join(part);
  }

  join(part) {
    if (!part.buffer || part.source) return;
    const t = Math.max(this.from, this.context.currentTime + 0.03), s = this.context.createBufferSource();
    s.buffer = part.buffer;
    s.loop = true;
    s.connect(part.gain);
    s.start(t, (t - this.from) % s.buffer.duration);
    part.source = s;
    part.gain.gain.setTargetAtTime(part.level, this.context.currentTime, 0.5);
  }

  start() {
    clearTimeout(this.timer);
    this.timer = 0;
    if (this.running) return;
    this.running = true;
    this.from = this.context.currentTime + 0.05;
    for (const p of this.parts) this.join(p);
  }

  level(i, value, ease) {
    const p = this.parts[i];
    if (p.level === value) return;
    p.level = value;
    if (p.source) p.gain.gain.setTargetAtTime(value, this.context.currentTime, ease);
  }

  // Fades out, then stops for good so that it costs nothing
  stop(ease = 0.4) {
    if (!this.running || this.timer) return;
    for (let i = 0; i < this.parts.length; i++) this.level(i, 0, ease);
    this.timer = setTimeout(() => this.end(), ease * 7000);
  }

  end() {
    clearTimeout(this.timer);
    this.timer = 0;
    this.running = false;
    for (const p of this.parts) {
      if (p.source) p.source.stop();
      p.source = null;
    }
  }
}

export class Sound {
  // context: an AudioContext, or null for silence. Sounds that aren't made yet are simply not played.
  constructor(context) {
    this.context = context || null;
    this.muted = false;
    this.volume = { music: 1, voice: 1 };
    this.buffers = {};
    this.last = {}; // name -> when it last played, and which version
    this.tune = null;
    this.energy = 0;
    this.field = false; // the cricket music has been asked for
    this.excited = 0; // the crowd, 0..1
    this.line = null; // what the voice is saying now
    this.next = null; // the one line that may wait
    this.synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
    if (this.synth) this.synth.getVoices(); // browsers load their voices after the first time they are asked
    this.ready = Promise.resolve(); // when everything has been made
    if (!context) return;
    for (const name of Object.keys(SOUNDS)) { this.buffers[name] = []; this.last[name] = { at: -9, version: -1 }; }
    this.wire();
    this.ready = this.prepare(false);
  }

  // hits, menu sounds ------------------------------> safety -> master -> speakers
  // music, crowd -> dip (hits) -> hush (speech) -> limiter -^
  // The limiter looks ahead, which delays what goes through it by 6 ms, so the hits go round it.
  wire() {
    const c = this.context;
    this.master = gainTo(c, c.destination);
    const safety = c.createWaveShaper(), curveOut = new Float32Array(4097);
    for (let i = 0; i < 4097; i++) { // straight up to 0.7, then it bends, and it never gets past 0.97
      const x = (i / 2048 - 1) * 4, a = Math.abs(x);
      curveOut[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27));
    }
    safety.curve = curveOut;
    safety.connect(this.master);
    const into = gainTo(c, safety, 0.25); // the curve covers -4..4, so nothing can go past its ends
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.2;
    limiter.connect(gainTo(c, into, 0.55)); // takes back the 5 dB that a compressor adds by itself
    this.hush = gainTo(c, limiter);
    this.dip = gainTo(c, this.hush);
    this.crowdOut = gainTo(c, this.dip);
    this.musicOut = gainTo(c, this.dip, MUSIC_LEVEL);
    this.tunes = {};
    for (const name of Object.keys(TUNES)) {
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1500;
      filter.connect(this.musicOut);
      this.tunes[name] = { filter, loops: new Loops(c, filter, TUNES[name]) };
    }
    this.bed = new Loops(c, this.crowdOut, ['murmur', 'roar']);
    this.hits = new Channels(c, into, 8);
    this.chimes = new Channels(c, into, 4);
    this.stands = new Channels(c, this.crowdOut, 5);
  }

  prepare(later) {
    if (!this.context) return null; // it was closed in the meantime
    let rate = this.context.sampleRate;
    while (rate > 50000) rate /= 2;
    if (rate < 40000) rate = 44100;
    return new Promise((done) => {
      const here = () => { // no worker: a few milliseconds at a time, so the page never freezes
        const work = makeAll(rate, later);
        const slice = () => {
          const start = performance.now();
          while (performance.now() - start < 6) {
            const { value, done: end } = work.next();
            if (end) { done(); return; }
            if (value) { this.store(value); break; }
          }
          this.timer = setTimeout(slice, 4);
        };
        slice();
      };
      try {
        const worker = this.worker = new Worker(import.meta.url, { type: 'module', name: 'air-sports-sound' });
        worker.onmessage = ({ data }) => { if (data) this.store(data); else { worker.terminate(); done(); } };
        worker.onerror = () => { worker.terminate(); here(); };
        worker.postMessage([rate, later]);
      } catch { here(); }
    });
  }

  store({ name, rate, sides }) {
    const list = this.buffers[name];
    if (list.length >= (SOUNDS[name].count || 1)) return;
    const buffer = this.context.createBuffer(sides.length, sides[0].length, rate);
    for (let i = 0; i < sides.length; i++) buffer.getChannelData(i).set(sides[i]);
    list.push(buffer);
    for (const t of Object.keys(TUNES)) this.tunes[t].loops.add(name, buffer);
    this.bed.add(name, buffer);
  }

  play(channels, name, gain, pan = 0, speed = 1) {
    const c = this.context;
    if (!c || this.muted || c.state !== 'running') return false; // a sleeping context would play it all at once later
    const list = this.buffers[name], last = this.last[name];
    if (!list.length || c.currentTime - last.at < (SOUNDS[name].gap || 0.04)) return false;
    last.at = c.currentTime;
    if (list.length > 1) last.version = (last.version + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length; // never the same twice in a row
    else last.version = 0;
    channels.play(list[last.version], gain, pan, speed);
    return true;
  }

  // Music and crowd step back for a moment, so the hit is on top
  duck(depth, seconds) {
    const g = this.dip.gain, t = this.context.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - depth, t, 0.006);
    g.setTargetAtTime(1, t + seconds, 0.13);
  }

  hit(kind, power, pan) {
    const p = unit(power, 0.6), name = HITS[kind] ? kind : 'drive';
    if (this.play(this.hits, name, 0.62 + 0.38 * p, side(pan) * 0.7, (0.97 + 0.06 * p) * wobble(0.025))) this.duck(name === 'smash' ? 0.55 : 0.3, name === 'smash' ? 0.16 : 0.07);
  }

  whoosh(power, pan) {
    const p = unit(power, 0.6), list = this.buffers.whoosh, c = this.context;
    if (!c || this.muted || c.state !== 'running' || !list.length || c.currentTime - this.last.whoosh.at < 0.08) return;
    this.last.whoosh.at = c.currentTime;
    this.hits.play(list[Math.min(list.length - 1, Math.floor(p * 2.99))], 0.3 + 0.3 * p, side(pan) * 0.7, wobble(0.06));
  }

  net(pan) { if (this.play(this.hits, 'net', 0.8, side(pan) * 0.7, wobble(0.05))) this.duck(0.25, 0.1); }

  floor(pan) { this.play(this.hits, 'floor', 0.75, side(pan) * 0.7, wobble(0.05)); }

  step(pan) {
    const p = side(pan) * 0.7;
    if (this.play(this.hits, 'step', 0.3 + Math.random() * 0.15, p, wobble(0.08)) && Math.random() < 0.18) this.play(this.hits, 'squeak', 0.4 + Math.random() * 0.4, p, wobble(0.1));
  }

  // quality: 1 = the middle of the bat, 0 = the thinnest edge
  bat(quality, power) {
    const q = unit(quality, 0.7), p = unit(power, 0.6), name = q >= 0.66 ? 'sweet' : q >= 0.3 ? 'dull' : 'edge';
    if (this.play(this.hits, name, 0.65 + 0.35 * p, 0, (0.98 + 0.04 * p) * wobble(0.02))) this.duck(name === 'sweet' ? 0.5 : 0.25, name === 'sweet' ? 0.15 : 0.07);
  }

  stumps() { if (this.play(this.hits, 'stumps', 1, 0, wobble(0.03))) this.duck(0.55, 0.3); }

  catchBall() { if (this.play(this.hits, 'caught', 0.85, 0, wobble(0.05))) this.duck(0.3, 0.08); }

  bounceBall() { this.play(this.hits, 'bounce', 0.6, 0, wobble(0.06)); }

  ui(kind) { if (UI[kind] && this.play(this.chimes, kind, 0.8, 0) && (kind === 'win' || kind === 'go')) this.duck(0.5, kind === 'win' ? 2.4 : 0.4); }

  // The crowd that is always there. May be called on every frame.
  crowd(level) {
    if (!this.context) return;
    const v = unit(level, 0);
    if (v === this.excited || (Math.abs(v - this.excited) < 0.02 && v > 0 && v < 1)) return;
    this.excited = v;
    if (!v) { this.bed.stop(0.6); clearTimeout(this.later); this.later = 0; return; }
    this.bed.start();
    const ease = 0.45; // seconds: a crowd swells, it doesn't switch
    this.bed.level(0, 0.62 * Math.sqrt(v) * (1 - 0.45 * v), ease);
    this.bed.level(1, 0.66 * v ** 1.7, ease);
    if (!this.later) this.somewhere();
  }

  // Now and then a whistle, a horn or a drum from the far stands, more often when it's exciting
  somewhere() {
    this.later = setTimeout(() => {
      const pick = Math.random(), name = pick < 0.5 ? 'whistle' : pick < 0.72 ? 'horn' : 'drum';
      if (this.excited > 0.15) this.play(this.stands, name, (0.14 + 0.3 * this.excited) * wobble(0.3), (Math.random() * 2 - 1) * 0.6, name === 'whistle' ? wobble(0.12) : wobble(0.02));
      this.somewhere();
    }, (5 + Math.random() * 11 - this.excited * 3) * 1000);
  }

  cheer(size) {
    const s = unit(size, 0.6), n = s < 0.36 ? 0 : s < 0.72 ? 1 : 2;
    if (!this.play(this.stands, 'cheer' + n, 0.4 + 0.45 * s, 0, wobble(0.04))) return;
    if (n) this.play(this.stands, 'whistle', 0.22 + 0.2 * s, wobble(0.8) - 1, wobble(0.1));
  }

  gasp(size) { this.play(this.stands, 'gasp', 0.3 + 0.5 * unit(size, 0.6), 0, wobble(0.03)); }

  clap(size) {
    const s = unit(size, 0.5);
    this.play(this.stands, 'clap' + (s < 0.36 ? 0 : s < 0.72 ? 1 : 2), 0.35 + 0.4 * s, 0, wobble(0.03));
  }

  // kind: 'menu', 'match', 'rest', 'cricket' or null. energy 0..1. May be called on every frame.
  music(kind, energy) {
    const e = unit(energy, 0), name = MUSIC[kind] ? kind : null;
    if (!this.context || (name === this.tune && (e === this.energy || (Math.abs(e - this.energy) < 0.03 && e > 0 && e < 1)))) return;
    this.tune = name;
    this.energy = e;
    const m = MUSIC[name], now = this.context.currentTime;
    if (m && m.tune === 'field' && !this.field) {
      this.field = true;
      this.ready = this.ready.then(() => this.prepare(true));
    }
    for (const key in this.tunes) {
      const { loops, filter } = this.tunes[key];
      if (!m || m.tune !== key) { loops.stop(); continue; }
      loops.start();
      filter.frequency.setTargetAtTime(m.cut[0] * (m.cut[1] / m.cut[0]) ** e, now, 0.5);
      for (let i = 0; i < loops.parts.length; i++) {
        const p = m.parts[loops.parts[i].name];
        loops.level(i, p ? p[0] + (p[1] - p[0]) * unit((e - p[2]) / (p[3] - p[2]), 0) : 0, 0.55);
      }
    }
  }

  // ---- The voice

  // An English voice that lives on the device, so that it answers at once
  voice() {
    let best = null, most = -1;
    for (const v of this.synth.getVoices()) {
      const score = (/^en/i.test(v.lang) ? 8 : 0) + (v.localService ? 4 : 0) + (/^en[-_](GB|US|IN)/i.test(v.lang) ? 2 : 0) + (v.default ? 1 : 0);
      if (score > most) { best = v; most = score; }
    }
    return best;
  }

  // Says a line. Only one can wait, and a newer one takes its place. An urgent one is said straight away.
  say(text, urgent = false) {
    if (!this.synth || !text || this.muted || !this.volume.voice) return;
    if (!this.line) { this.speak(text); return; }
    if (!urgent) { this.next = { text, at: performance.now() }; return; }
    this.quiet();
    this.line = text;
    this.pause = setTimeout(() => this.speak(text), 60); // some browsers swallow a line that comes right after cancel()
  }

  speak(text) {
    const voice = this.voice();
    this.line = null;
    if (!voice) return;
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 1.08;
    u.volume = this.volume.voice;
    u.onstart = () => this.lower(true);
    u.onend = u.onerror = () => this.spoken(u);
    this.line = u; // also keeps it alive: browsers may throw away a line that nobody holds
    this.wait = setTimeout(() => { if (this.line === u) { this.synth.cancel(); this.spoken(u); } }, 2500 + String(text).length * 110); // some TVs never say that they're done
    this.synth.speak(u);
  }

  spoken(u) {
    if (this.line !== u) return;
    clearTimeout(this.wait);
    this.line = null;
    this.lower(false);
    const { next } = this;
    this.next = null;
    if (next && performance.now() - next.at < PAST_IT) this.speak(next.text);
  }

  quiet() {
    clearTimeout(this.wait);
    clearTimeout(this.pause);
    this.line = null;
    this.next = null;
    this.lower(false);
    if (this.synth) this.synth.cancel();
  }

  lower(on) { if (this.context) this.hush.gain.setTargetAtTime(on ? 0.45 : 1, this.context.currentTime, on ? 0.05 : 0.3); }

  // ---- Settings

  // muted: true or false. music, voice: true, false or a loudness 0..1.
  set({ muted, music, voice }) {
    if (muted !== undefined) this.muted = !!muted;
    if (music !== undefined) this.volume.music = Number(music);
    if (voice !== undefined) this.volume.voice = Number(voice);
    if (this.muted || !this.volume.voice) this.quiet();
    if (!this.context) return;
    const t = this.context.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 1, t, 0.02);
    this.musicOut.gain.setTargetAtTime(MUSIC_LEVEL * unit(this.volume.music, 1), t, 0.05);
  }

  // Call this inside a press: browsers only allow sound after one, and an iPhone stops it again after a phone call
  unlock() {
    if (!this.context) return;
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPhone: play even when it's switched to silent
    if (this.context.state !== 'running') this.context.resume();
    if (this.synth && !this.spokeOnce) {
      this.spokeOnce = true;
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      this.synth.speak(u);
    }
  }

  dispose() {
    this.quiet();
    if (!this.context) return;
    clearTimeout(this.timer);
    clearTimeout(this.later);
    if (this.worker) this.worker.terminate();
    for (const { loops } of Object.values(this.tunes)) loops.end();
    this.bed.end();
    this.master.disconnect();
    this.context = null;
  }
}

// This same file also runs as the background worker that makes the sounds
if (typeof WorkerGlobalScope !== 'undefined' && self.name === 'air-sports-sound') {
  self.onmessage = ({ data: [rate, later] }) => {
    for (const sound of makeAll(rate, later)) if (sound) self.postMessage(sound, sound.sides.map((s) => s.buffer));
    self.postMessage(null);
  };
}
