// How a shuttle flies: very fast off the racket, then heavy drag and a steep fall.
// Metres and seconds. The whole flight is worked out at the moment of the hit, so the game always knows where it will be.
export const NET = 1.55, HALF = 6.7, SINGLES = 2.59, DOUBLES = 3.05;
const G = 9.81, DRAG = G / 6.8 ** 2; // a falling shuttle never gets faster than 6.8 m/s
const STEP = 1 / 120, MAX = 480;
const rad = Math.PI / 180;

export class Flight {
  constructor() {
    this.x = new Float32Array(MAX);
    this.y = new Float32Array(MAX);
    this.z = new Float32Array(MAX);
    this.t = new Float32Array(MAX); // when each point is reached, in seconds after the hit
    this.n = 0;
    this.speed = 0;       // off the racket, m/s
    this.over = -1;       // the point just past the net, -1 when it never gets there
    this.clears = 0;      // how far above the net it passed
    this.at = 0;          // the point last asked for
  }

  // Follows it from the hit to the floor. dry = only find out where it lands.
  fly(x, y, z, vx, vy, vz, dry = false) {
    const side = Math.sign(z) || 1;
    let n = 0;
    this.over = -1;
    this.clears = 0;
    this.speed = Math.hypot(vx, vy, vz);
    for (; n < MAX; n++) {
      if (!dry) { this.x[n] = x; this.y[n] = y; this.z[n] = z; this.t[n] = n * STEP; }
      if (y <= 0 && n) break;
      const slow = 1 / (1 + DRAG * Math.hypot(vx, vy, vz) * STEP);
      vx *= slow; vz *= slow;
      vy = vy * slow - G * STEP;
      const nz = z + vz * STEP;
      if (this.over < 0 && nz * side <= 0) {
        const f = z / (z - nz), h = y + vy * STEP * f, w = x + vx * STEP * f;
        this.over = n + 1;
        this.clears = h - NET + 0.026 * (1 - Math.min(1, Math.abs(w) / DOUBLES)); // the net hangs a little in the middle
        if (this.clears < 0 && Math.abs(w) < DOUBLES) { vx *= 0.06; vz *= -0.05; vy = Math.min(0, vy) * 0.2; this.over = -2; } // into the net
      }
      x += vx * STEP; y += vy * STEP; z += vz * STEP;
    }
    this.n = Math.min(n + 1, MAX);
    this.endX = x; this.endZ = z;
    this.at = 0;
    return this;
  }

  get netted() { return this.over === -2; }
  get time() { return this.t[this.n - 1]; }

  // Plays it slower or faster. It reaches the point "meet" at full speed. After it, it hangs for a moment (ease = its speed
  // then, 1 = no change), so that a late swing still finds it.
  pace(rate, meet = -1, ease = 1, after = 0.2) {
    let t = 0;
    const m = meet * STEP;
    for (let i = 0; i < this.n; i++) {
      this.t[i] = t;
      const past = i * STEP - m;
      t += STEP / (meet >= 0 && past >= 0 && past < after ? rate * (ease + (1 - ease) * (past / after) ** 2) : rate);
    }
  }

  // Where it is t seconds after the hit, into out {x, y, z}
  place(t, out) {
    let i = this.at;
    if (this.t[i] > t) i = 0;
    while (i < this.n - 2 && this.t[i + 1] < t) i++;
    this.at = i;
    const f = Math.min(1, Math.max(0, (t - this.t[i]) / (this.t[i + 1] - this.t[i])));
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * f;
    out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * f;
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * f;
    return out;
  }
}

const trial = new Flight();
const cast = (f, from, dx, dz, speed, climb, dry) => {
  const flat = Math.cos(climb) * speed;
  return f.fly(from.x, from.y, from.z, dx * flat, Math.sin(climb) * speed, dz * flat, dry);
};
const reach = (from, dx, dz, speed, climb) => { cast(trial, from, dx, dz, speed, climb, true); return trial.netted ? 0 : (trial.endX - from.x) * dx + (trial.endZ - from.z) * dz; };

// The speed (or the climb) that makes it land at that distance
function solve(want, low, high, far) {
  for (let i = 0; i < 16; i++) { const mid = (low + high) / 2; if (far(mid) < want) low = mid; else high = mid; }
  return (low + high) / 2;
}

// Works out a shot into flight f. from {x, y, z}, to {x, z} on the floor, power 0..1. Returns f.
// soft: for shots at people. Easier levels get a softer smash and drive and a higher clear and drop, so that the shuttle takes
// longer to arrive while it still flies at its real speed. { hard: [least, most] m/s, flat: m/s, high: [overhead, from below], loop: degrees, least: s }
export function launch(f, type, from, to, power, soft = null) {
  let dx = to.x - from.x, dz = to.z - from.z;
  const want = Math.hypot(dx, dz) || 1;
  dx /= want; dz /= want;
  const lob = (deg) => { // from close to the net it goes up as steeply as it must
    for (; ; deg += 8) { cast(f, from, dx, dz, solve(want, 2, 130, (s) => reach(from, dx, dz, s, deg * rad)), deg * rad, false); if (!f.netted || deg > 70) return f; }
  };
  if (type === 'clear') return lob(soft ? soft.high[from.y > 1.5 ? 0 : 1] : (from.y > 1.5 ? 38 : 50) - 8 * power); // not as high as real ones, so it stays in the picture
  if (type === 'serve') return lob(44);
  if (type === 'low') { lob(24); return f.clears < 0.08 ? lob(38) : f; }
  if (type === 'drop') {
    for (const deg of DROPS) { if (deg < (soft ? soft.loop : -9) || (deg < 25 && from.y < 1.7)) continue; lob(deg); if (f.clears > 0.07) break; } // the flattest that still gets over
    return f;
  }
  // Smash and drive: as fast as the power says, at the angle that lands there and clears the net. Slower or deeper if it must be.
  let speed = type === 'smash' ? (soft ? soft.hard[0] + (soft.hard[1] - soft.hard[0]) * power : 46 + 44 * power) : soft ? soft.flat : 24 + 20 * power;
  if (soft) { // from close to the net even a soft one would be there in no time: slower still, or in an arc. A smash stays a flat line
    speed = Math.min(speed, (Math.exp((Math.abs(from.z) + 3.9) * DRAG) - 1) / (DRAG * (type === 'smash' ? Math.min(0.75, 0.75 * soft.least) : 0.76 * soft.least))); // how fast a shuttle may start that takes this long to the middle of the other side
    if (speed < 13) return lob(Math.max(30, soft.loop));
  }
  for (let i = 0; i < 12; i++) {
    const climb = solve(want, -50 * rad, (soft ? 42 : 32) * rad, (c) => reach(from, dx, dz, speed, c));
    if (soft && climb > 30 * rad) break;
    cast(f, from, dx, dz, speed, climb, false);
    if (f.clears > (type === 'smash' ? 0.05 : 0.12)) return f;
    speed *= 0.9;
  }
  return lob(soft ? Math.max(30, soft.loop) : 40);
}
const DROPS = [-4, 6, 16, 28, 42, 56, 68];
