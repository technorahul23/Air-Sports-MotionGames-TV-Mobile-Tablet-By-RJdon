// Everything between the tracker's points and the game: calibration, who is who, smoothing, swings and body movement.
// Pure logic, so tests and saved recordings run exactly what the phone runs.
import { readBody, Players, Smoother } from './body.js';
import { SwingDetector } from './swing.js';
import { BatDetector } from './bat.js';
import { Calibration } from './calibrate.js';
import { MotionReader } from './motion.js';

const AWAY = 1000; // ms out of view before the player is asked back
const CLOSE = 4000; // the same for somebody who has stepped forward on purpose: that is part of the game
// Walking up to the camera leaves only the shoulders in the picture
const hipsSeen = (b) => [23, 24].some((i) => b.p[i].v > 0.4 && Math.abs(b.p[i].y) < 0.5);
const shouldersSeen = (b) => [11, 12].every((i) => b.p[i].v > 0.4 && Math.abs(b.p[i].y) < 0.5);

export class Pipeline {
  constructor({ count = 1, hands = ['right', 'right'], sport = 'badminton' } = {}) {
    this.count = count;
    this.detectors = hands.map((h) => (sport === 'cricket' ? new BatDetector(h) : new SwingDetector(h)));
    this.recalibrate();
  }

  recalibrate() {
    this.ready = false;
    this.calibration = new Calibration(this.count);
    this.players = new Players(this.count);
    this.smoothers = [new Smoother(this.count), new Smoother(this.count)];
    this.motion = [new MotionReader(), new MotionReader()];
    this.seenAt = [0, 0];
    this.bodyAt = [0, 0];
    this.frontAt = [-CLOSE, -CLOSE]; // when each one was last seen standing in front, by the shoulders alone
    this.detectors.forEach((d) => d.reset());
  }

  // Everyone is in place: remember who is who.
  begin(bodies, t) {
    this.ready = true;
    this.players.lock(bodies, t);
    this.seenAt = [t, t];
    bodies.forEach((b, i) => this.motion[i].reset(b, t));
  }

  setHand(player, hand) { this.detectors[player].hand = hand; this.detectors[player].reset(); }

  // poses: one list of 33 points per person. missing: who has been out of view for a while, or -1. near: they are, because they stand too close.
  frame(t, poses, aspect, light = null) {
    const bodies = poses.filter((p) => p.length === 33).map((p) => readBody(p, aspect));
    const events = [], moves = [];
    let calibration = null, now;
    if (this.ready) now = this.players.assign(bodies, t);
    else {
      const order = bodies.sort((a, b) => b.center.x - a.center.x).slice(0, this.count);
      calibration = this.calibration.update(t, order, aspect, light);
      now = [order[0] || null, order[1] || null];
      if (calibration.done) this.begin(order, t);
    }
    const players = now.slice(0, this.count).map((body, i) => {
      if (body) this.bodyAt[i] = t;
      if (body && hipsSeen(body)) this.seenAt[i] = t;
      else if (body && shouldersSeen(body) && this.motion[i].state.z > 0.3) this.frontAt[i] = t;
      if (this.ready) {
        for (const e of this.detectors[i].add(t, body)) events.push({ player: i, ...e });
        for (const e of this.motion[i].add(t, body)) moves.push({ player: i, at: t, ...e });
      }
      return body ? this.smoothers[i].next(body, t) : null;
    });
    const missing = this.ready ? players.findIndex((p, i) => t - this.seenAt[i] > (t - this.frontAt[i] < 300 ? CLOSE : AWAY)) : -1;
    return { players, bodies: this.motion.map((m) => m.state), events, moves, calibration, missing, near: missing >= 0 && t - this.bodyAt[missing] <= AWAY };
  }
}
