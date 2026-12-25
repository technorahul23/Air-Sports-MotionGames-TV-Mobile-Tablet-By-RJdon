// Finds swings in one player's wrist movement, on every camera frame.
// Positions are measured from the middle of the shoulders in "torsos" (shoulder to hip, about half a metre),
// so distance from the camera, body size, walking and jumping don't matter. y grows downwards: 0 = shoulders, 1 = hips.

export const TUNING = {
  moving: 2.5,        // torsos per second: the hand is doing something
  fast: { side: 7.2, up: 9.8, down: 9.2 }, // a real swing, in one step between two pictures
  held: { side: 5.2, up: 8.5, down: 8.2 }, // and over a tenth of a second. Lifting or lowering an arm stays below these
  travel: 0.35,       // how far the hand must have moved before a swing counts
  rise: 260,          // ms a swing may take to come up from its low point
  waist: 0.75,        // below this height a swing starts "from below the waist"
  above: -0.15,       // above this height it is "above the shoulder"
  tap: { speed: 3, up: 5.5, min: 0.38, max: 0.95, ms: 330, lowest: 0.72, head: 0.45, wait: 140, after: 750, quick: 150 },
  cool: 350,          // ms before the next swing can start. Taps wait longer (tap.after), because the hand is still coming back
  carry: 3,           // missing frames to bridge
  power: [5, 16],     // speeds for the weakest and strongest hit
};

const SIDES = { right: [12, 14, 16], left: [11, 13, 15] };

export class SwingDetector {
  constructor(hand = 'right', tuning = TUNING) { this.hand = hand; this.tuning = tuning; this.id = 0; this.reset(); }

  reset() { this.past = []; this.torso = 0; this.missed = 0; this.real = null; this.state = 'idle'; this.motion = null; this.tap = null; this.swing = null; this.recent = []; this.lastShot ??= -Infinity; this.gap ??= 40; }

  // Where the hand is now, [x, y] with x growing outwards on the playing side. null when it isn't seen.
  get spot() { const n = this.past[this.past.length - 1]; return n ? [this.hand === 'right' ? -n.x : n.x, n.y] : null; }

  // Returns a list of { kind: 'start' } and { kind: 'shot' } events. body is null when the player isn't visible.
  add(t, body) {
    const n = this.sample(t, body);
    if (!n) return [];
    const last = this.past[this.past.length - 1];
    this.past.push(n);
    if (this.past.length > 30) this.past.shift();
    if (!last) return [];
    if (n.t - last.t < 200) this.gap += 0.1 * (n.t - last.t - this.gap); // the usual time between frames
    const out = [];
    if (this.state === 'cool') this.cooling(n);
    else if (this.state === 'swing') this.swinging(n, out);
    else this.watching(n, last, out);
    return out;
  }

  // Where the wrist is, and how fast. A blurred wrist is carried on for up to 3 frames from the elbow and last speed.
  sample(t, body) {
    const [, elbow, wrist] = SIDES[this.hand];
    const last = this.past[this.past.length - 1];
    if (body) this.torso = this.torso ? this.torso + 0.1 * (body.torso - this.torso) : body.torso;
    const at = (q) => ({ x: (q.x - body.shoulders.x) / this.torso, y: (q.y - body.shoulders.y) / this.torso });
    const arm = body && body.p[elbow].v > 0.4 ? at(body.p[elbow]) : null;
    if (body && body.p[wrist].v > 0.25) {
      const p = at(body.p[wrist]);
      const from = this.real;
      const bridged = this.missed > 0;
      this.missed = 0;
      if (last && from && t > from.t) {
        const dt = (t - from.t) / 1000;
        const vx = (p.x - from.x) / dt, vy = (p.y - from.y) / dt;
        this.real = { t, ...p, vx, vy, speed: Math.hypot(vx, vy), at: (t + from.t) / 2, real: true, bridged, step: t - from.t, from: { x: from.x, y: from.y }, arm };
      } else this.real = { t, ...p, vx: 0, vy: 0, speed: 0, at: t, real: true, arm };
      return this.real;
    }
    if (!last || ++this.missed > this.tuning.carry) { this.reset(); this.real = null; return null; }
    const dt = (t - last.t) / 1000;
    const base = arm && last.arm ? { x: last.x + arm.x - last.arm.x, y: last.y + arm.y - last.arm.y } : last;
    const own = arm && last.arm ? 0.5 : 1; // the elbow already explains part of the movement
    return { t, x: base.x + last.vx * dt * own, y: base.y + last.vy * dt * own, vx: last.vx * 0.9, vy: last.vy * 0.9, speed: last.speed * 0.9, at: t, real: false, arm: arm || last.arm };
  }

