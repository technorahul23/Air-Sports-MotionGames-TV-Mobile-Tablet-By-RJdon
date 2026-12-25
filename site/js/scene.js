// A stand-in for the real match, built to cost as much as the TV graphics level allows:
// just under 60 draw calls and 50,000 triangles, with glows, see-through layers and moving players.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Matrix4, Object3D, Group, Mesh, InstancedMesh,
  BufferGeometry, BufferAttribute, PlaneGeometry, BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry,
  CapsuleGeometry, TorusGeometry, IcosahedronGeometry, RingGeometry, CanvasTexture, SRGBColorSpace, RepeatWrapping,
  MeshBasicMaterial, MeshLambertMaterial, HemisphereLight, DirectionalLight, AdditiveBlending, DynamicDrawUsage, DoubleSide,
} from '../lib/three/three.module.js';

const BLUE = 0x2aa8ff, ORANGE = 0xff8a1f;

// Joins shapes into one, so they cost one draw call. Each part is [geometry, colour, x, y, z, rx, ry, rz].
function join(parts) {
  const m = new Object3D();
  const color = new Color();
  const pos = [], nor = [], col = [], idx = [];
  for (const [geo, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of parts) {
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.updateMatrix();
    geo.applyMatrix4(m.matrix);
    const base = pos.length / 3, p = geo.attributes.position, n = geo.attributes.normal;
    color.set(hex);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(color.r, color.g, color.b);
    }
    const count = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < count; i++) idx.push(base + (geo.index ? geo.index.getX(i) : i));
    geo.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  out.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  out.setIndex(idx);
  return out;
}

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

const glowTexture = () => paint(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
});

// Court with its lines and pools of light painted in. 1 metre = 56 pixels, covering 10 x 18 m.
const courtTexture = () => paint(560, 1008, (g, w, h) => {
  const s = 56, cx = w / 2, cy = h / 2;
  g.fillStyle = '#4a2a9c';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#0c9a72';
  g.fillRect(cx - 3.05 * s, cy - 6.7 * s, 6.1 * s, 13.4 * s);
  for (const y of [-4, 4]) {
    const r = g.createRadialGradient(cx, cy + y * s, 0, cx, cy + y * s, 5 * s);
    r.addColorStop(0, 'rgba(200,255,225,.38)');
    r.addColorStop(1, 'rgba(0,0,40,.28)');
    g.fillStyle = r;
    g.fillRect(0, y < 0 ? 0 : cy, w, cy);
  }
  g.strokeStyle = '#fff';
  g.lineWidth = 4;
  g.strokeRect(cx - 3.05 * s, cy - 6.7 * s, 6.1 * s, 13.4 * s);
  g.strokeRect(cx - 2.59 * s, cy - 6.7 * s, 5.18 * s, 13.4 * s);
  g.strokeRect(cx - 3.05 * s, cy - 5.94 * s, 6.1 * s, 11.88 * s);
  g.strokeRect(cx - 3.05 * s, cy - 1.98 * s, 6.1 * s, 3.96 * s);
  for (const [a, b] of [[-6.7, -1.98], [1.98, 6.7]]) {
    g.beginPath();
    g.moveTo(cx, cy + a * s);
    g.lineTo(cx, cy + b * s);
    g.stroke();
  }
});

const skyTexture = () => paint(16, 256, (g, w, h) => {
  const r = g.createLinearGradient(0, 0, 0, h);
  r.addColorStop(0, '#050822');
  r.addColorStop(0.55, '#1b1f6b');
  r.addColorStop(1, '#5a2fa8');
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
});

const boardTexture = () => paint(512, 64, (g, w, h) => {
  g.fillStyle = '#0b1140';
  g.fillRect(0, 0, w, h);
  g.font = '900 40px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillStyle = '#2aa8ff';
  g.fillText('AIR SPORTS', 14, 34);
  g.fillStyle = '#ff8a1f';
  g.fillText('TV NIGHT', 290, 34);
});

