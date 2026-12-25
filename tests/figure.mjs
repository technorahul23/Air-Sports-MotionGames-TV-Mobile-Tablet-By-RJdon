// A 3D person who performs the made-up movements in front of a made-up camera, so the real tracker has something to see.
import {
  WebGLRenderer, Scene, OrthographicCamera, Color, Mesh, CapsuleGeometry, SphereGeometry, BoxGeometry, MeshStandardMaterial,
  HemisphereLight, DirectionalLight, Vector3, PlaneGeometry,
} from '../lib/three/three.module.js';
import { pose, shotPath, ease, lerp, READY, MOVES, NOTHING } from './body.mjs';

const W = 640, H = 480, A = W / H;
let people = [{ x: 0, y: 0.03, torso: 0.17, side: 'right', shirt: 0x2f6fd0, act: null }];
let light = 1;

export function setPeople(list) { people = list; }
export function setLight(v) { light = v; }
// Starts a shot now. Returns when its fastest moment will be, on this page's clock.
export function perform(name, swingMs, who = 0) {
  const from = performance.now() + 100, rest = people[who].held, path = shotPath(name, 0, swingMs, undefined, rest);
  people[who].act = (t) => (rest || t - from < path.end ? { hand: path.hand(t - from) } : null);
  return from + path.middle;
}
// Puts the hand where a shot starts and leaves it there, like a player waiting for the beep. After each swing it goes back there.
export function hold(name, who = 0) {
  const p = people[who], from = performance.now(), was = (p.act && p.act(from) || {}).hand || READY, to = MOVES[name].prep;
  p.held = to;
  p.act = (t) => ({ hand: lerp(was, to, ease((t - from) / 700)) });
}
export function idle(name, who = 0) {
  const from = performance.now(), [hand, seconds, move = () => [0, 0]] = NOTHING[name];
  people[who].act = (t) => { const s = (t - from) / 1000; return s < seconds ? { hand: lerp(READY, hand(s), ease(Math.min(s, seconds - s) / 0.6)), move: move(s) } : null; }; // an arm can't jump to its first place
  return seconds;
}