  // Under 20 FPS, or after lost frames, a swing is averaged over a longer step, so the same swing measures slower.
  // This is about what it would have measured at full speed.
  fair(n) { return n.speed / Math.max(n.bridged ? 0.55 : 0.7, Math.min(1, 52 / Math.max(this.gap, n.step || 0))); }

  // A slow camera easily misses the lowest point
  get waist() { return this.tuning.waist - (this.gap > 80 ? 0.08 : 0); }

  limit(n) {
    const { fast } = this.tuning;
    return Math.abs(n.vx) > Math.abs(n.vy) ? fast.side : n.vy < 0 ? fast.up : fast.down;
  }

  // A good camera measures speed well enough to trust a slightly slower swing too
  isFast(n) { return this.fair(n) >= this.limit(n) * Math.min(1, Math.max(0.9, Math.max(this.gap, n.step || 0) / 62)); }

  // The speed of one step can mislead: the tracker lags and catches up in a jump, and a step may be long or short.
  // So the hand must also get far enough in a tenth of a second, at some point in the last few pictures.
  held(n) {
    const { side, up, down } = this.tuning.held;
    const allow = Math.max(0.8, 1 - 0.006 * Math.max(0, this.gap - 50)); // straight lines between few pictures cut the corners
    const at = (t) => {
      const i = this.past.findIndex((q) => q.t >= t), b = this.past[i], a = this.past[i - 1];
      if (!b || !a) return b || n;
      const f = (t - a.t) / (b.t - a.t);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    };
    for (let t = n.t; t >= n.t - Math.max(80, 1.2 * this.gap, n.t - this.past[this.past.length - 2].t); t -= 10) {
      const a = at(t - 100), b = at(t), dx = b.x - a.x, dy = b.y - a.y;
      if (Math.hypot(dx, dy) * 10 >= (Math.abs(dx) > Math.abs(dy) ? side : dy < 0 ? up : down) * allow) return true;
    }
    return false;
  }

  // Was the hand above the shoulder shortly before this moment?
  wasHigh(now) { return this.past.some((q) => q.t <= now && now - q.t <= 350 && q.y < this.tuning.above); }

  // A flat swing whose arm hangs down for a moment as it passes the body. Just before the low point the hand was
  // out to one side at chest height, and now it is as high on the other side. That's a drive, not a swing from below.
  dipped(low, n) {
    return this.past.some((q) => q.t < low && low - q.t <= 260 && q.y < 0.5 && Math.abs(n.x - q.x) > 0.8 && Math.abs(n.y - q.y) < 0.5 * Math.abs(n.x - q.x));
  }

  // Remembers a swing's fastest moment, and its fastest moment coming down from above the shoulder
  note(q) {
    const s = this.swing;
    if (!q.real) return;
    if (q.speed > s.peak.speed) s.peak = q;
    const down = !s.below && q.vy > 0.5 * q.speed && this.fair(q) >= this.tuning.fast.down * 0.85 && this.wasHigh(q.t);
    if (down && (!s.down || q.speed > s.down.speed)) s.down = q;
  }

  cooling(n) {
    if (n.t < this.until || n.speed > this.tuning.moving * 1.4) return;
    this.state = 'idle';
    this.motion = null;
  }