const netTexture = () => {
  const t = paint(64, 64, (g) => {
    g.strokeStyle = 'rgba(235,240,255,.8)';
    g.lineWidth = 5;
    g.strokeRect(0, 0, 64, 64);
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(76, 9);
  return t;
};

export function createScene(canvas, { w, h, smooth, lite }) {
  const renderer = new WebGLRenderer({ canvas, antialias: smooth, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const scene = new Scene();
  scene.background = new Color(0x070b22);
  const camera = new PerspectiveCamera(42, w / h, 0.1, 80);
  scene.add(new HemisphereLight(0xcfe0ff, 0x3a2a70, 2.2));
  const sun = new DirectionalLight(0xffffff, 2.4);
  sun.position.set(4, 10, 6);
  scene.add(sun);

  const glow = glowTexture();
  const add = (geo, mat, parent = scene) => {
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false; // keep the cost the same whatever the camera sees
    parent.add(mesh);
    return mesh;
  };
  const basic = (o) => new MeshBasicMaterial(o);
  const light = (o) => basic({ transparent: true, depthWrite: false, blending: AdditiveBlending, ...o });
  const flat = (geo, mat, y) => { const m = add(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; return m; };

  // Arena
  add(new CylinderGeometry(34, 34, 30, 32, 1, true), basic({ map: skyTexture(), side: DoubleSide })).position.y = 10;
  flat(new PlaneGeometry(64, 64), basic({ color: 0x120d3a }), -0.02);
  flat(new PlaneGeometry(10, 18), basic({ map: courtTexture() }), 0);

  const steps = [], seats = [[], [], [], [], [], []];
  const rows = lite ? 7 : 9;
  for (let r = 0; r < rows; r++) {
    const y = 0.9 + r * 0.62, shade = r % 2 ? 0x2a1f73 : 0x221a60;
    steps.push([new BoxGeometry(30, 0.62, 1), shade, 0, y - 0.31, -12 - r]);
    for (const side of [-1, 1]) steps.push([new BoxGeometry(1, 0.62, 24), shade, side * (8.4 + r), y - 0.31, 0]);
    for (let i = 0; i < 60; i++) {
      const x = -14.6 + i * 0.5;
      if ((i * 7 + r * 13) % 9) seats[i % 2].push([x, y, -12 - r, 0]);
    }
    for (let i = 0; i < 44; i++) {
      for (const side of [-1, 1]) if ((i * 5 + r * 11 + side) % 4) seats[(side > 0 ? 2 : 4) + (i % 2)].push([side * (8.4 + r), y, -11 + i * 0.5, -side * 1.57]);
    }
  }
  add(join(steps), basic({ vertexColors: true }));

  const fan = () => join([[new CylinderGeometry(0.13, 0.2, 0.55, 6, 1, true), 0xb8b8c8, 0, 0.27, 0], [new IcosahedronGeometry(0.13, 0), 0xffffff, 0, 0.68, 0]]);
  const shirts = [0x2aa8ff, 0xff8a1f, 0xf4f4ff, 0xff4f7b, 0x7d6bff, 0x2fd8a0, 0x34306e, 0x4b4590];
  const m = new Matrix4(), tint = new Color();
  const crowd = seats.map((list, section) => {
    const count = lite ? Math.floor(list.length / 2) : list.length;
    const mesh = new InstancedMesh(fan(), basic({ vertexColors: true }), count);
    for (let i = 0; i < count; i++) {
      const [x, y, z, turn] = list[lite ? i * 2 : i];
      m.makeRotationY(turn).setPosition(x, y, z);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, tint.set(shirts[(i * 5 + section * 3 + (i >> 3)) % shirts.length]).multiplyScalar(0.55 + 0.45 * ((i * 37) % 10) / 10));
    }
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  });

  const boards = boardTexture();
  boards.wrapS = RepeatWrapping;
  boards.repeat.set(5, 1);
  add(join([[new BoxGeometry(16, 0.9, 0.2), 0x1a1450, 0, 0.45, -10.6]]), basic({ vertexColors: true }));
  add(new PlaneGeometry(16, 0.8), basic({ map: boards })).position.set(0, 0.45, -10.48);

  const net = add(new PlaneGeometry(6.1, 0.76), basic({ map: netTexture(), transparent: true, side: DoubleSide, forceSinglePass: true, depthWrite: false }));
  net.position.y = 1.17;
  add(join([
    [new CylinderGeometry(0.04, 0.05, 1.55, 10), 0xffffff, -3.1, 0.775, 0],
    [new CylinderGeometry(0.04, 0.05, 1.55, 10), 0xffffff, 3.1, 0.775, 0],
    [new BoxGeometry(6.2, 0.07, 0.03), 0xffffff, 0, 1.53, 0],
  ]), basic({ vertexColors: true }));

  const towers = [], lampAt = [[-9, -9], [9, -9], [-5, -10.5], [5, -10.5]];
  for (const [x, z] of lampAt) {
    towers.push([new CylinderGeometry(0.1, 0.14, 9, 8), 0x3b3a78, x, 4.5, z], [new BoxGeometry(1.8, 0.7, 0.25), 0xf6fbff, x, 9, z, 0.4]);
  }
  add(join(towers), basic({ vertexColors: true }));
  const lamps = [];
  for (const [x, z] of lampAt) {
    const lamp = add(new PlaneGeometry(5, 5), light({ map: glow, color: 0xcfe6ff }));
    lamp.position.set(x, 9, z + 0.4);
    lamps.push(lamp);
    if (lite) continue;
    const beam = add(new ConeGeometry(3.4, 11, 20, 1, true), light({ color: 0x4a6cff, opacity: 0.07 }));
    beam.position.set(x * 0.62, 4.6, z * 0.6);
    beam.rotation.set(-0.5, 0, x > 0 ? -0.45 : 0.45);
  }

  // Four players: body, head, two legs, free arm, racket arm, racket glow, floor shadow
  const cloth = new MeshLambertMaterial({ vertexColors: true });
  const skins = [0xf0b48a, 0x9a5b38, 0xc98a5e, 0x6f4028], hairs = [0x2a1a14, 0x120c0a, 0x5a3418, 0x17100e];
  const players = [[-1.4, 3.3, BLUE], [1.5, 4.6, BLUE], [-1.3, -4.4, ORANGE], [1.5, -3.1, ORANGE]].map(([x, z, team], i) => {
    const root = new Group();
    root.position.set(x, 0, z);
    root.rotation.y = z > 0 ? Math.PI : 0;
    scene.add(root);
    const skin = skins[i], limb = (r, l) => new CapsuleGeometry(r, l, 3, 12);
    const part = (parts, px, py) => { const p = add(join(parts), cloth, root); p.position.set(px, py, 0); return p; };
    const body = part([[limb(0.2, 0.34), team, 0, 0.3, 0], [limb(0.19, 0.1), 0x16204f, 0, 0.02, 0], [new TorusGeometry(0.2, 0.02, 6, 20), 0xffffff, 0, 0.2, 0, 1.57]], 0, 0.92);
    part([[new SphereGeometry(0.145, 18, 14), skin], [new SphereGeometry(0.155, 18, 8, 0, 6.3, 0, 1.45), hairs[i], 0, 0.02, -0.02], [new TorusGeometry(0.15, 0.018, 6, 20), team, 0, 0.05, 0, 1.4]], 0, 1.66);
    const leg = () => [[limb(0.085, 0.34), 0x16204f, 0, -0.2, 0], [limb(0.07, 0.36), skin, 0, -0.56, 0], [limb(0.075, 0.12), 0xffffff, 0, -0.82, 0.05, 1.57]];
    const legs = [part(leg(), -0.11, 0.9), part(leg(), 0.11, 0.9)];
    const arm = () => [[limb(0.065, 0.2), team, 0, -0.1, 0], [limb(0.055, 0.36), skin, 0, -0.36, 0]];
    const free = part(arm(), 0.27, 1.38);
    const racket = part([...arm(), [new CylinderGeometry(0.014, 0.018, 0.4, 8), 0xffffff, 0, -0.78, 0], [new TorusGeometry(0.13, 0.014, 6, 24), team, 0, -1.1, 0]], -0.27, 1.38);
    const shine = add(new PlaneGeometry(0.75, 0.75), light({ map: glow, color: team, opacity: 0.85, side: DoubleSide, forceSinglePass: true }), racket);
    shine.position.y = -1.1;
    const shadow = add(new PlaneGeometry(1.1, 1.1), basic({ map: glow, color: 0x000018, transparent: true, opacity: 0.55, depthWrite: false }), root);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    return { root, body, legs, free, racket, x, z };
  });

  // Shuttle with a trail, landing ring and hit spark
  const shuttle = add(join([[new SphereGeometry(0.05, 12, 8), 0xffffff], [new ConeGeometry(0.075, 0.15, 14, 1, true), 0xf0f4ff, 0, -0.1, 0]]), basic({ vertexColors: true, side: DoubleSide, forceSinglePass: true }));
  const spark = add(new PlaneGeometry(1.3, 1.3), light({ map: glow, color: 0xfff2c0 }));
  const ring = flat(new RingGeometry(0.34, 0.42, 40), light({ color: 0xffe45c }), 0.015);
  const TRAIL = 24;
  const trailPos = new Float32Array(TRAIL * 6), trailCol = new Float32Array(TRAIL * 6), trailIdx = [];
  for (let i = 0; i < TRAIL; i++) {
    const f = (1 - i / TRAIL) ** 2;
    trailCol.set([f * 0.5, f * 0.8, f, f * 0.5, f * 0.8, f], i * 6);
    if (i) trailIdx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  const trailGeo = new BufferGeometry();
  const trailAttr = new BufferAttribute(trailPos, 3).setUsage(DynamicDrawUsage);
  trailGeo.setAttribute('position', trailAttr);
  trailGeo.setAttribute('color', new BufferAttribute(trailCol, 3));
  trailGeo.setIndex(trailIdx);
  add(trailGeo, light({ vertexColors: true, side: DoubleSide, forceSinglePass: true }));

  // The rally: near player, far player, and so on, one hit every 1.1 seconds. Nothing here creates new objects.
  const order = [0, 3, 1, 2];
  const spot = { x: 0, y: 0, z: 0 };
  function flight(t) {
    const n = Math.floor(t / 1.1), f = t / 1.1 - n;
    const a = players[order[n % 4]], b = players[order[(n + 1) % 4]];
    const e = 1 - (1 - f) * (1 - f) * (1 - 0.35 * f); // fast off the racket, then slowing down
    spot.x = a.x + (b.x - a.x) * e;
    spot.z = a.z + (b.z - a.z) * e;
    spot.y = 1.9 + 9 * f * (1 - f) * (0.75 + 0.25 * f);
    return f;
  }

  function render(ms) {
    const t = ms / 1000 + 10;
    camera.position.set(Math.sin(t * 0.3) * 0.5, 4.3, 11.2);
    camera.lookAt(0, 1.5, -2.2);
    for (let i = 0; i < crowd.length; i++) crowd[i].position.y = Math.abs(Math.sin(t * 3 + i * 1.1)) * 0.09;
    for (const lamp of lamps) lamp.quaternion.copy(camera.quaternion);

    const n = Math.floor(t / 1.1);
    for (let i = 0; i < 4; i++) {
      const p = players[i];
      const mine = order[(n + 1) % 4] === i, before = order[n % 4] === i, f = t / 1.1 - n;
      const swing = mine ? Math.max(0, f - 0.7) / 0.3 : before ? 1 + Math.min(1, f / 0.3) : 0;
      p.racket.rotation.x = swing ? -3.6 + swing * 1.5 : -0.7;
      p.racket.rotation.z = -0.25;
      p.free.rotation.x = swing ? -1.6 : -0.4;
      const step = Math.sin(t * 7 + i * 2);
      p.root.position.x = p.x + Math.sin(t * 1.4 + i * 1.7) * 0.35;
      p.root.position.y = Math.abs(step) * 0.05;
      p.legs[0].rotation.x = step * 0.45;
      p.legs[1].rotation.x = -step * 0.45;
      p.body.rotation.y = step * 0.08;
    }

    for (let i = TRAIL - 1; i >= 0; i--) {
      flight(Math.max(n * 1.1, t - i * 0.014));
      const width = 0.05 * (1 - i / TRAIL);
      trailPos[i * 6] = spot.x - width;
      trailPos[i * 6 + 3] = spot.x + width;
      trailPos[i * 6 + 1] = trailPos[i * 6 + 4] = spot.y;
      trailPos[i * 6 + 2] = trailPos[i * 6 + 5] = spot.z;
    }
    trailAttr.needsUpdate = true;
    const f = flight(t);
    shuttle.position.set(spot.x, spot.y, spot.z);
    shuttle.rotation.set(spot.z > 0 ? 1 : -1, 0, 0);
    const target = players[order[(n + 1) % 4]], from = players[order[n % 4]];
    ring.position.set(target.x, 0.015, target.z);
    ring.scale.setScalar(2 - f);
    spark.position.set(from.x, 1.9, from.z);
    spark.quaternion.copy(camera.quaternion);
    spark.scale.setScalar(Math.max(0.001, 1 - f * 5));
    renderer.render(scene, camera);
  }

  return {
    render,
    get cost() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
    dispose() {
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
        if (o.isInstancedMesh) o.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
