// The lesson on the badminton court: a coach and your own player next to each other, both seen from behind, so right is right.
// The coach shows each swing slowly and at real speed along an arrow from START to END. Then the player does it, and the shuttle leaves at once.
// What is right, and when it goes on, is decided where the camera is (QuickLesson in ../shottest.js); this only shows it. Made when the lesson opens, and gone after it.
import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3,
} from '../../lib/three/three.module.js';
import { Athlete } from './athlete.js';
import { B } from './athlete-body.js';
import { Puppet } from './puppet.js';
import { Flight, launch } from './shuttle.js';
import { LEVELS } from './badminton.js';
import { BRISK, lesson, loopTime, pathOf, stand } from '../lesson.js';
import { aim, lens, smooth } from './view.js';

const COACH = -0.95, YOU = 0.95, DEPTH = 2.2; // where they stand
const STEP = 0.8, WALK = 3200;                // metres and ms of the coach's example step
const ARM = 1.16;                             // a straight arm, in torsos
const FAR = { smash: -3.4, clear: -5.9, drive: -4.9, drop: -1.7, serve: -4.4 }; // where the shuttle lands
const HIGH = { smash: 2.45, clear: 1.3, drive: 1.45, drop: 2.1, serve: 1.1 };    // where it is hit: a smash from below would go up
const HIT = { smash: 0.24, clear: 0.55, drive: 0.5, drop: 0.35, serve: 0.5 };     // how much of the path is done by then
const YELLOW = 0xffc933, WHITE = 0xffffff, GREEN = 0x35e09a, AMBER = 0xff9a3c;
const UP = new Vector3(0, 1, 0), A = new Vector3(), C = new Vector3(), Q = new Quaternion(), STILL = { x: 0, z: 0, up: 0, run: 0, lean: 0, crouch: 0.12, knees: true, stir: false };
const REST = [0.42, 1.02]; // the free hand hangs down
const WAYS = { right: [1, 0], left: [-1, 0], forward: [0, -1], back: [0, 1] };