export function stream() {
  const canvas = document.createElement('canvas');
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-A / 2, A / 2, 0.5, -0.5, -5, 5);
  const sky = new HemisphereLight(0xffffff, 0x8a7f78, 2), sun = new DirectionalLight(0xfff4e0, 2.2);
  sun.position.set(1, 1.5, 2.5);
  scene.add(sky, sun);
  const wall = new Mesh(new PlaneGeometry(4, 3), new MeshStandardMaterial({ color: 0xcfc6b8 }));
  wall.position.z = -2;
  const floor = new Mesh(new BoxGeometry(4, 0.3, 1), new MeshStandardMaterial({ color: 0x7a5c44 }));
  floor.position.set(0, -0.62, -1);
  scene.add(wall, floor);

  const up = new Vector3(0, 1, 0), dir = new Vector3();
  const mat = (color) => new MeshStandardMaterial({ color, roughness: 0.8 });
  function build(person) {
    const T = person.torso, skin = mat(person.skin || 0xd99f7c), shirt = mat(person.shirt), dark = mat(0x23283a), shoe = mat(0xf2f2f2);
    const limb = (r, m) => { const mesh = new Mesh(new CapsuleGeometry(r * T, 1, 6, 16), m); scene.add(mesh); return (a, b, z = 0) => {
      dir.set(b[0] - a[0], b[1] - a[1], 0);
      const len = Math.max(0.001, dir.length());
      mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
      mesh.quaternion.setFromUnitVectors(up, dir.normalize());
      mesh.scale.set(1, len / (1 + 2 * r * T), 1);
    }; };
    const ball = (r, m, sx = 1, sy = 1, sz = 1) => { const mesh = new Mesh(new SphereGeometry(r * T, 24, 18), m); mesh.scale.set(sx, sy, sz); scene.add(mesh); return (x, y, z) => mesh.position.set(x, y, z); };
    const parts = {
      chest: [limb(0.2, shirt), limb(0.2, shirt), limb(0.22, shirt), limb(0.17, shirt)], hips: limb(0.19, dark), neck: limb(0.09, skin),
      head: ball(0.23, skin, 0.85, 1.12, 0.95), hair: ball(0.245, mat(0x2a1b14), 0.88, 0.85, 0.95), eyes: [ball(0.032, mat(0x111111)), ball(0.032, mat(0x111111))], brows: [ball(0.04, mat(0x2a1b14), 1.3, 0.35), ball(0.04, mat(0x2a1b14), 1.3, 0.35)],
      nose: ball(0.04, skin, 0.8, 1.3, 1.2), mouth: ball(0.05, mat(0xa04a44), 1.4, 0.35, 0.5), ears: [ball(0.05, skin), ball(0.05, skin)],
      arms: [[limb(0.11, shirt), limb(0.075, skin), ball(0.1, skin, 0.9, 1.1, 0.7)], [limb(0.11, shirt), limb(0.075, skin), ball(0.1, skin, 0.9, 1.1, 0.7)]],
      legs: [[limb(0.17, dark), limb(0.11, skin), limb(0.09, shoe)], [limb(0.17, dark), limb(0.11, skin), limb(0.09, shoe)]],
    };
    return (points) => {
      const p = points.map((q) => [(q.x - 0.5) * A, 0.5 - q.y]), mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      const top = mix(p[11], p[12], 0.5), low = mix(p[23], p[24], 0.5);
      parts.chest[0](mix(p[11], top, 0.25), mix(p[23], low, 0.1));
      parts.chest[1](mix(p[12], top, 0.25), mix(p[24], low, 0.1));
      parts.chest[2](mix(top, low, 0.1), mix(top, low, 0.85), 0.05 * T);
      parts.chest[3](mix(p[11], p[12], 0.08), mix(p[11], p[12], 0.92));
      parts.hips(mix(p[23], p[24], 0.05), mix(p[23], p[24], 0.95));
      const [hx, hy] = [p[0][0], p[0][1] + 0.02 * T];
      parts.neck(top, [hx, hy]);
      parts.head(hx, hy + 0.02 * T, 0.05 * T);
      parts.hair(hx, hy + 0.12 * T, 0);
      for (const s of [0, 1]) {
        const d = s ? 1 : -1;
        parts.eyes[s](hx + d * 0.075 * T, hy + 0.04 * T, 0.25 * T);
        parts.brows[s](hx + d * 0.075 * T, hy + 0.09 * T, 0.25 * T);
        parts.ears[s](hx + d * 0.2 * T, hy, 0.02 * T);
        const [sh, el, wr, hip, knee, ankle, toe] = s ? [11, 13, 15, 23, 25, 27, 31] : [12, 14, 16, 24, 26, 28, 32];
        parts.arms[s][0](p[sh], p[el], 0.15 * T);
        parts.arms[s][1](p[el], p[wr], 0.25 * T);
        parts.arms[s][2](...mix(p[el], p[wr], 1.12), 0.27 * T);
        parts.legs[s][0](p[hip], p[knee]);
        parts.legs[s][1](p[knee], p[ankle]);
        parts.legs[s][2](p[ankle], p[toe], 0.1 * T);
      }
      parts.nose(hx, hy - 0.02 * T, 0.28 * T);
      parts.mouth(hx, hy - 0.11 * T, 0.24 * T);
    };
  }

  let built = null, from = null;
  function frame(t) {
    requestAnimationFrame(frame);
    if (from !== people) {
      from = people;
      for (const o of [...scene.children]) if (o.isMesh && o !== wall && o !== floor) scene.remove(o);
      built = people.map(build);
    }
    sky.intensity = 2 * light;
    sun.intensity = 2.2 * light;
    scene.background = new Color(0);
    people.forEach((o, i) => {
      const now = (o.act && o.act(t)) || {}, [mx, my] = now.move || [0, 0];
      const breathe = 0.004 * Math.sin(t / 500 + i);
      built[i](pose({ ...o, x: o.x + mx * o.torso, y: o.y + my * o.torso + breathe, hand: now.hand || READY }));
    });
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);
  return canvas.captureStream(30);
}