  // Is this really a swing, or one wild point from the tracker? A wild point comes back to where it was.
  isSwing(n, last, along) {
    const k = this.tuning, [earlier, before] = this.past.slice(-4);
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    if (!n.real || this.past.length < 4) return false;
    if (this.isFast(n)) {
      if (along && last.speed >= Math.max(k.moving, n.speed * 0.4)) return true; // speeding up
      if (last.y < k.above && last.speed >= 4 && n.vy > 0 && gap(n, before) > 0.6) return true; // a smash turning over the top
    }
    if (!last.real || !this.isFast(last)) return false;
    if (last.bridged) return gap(n, last.from) > 0.6 * gap(last, last.from); // found again after lost frames, and it stayed there
    // Out and straight back, about as fast both ways: the point in between was wrong. A smash turns round too, but above the shoulder
    // and slower on the way up. At 10 pictures a second a hand really can do this between two pictures.
    const back = before.vx * last.vx + before.vy * last.vy < -0.5 * before.speed * last.speed, over = before.y < k.above && last.vy > 0;
    const calm = !over && gap(last, earlier) / (last.t - earlier.t) < 0.005; // without that point, the hand was too slow for a swing
    if (before.real && back && last.t - before.t < 90 && (calm || before.speed > (over ? 0.8 : 0.6) * last.speed)) return false;
    const leap = gap(last, before);
    if (last.t - before.t >= 45 && leap > 0.7 && gap(n, before) > 0.8 * leap) return true; // seen in one step, and it didn't come back
    // Carrying on the same way, and not just coming back from a wild point
    return along && n.speed >= k.moving && gap(last, earlier) > Math.max(0.35 * leap, 0.5 * gap(before, earlier));
  }

  watching(n, last, out) {
    const k = this.tuning, m = this.motion;
    const along = n.vx * last.vx + n.vy * last.vy > 0;
    const swing = this.isSwing(n, last, along) && this.held(n);
    if (n.speed < k.moving && !swing) { this.finish(last, n.t); this.motion = null; }
    else {
      const step = Math.hypot(n.x - last.x, n.y - last.y);
      if (!m || (!along && !swing)) {
        this.finish(last, n.t);
        this.motion = { from: last, t0: last.t, travel: step, peak: n };
      } else {
        m.travel += step;
        if (n.speed > m.peak.speed) m.peak = n;
      }
      if (swing && this.motion.travel >= k.travel) {
        this.tap = null;
        this.state = 'swing';
        // "Below" is about where the hand set off, not where a smash ends up
        const { t0, peak } = this.motion, back = Math.max(150, 2.5 * this.gap); // a slow camera has few pictures to look back on
        const flat = this.dipped(t0, n), low = this.past.some((q) => q.t <= t0 && t0 - q.t <= back && q.y > k.waist);
        this.swing = { id: ++this.id, t: n.t, peak, down: null, flat, low: low || this.past.some((q) => q.t > t0 && q.y > this.waist), below: !flat && low };
        this.note(last);
        out.push({ kind: 'start', id: this.id, at: n.at });
        this.swinging(n, out);
        return;
      }
    }
    if (this.tap && n.t >= this.tap.due) {
      const { from, peak, rising } = this.tap;
      this.tap = null;
      if (n.speed > 3.6 || !this.isTap(from, n, peak, rising)) return; // it was the wind-up of a bigger swing
      out.push({ kind: 'start', id: ++this.id, at: peak.at });
      this.swing = { id: this.id };
      this.end('drop', peak, n.t, out);
    }
  }

  // A movement has just ended. Was it a gentle tap? Wait a moment first, in case it was only a wind-up.
  finish(end, now) {
    const m = this.motion, k = this.tuning.tap;
    if (!m) return;
    this.recent = this.recent.filter((q) => now - q < 700);
    const { peak } = m, speed = this.fair(peak), wild = speed >= this.limit(peak), down = peak.vy > Math.abs(peak.vx);
    const more = now - this.recent[this.recent.length - 1] < 100; // the tracker can split one movement into pieces
    if (m.travel > 0.18 && (more || !wild)) { if (more) this.recent.pop(); this.recent.push(now); }
    const rising = peak.vy < -0.5 * peak.speed;
    if (speed < (rising ? k.up : k.speed) || (down ? speed > 1.3 * this.limit(peak) : wild) || end.t - m.t0 > k.ms) return; // a brisk tap down is still a tap
    if (m.t0 - this.lastShot < k.after || this.recent.length > 2) return; // too soon, or a rhythm like running
    if (this.tap && m.travel < 0.25 && speed < this.fair(this.tap.peak)) return; // only a wobble after the tap
    // Where the hand set off. A lagging tracker can make it seem to stop halfway, so go back for as long as it went the same way.
    let i = this.past.findIndex((q) => m.t0 - q.t <= Math.max(75, 1.4 * this.gap));
    const same = (q) => q.speed > 1.2 && q.vx * peak.vx + q.vy * peak.vy > 0.7 * q.speed * peak.speed;
    while (i > 0 && m.t0 - this.past[i].t < 200 && same(this.past[i])) i--;
    const from = this.past[i] || m.from;
    this.tap = { from, peak, rising, due: now + k.wait };
  }