// A flat ribbon with a dark edge along the points [x, y], with an arrow head at the end. It grows as its draw range does
function ribbon(points) {
  const pos = [], col = [], idx = [], n = points.length, dark = [0.03, 0.05, 0.09], light = [1, 1, 1];
  const add = (x, y, c) => { pos.push(x, y, 0); col.push(...c); return pos.length / 3 - 1; };
  const way = (i) => { const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(n - 1, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  points.forEach(([x, y], i) => {
    const [tx, ty] = way(i), w = [];
    for (const [out, c] of [[-0.062, dark], [-0.038, dark], [-0.038, light], [0.038, light], [0.038, dark], [0.062, dark]]) w.push(add(x - ty * out, y + tx * out, c));
    if (!i) return;
    for (const k of [0, 2, 4]) { const a = w[k], b = w[k + 1]; idx.push(a - 6, b - 6, a, a, b - 6, b); }
  });
  const [tx, ty] = way(n - 1), [ex, ey] = points[n - 1];
  for (const [front, back, wide, c] of [[0.2, 0.05, 0.15, dark], [0.155, 0.025, 0.098, light]]) idx.push(add(ex + tx * front, ey + ty * front, c), add(ex - tx * back - ty * wide, ey - ty * back + tx * wide, c), add(ex - tx * back + ty * wide, ey - ty * back - tx * wide, c));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  return g;
}

export class Lesson3D {
  // court: the Court it runs on. root: an empty element over the picture, for the words that stand at a place in it. hand: the playing hand
  constructor({ court, root, hand = 'right' }) {
    Object.assign(this, { court, root, hand, side: hand === 'left' ? -1 : 1, test: null, key: '', since: 0, flying: null, last: 0, whooshed: false });
    const detail = court.stage.level === 'high' ? 2 : court.stage.rich ? 1.5 : 1, { scene } = court.stage;
    this.coach = new Athlete({ detail, gear: 'racket', kit: 'coach', look: 3, name: 'COACH', number: 1, hand });
    this.me = new Athlete({ detail, gear: 'racket', kit: 'blue', look: 0, name: 'P1', number: 1, hand });
    this.puppet = new Puppet(); // the coach moves like somebody in front of a camera, so what is shown is exactly what is read
    const paint = (color, opacity) => new MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity, depthTest: false, depthWrite: false, side: DoubleSide });
    this.faint = new Mesh(new BufferGeometry(), paint(YELLOW, 0.38));
    this.bright = new Mesh(new BufferGeometry(), paint(YELLOW, 1));
    this.arrow = new Group();
    this.arrow.add(this.faint, this.bright);
    const ring = () => new Mesh(new RingGeometry(0.1, 0.15, 32), new MeshBasicMaterial({ color: WHITE, transparent: true, depthTest: false, depthWrite: false }));
    this.from = ring(); // where the coach's hand starts
    this.spot = ring(); // the same for the player
    this.faint.renderOrder = 6; this.bright.renderOrder = 7; this.from.renderOrder = this.spot.renderOrder = 8;
    this.flight = new Flight();
    this.things = [this.coach.root, this.me.root, this.arrow, this.from, this.spot];
    for (const t of this.things) scene.add(t);
    for (const t of [this.arrow, this.from, this.spot]) t.visible = false;
    this.root.innerHTML = '<b class="t-from">1 START</b><b class="t-to">2 END</b><i class="t-speed"></i><i class="t-name">Coach</i><i class="t-name you">You</i>';
    this.words = [...this.root.children];
    this.root.hidden = false;
    this.fresh = true;
  }

  // test: what the camera's side says about the lesson, see QuickLesson.view
  show(test) {
    this.test = test;
    const key = `${test.index} ${test.phase}`;
    if (key === this.key) return;
    const part = this.part !== test.index;
    this.key = key;
    this.part = test.index;
    this.since = null; // from the next picture on
    if (!part) return;
    for (const m of [this.faint, this.bright]) m.geometry.dispose();
    if (test.type) {
      const size = (this.coach.size.upper + this.coach.size.fore) / ARM; // metres in a torso
      this.points = pathOf(test.type).map(([x, y]) => [this.side * x * size, -y * size]);
    } else this.points = Array.from({ length: 41 }, (_, i) => [(i / 40) * STEP, 0]);
    this.faint.geometry = ribbon(this.points);
    this.bright.geometry = ribbon(this.points);
  }

  // The player's swing has started, and then what it was
  swing() { if (this.test?.type) this.court.sound.whoosh(0.6, 0.3); }
  shot({ type, power = 0.6 }) {
    if (!this.test?.type) return;
    const good = this.test.any || type === this.test.type;
    this.fly(this.test.any ? 'serve' : type, this.me, power, 1, good ? GREEN : AMBER);
  }

  // slower: 4 in slow motion
  fly(type, who, power, slower, color) {
    const { court } = this, x = who.x + this.side * 0.42, from = { x, y: HIGH[type], z: who.z - 0.45 };
    launch(this.flight, type, from, { x: x * 0.5, z: FAR[type] }, power, LEVELS.medium); // as fast as a rival on Medium plays it, or nobody would see a smash
    this.flying = { t: 0, slower, end: this.flight.time };
    court.effects.trail(0).clear();
    court.effects.trail(0).color(type === 'smash' ? 0xffd27a : 0xbfe6ff);
    court.birdie.position.set(from.x, from.y, from.z);
    if (slower > 1) return;
    court.sound.hit(type, 0.4 + 0.6 * power, Math.max(-0.7, Math.min(0.7, x / 3)));
    if (color === undefined) return;
    if (court.effects.pop) court.effects.pop(from.x, from.y, from.z, color); else court.effects.spark(from.x, from.y, from.z, color, 1.2);
  }

  update(now, dt, puppets) {
    const { coach, me, court, test } = this, clock = court.clock;
    this.since ??= now;
    const t = test ? now - this.since - (test.phase === 'watch' ? test.lead : 0) : 0, body = puppets[0];
    let done = 0, swinging = false, slow = false, dx = 0, dz = 0, points;
    if (test?.type) {
      const m = lesson(test.type, test.phase === 'watch' ? t : loopTime(test.type, true, BRISK) + t, BRISK);
      ({ done, swinging, slow } = m);
      points = stand(m.hand, this.hand, REST);
      if (swinging && !slow && !this.whooshed && done > 0.15) { this.whooshed = true; court.sound.whoosh(0.35, -0.35); }
      if (!swinging) this.whooshed = false;
      if (swinging && done > HIT[test.type] && this.last <= HIT[test.type] && test.phase === 'watch') this.fly(test.type, coach, 0.6, slow ? 4 : 1);
      this.last = swinging ? done : 0;
    } else {
      points = stand([0.44, 0.72], this.hand, REST);
      if (test) { // the example step, there and back, again and again
        const s = Math.max(0, t) % WALK, [wx, wz] = WAYS[test.step];
        done = smooth((s - 500) / 450) * (1 - smooth((s - 2000) / 600));
        dx = wx * STEP * done; dz = wz * STEP * done;
        if (s > 2000) done = 1;
      }
    }
    this.puppet.feed(points, STILL, now);
    coach.whole(this.puppet.whole(now), 0.6);
    coach.place(COACH + dx, 0, DEPTH + dz, 0);
    coach.look(null);
    coach.update(dt, clock);

    const at = body.ahead(now), x = Math.max(-0.75, Math.min(1.5, at.x)), z = Math.max(-1, Math.min(1, at.z || 0));
    me.whole(body.whole(now));
    me.place(YOU + x, Math.max(0, body.up), DEPTH - z, 0);
    me.look(null);
    me.update(dt, clock);

    this.draw(done, slow);
    this.shuttle(dt);
  }

  // The arrow and the rings
  draw(done, slow) {
    const { coach, me, test, arrow, from, spot, bright } = this, on = !!test, swing = on && !!test.type;
    arrow.visible = on;
    from.visible = swing;
    spot.visible = swing && test.phase === 'try' && !!test.ring;
    if (!on) return;
    if (swing) {
      const y = this.level(coach);
      arrow.position.set(coach.x, y, coach.z - 0.3);
      arrow.rotation.set(0, 0, 0);
      const [px, py] = this.points[0];
      from.position.set(coach.x + px, y + py, coach.z - 0.3);
      spot.position.set(me.x + px, this.level(me) + py, me.z - 0.3);
      spot.material.color.setHex(test.ring && test.ring.in ? GREEN : WHITE);
    } else { // flat on the floor, in front of the feet: under the coach, then under the player
      const who = test.phase === 'watch' ? coach : me, [wx, wz] = WAYS[test.step];
      arrow.position.set((who === coach ? COACH : YOU) + wx * 0.25, 0.03, DEPTH + 0.2 + wz * 0.3);
      arrow.rotation.set(-Math.PI / 2, 0, wz < 0 ? Math.PI / 2 : wz > 0 ? -Math.PI / 2 : wx < 0 ? Math.PI : 0);
    }
    bright.geometry.setDrawRange(0, done >= 1 ? Infinity : Math.floor(done * 40) * 18);
    this.pace = !swing || test.phase !== 'watch' ? '' : slow ? 'Slowly' : 'Real speed';
  }

  // The height of the shoulders
  level(a) { return (a.p[B.armR * 3 + 1] + a.p[B.armL * 3 + 1]) / 2; }

  shuttle(dt) {
    const { court, flying: f, flight } = this, { birdie, birdieShade: shade, effects } = court;
    birdie.visible = shade.visible = !!f;
    if (!f) return;
    f.t += dt / f.slower;
    if (f.t > f.end + 0.35) { this.flying = null; return; }
    flight.place(Math.min(f.t, f.end), A);
    A.y = Math.max(0.06, A.y);
    C.copy(A).sub(birdie.position);
    const far = C.length();
    if (far > 0.004) { Q.setFromUnitVectors(UP, C.multiplyScalar(1 / far)); birdie.quaternion.slerp(Q, 0.6); } // cork first
    birdie.position.copy(A);
    shade.position.set(A.x, 0.014, A.z);
    shade.scale.setScalar(1 + A.y * 0.12);
    if (f.t < f.end) effects.trail(0).add(A.x, A.y, A.z);
  }

  film(eye, camera, dt) {
    const tall = camera.aspect < 1.2; // a phone held upright
    aim(eye, tall ? 0 : -0.35, 1.9, tall ? 9.4 : 7.9, tall ? 0 : -0.75, tall ? 0.75 : 1.2, 1.4, this.fresh ? 1000 : 4, dt);
    this.fresh = false;
    lens(camera, eye, tall ? 44 : 34);
    camera.updateMatrixWorld();
    this.label(camera);
  }

  // The words at a place in the picture
  label(camera) {
    const [from, to, speed, coach, you] = this.words, { test } = this, swing = !!test?.type, { points: p } = this;
    const put = (e, on, x, y, z) => {
      if (e.hidden === on) e.hidden = !on;
      if (!on) return;
      A.set(x, y, z).project(camera);
      e.style.transform = `translate(${((A.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - A.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -50%)`;
    };
    // Beside the arrow: outside its start, and after its end
    const o = this.arrow.position, d = swing ? Math.hypot(p[40][0] - p[34][0], p[40][1] - p[34][1]) || 1 : 1;
    put(from, swing, swing ? o.x + p[0][0] + this.side * 0.46 : 0, swing ? o.y + p[0][1] : 0, o.z);
    put(to, swing, swing ? o.x + p[40][0] + ((p[40][0] - p[34][0]) / d) * 0.5 : 0, swing ? o.y + p[40][1] + ((p[40][1] - p[34][1]) / d) * 0.33 : 0, o.z);
    speed.className = `t-speed ${this.pace === 'Slowly' ? 'slow' : ''}`;
    if (speed.textContent !== (this.pace || '')) speed.textContent = this.pace || '';
    put(speed, !!this.pace, this.coach.x, 2.72, DEPTH);
    put(coach, true, this.coach.x, -0.13, this.coach.z + 0.2);
    put(you, true, this.me.x, -0.13, this.me.z + 0.2);
  }

  dispose() {
    for (const t of this.things) this.court.stage.scene.remove(t);
    this.coach.dispose();
    this.me.dispose();
    for (const m of [this.faint, this.bright, this.from, this.spot]) { m.geometry.dispose(); m.material.dispose(); }
    this.court.effects.trail(0).clear();
    this.root.hidden = true;
    this.root.textContent = '';
  }
}
