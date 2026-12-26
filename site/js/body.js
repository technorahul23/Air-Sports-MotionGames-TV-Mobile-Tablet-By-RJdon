// Turns the tracker's 33 points into bodies, keeps each player's identity, and smooths what is drawn.
// Units: 1 = the height of the picture, with 0,0 in its middle. x grows to the picture's right, which is the player's left.

// The 13 points that are sent to the TV and drawn.
export const KEY = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const BONES = [[1, 2], [1, 3], [3, 5], [2, 4], [4, 6], [1, 7], [2, 8], [7, 8], [7, 9], [9, 11], [8, 10], [10, 12]];

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function readBody(landmarks, aspect) {
  const p = landmarks.map((q) => ({ x: (q.x - 0.5) * aspect, y: q.y - 0.5, v: q.visibility ?? 1 }));
  const shoulders = mid(p[11], p[12]), hips = mid(p[23], p[24]);
  return { p, shoulders, hips, center: mid(shoulders, hips), torso: Math.max(0.02, far(shoulders, hips)) };
}

// Follows each player by where they are and how big they are. Arms play no part, so crossing them can't swap players.
export class Players {
  constructor(count) { this.count = count; this.slots = [null, null]; }

  // Player 1 stands on the left as you face the TV, which is the right-hand side of the camera's picture.
  lock(bodies, t) {
    const order = [...bodies].sort((a, b) => b.center.x - a.center.x);
    this.slots = [0, 1].map((i) => (i < this.count && order[i] ? { ...order[i].center, vx: 0, vy: 0, torso: order[i].torso, t } : null));
  }

  assign(found, t) {
    const bodies = [];
    for (const b of found) if (!bodies.some((o) => far(o.center, b.center) < 0.5 * o.torso)) bodies.push(b); // the same person twice
    const cost = (slot, b) => {
      if (!slot || !b) return Infinity;
      const gap = Math.min(300, t - slot.t);
      const moved = Math.hypot(b.center.x - slot.x - slot.vx * gap, b.center.y - slot.y - slot.vy * gap) / slot.torso;
      const size = Math.abs(Math.log(b.torso / slot.torso));
      return t - slot.t < 1500 && moved > 2.5 ? Infinity : moved + size; // nobody jumps that far in one step
    };
    const result = [null, null];
    if (this.count === 1) {
      result[0] = bodies.reduce((best, b) => (cost(this.slots[0], b) < cost(this.slots[0], best) ? b : best), null);
    } else {
      let best = Infinity;
      const pool = [bodies[0] || null, bodies[1] || null];
      for (const pair of [pool, [pool[1], pool[0]]]) {
        const sum = [0, 1].reduce((s, i) => s + Math.min(cost(this.slots[i], pair[i]), 50), 0);
        if (sum < best) { best = sum; [0, 1].forEach((i) => { result[i] = cost(this.slots[i], pair[i]) < Infinity ? pair[i] : null; }); }
      }
    }
    result.forEach((b, i) => {
      const s = this.slots[i];
      if (!b || !s) return;
      const dt = Math.max(1, t - s.t), k = 0.3;
      s.vx += k * ((b.center.x - s.x) / dt - s.vx);
      s.vy += k * ((b.center.y - s.y) / dt - s.vy);
      s.torso += 0.05 * (b.torso - s.torso);
      s.x = b.center.x;
      s.y = b.center.y;
      s.t = t;
    });
    return result;
  }
}

// One Euro filter: steady when still, hardly any lag when fast. "size" makes speed relative to the player.
class OneEuro {
  constructor(calm, eager) { this.calm = calm; this.eager = eager; this.t = null; }
  next(value, t, size) {
    if (this.t === null || t - this.t > 300) { this.t = t; this.x = value; this.dx = 0; return value; }
    const dt = Math.max(0.001, (t - this.t) / 1000);
    const blend = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.dx += blend(6) * ((value - this.x) / dt / size - this.dx);
    this.x += blend(this.calm + this.eager * Math.abs(this.dx)) * (value - this.x);
    this.t = t;
    return this.x;
  }
}

// With one player the tracker already smooths a little by itself, so there is less left to do here. With two it doesn't.
export class Smoother {
  constructor(count = 1) { const make = () => (count > 1 ? new OneEuro(1.6, 2) : new OneEuro(2, 5)); this.filters = KEY.map(() => [make(), make()]); }
  next(body, t) {
    return KEY.map((k, i) => {
      const q = body.p[k];
      return { x: this.filters[i][0].next(q.x, t, body.torso), y: this.filters[i][1].next(q.y, t, body.torso), ok: q.v > 0.4 };
    });
  }
}