  // Judged from where the hand set off to where it came to rest, because the tracker softens small movements.
  // Taps end in front of the body. Wind-ups end low, out to the side or across it. Scratching ends at the head.
  isTap(from, end, peak, rising) {
    const k = this.tuning.tap;
    const side = this.hand === 'right' ? -1 : 1; // side * x is positive on the playing side of the body
    const dx = end.x - from.x, dy = end.y - from.y, net = Math.hypot(dx, dy);
    const toHead = (q) => Math.hypot(q.x, q.y + 0.5);
    if (net < k.min || net > k.max || end.y > k.lowest || from.y > 0.9 || side * end.x < -0.15) return false;
    if (dx * peak.vx + dy * peak.vy < 0.5 * net * peak.speed) return false; // it wandered off another way
    if (this.past.some((q) => q.t > from.t && q.y > 0.9)) return false; // down to the hip and back
    if (toHead(end) < k.head || toHead(from) < 0.4 || this.past.some((q) => end.t - q.t < 900 && toHead(q) < 0.35) || (rising && end.y < -0.1)) return false;
    if (side * dx > 0.7 * net && side * from.x > -0.1) return false;
    // A tap is quick. Calmly lowering or folding an arm covers the main part of the way more slowly.
    const way = (q) => ((q.x - from.x) * dx + (q.y - from.y) * dy) / (net * net);
    const passes = (f) => {
      const i = this.past.findIndex((q) => q.t > from.t && way(q) >= f), b = this.past[i], a = this.past[i - 1];
      return a ? a.t + ((b.t - a.t) * (f - way(a))) / (way(b) - way(a) || 1) : from.t;
    };
    return passes(0.85) - passes(0.15) <= k.quick + 0.6 * Math.max(0, this.gap - 50); // a slow camera can't time it as closely
  }

  swinging(n, out) {
    const s = this.swing;
    const since = n.t - s.t;
    this.note(n);
    // From below the waist to above the shoulder in one go is a high clear, also when it began higher or crosses the body
    if (n.real && n.y > this.waist) s.low = true;
    if (s.low && !s.down && n.real) {
      if (n.y < this.tuning.above) { this.end('clear', s.peak, n.t, out); return; }
      if (n.vy < -this.tuning.moving && since <= this.tuning.rise) return; // still on its way up
    }
    const slowing = n.speed < s.peak.speed * 0.8;
    const rising = s.peak.vy < -0.5 * s.peak.speed;
    if (s.down && (n.speed < s.down.speed * 0.9 || n.t - s.down.t >= 60)) this.end('smash', s.down, n.t, out);
    else if (s.down) return;
    else if (s.below && rising) { if (slowing || since > 140) this.end('clear', s.peak, n.t, out); }
    else if (rising && !s.flat && this.wasHigh(n.t) && since < 280) return; // going up overhead: a smash may follow
    else if (slowing || since > 140) this.end('drive', s.peak, n.t, out);
  }

  end(type, peak, t, out) {
    const [weak, strong] = this.tuning.power;
    out.push({
      kind: 'shot', id: this.swing.id, type, at: peak.at,
      power: Math.min(1, Math.max(0, (peak.speed - weak) / (strong - weak))),
      dir: Math.max(-1, Math.min(1, -peak.vx / (peak.speed || 1))), // -1 = the player's left, 1 = their right
      speed: peak.speed,
    });
    this.state = type === 'drop' ? 'idle' : 'cool'; // a real swing right after a tap still counts
    this.lastShot = t;
    this.until = t + this.tuning.cool;
    this.swing = null;
    this.motion = null;
  }
}
