// Things that glow and fly: trails, hit sparks, dust, the landing marker, the timing ring and confetti.
// Every buffer is made at the start. Particles are written once, when they are born, and moved by the shader.
// All cards turn to the camera in the shader, so split screen needs no extra work.
import {
  Mesh, BufferGeometry, BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer, InstancedBufferAttribute,
  InterleavedBufferAttribute, PlaneGeometry, ShaderMaterial, CanvasTexture, Color, Vector3, Vector4, AdditiveBlending, DoubleSide, DynamicDrawUsage,
} from '../../lib/three/three.module.js';

const TRAILS = 5, POINTS = 22; // one shuttle and four rackets, and how many places each remembers
const NEVER = -1e3;
const color = new Color();

// Colours for the additive shaders are linear light. On TV they are added to finished screen colours instead,
// and a little more brightness makes both look alike.
const TV_GAIN = 1.35;

const trailShader = {
  vertexShader: `
attribute vec4 spot, way; attribute vec3 kind; uniform vec3 uColors[${TRAILS}]; varying vec3 vColor; varying vec2 vUv; varying float vHead;
void main() {
  vec3 at = spot.xyz;
  vHead = kind.z;
  vColor = uColors[int(kind.x + .5)] * way.w;
  if (kind.z > .5) {
    // The soft light round the shuttle itself
    vec4 mv = viewMatrix * vec4(at, 1.);
    vUv = vec2(kind.y, spot.w);
    mv.xy += vUv * .34 * step(.001, way.w);
    gl_Position = projectionMatrix * mv;
    return;
  }
  vec3 side = cross(way.xyz, cameraPosition - at);
  side /= max(length(side), .0001);
  vUv = vec2(kind.y, way.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(at + side * spot.w * kind.y, 1.);
}`,
  fragmentShader: `
varying vec3 vColor; varying vec2 vUv; varying float vHead;
void main() {
  float d = vHead > .5 ? max(0., 1. - length(vUv)) : max(0., 1. - vUv.x * vUv.x);
  float body = d * d, core = pow(d, vHead > .5 ? 5. : 8.);
  gl_FragColor = vec4((vColor * body + vec3(dot(vColor, vec3(.4))) * core) * GAIN, 1.);
}`,
};

// Particle kinds: 0 streak, 1 star, 2 ring, 3 dust, 4 soft light
const bitShader = {
  vertexShader: `
attribute vec4 from, move, look, form; uniform float uTime; varying vec3 vColor; varying vec2 vUv; varying float vSolid;
void main() {
  float age = uTime - from.w, f = age / move.w, kind = look.a;
  if (f < 0. || f >= 1.) { gl_Position = vec4(0., 0., -9., 1.); return; }
  float drag = kind > 2.5 && kind < 3.5 ? 3. : 5.;
  vec3 at = from.xyz + move.xyz * (1. - exp(-drag * age)) / drag;
  at.y = max(.03, at.y - form.w * age * age);
  vec4 mv = viewMatrix * vec4(at, 1.);
  float size = mix(form.x, form.y, kind < .5 ? f : 1. - (1. - f) * (1. - f));
  vec2 q = position.xy * size;
  if (kind < .5) {
    // Streaks point the way they fly and shorten as they slow down
    vec2 v = (viewMatrix * vec4(move.xyz * exp(-drag * age) - vec3(0., form.w * 2. * age, 0.), 0.)).xy;
    float fast = length(v);
    vec2 along = fast > .01 ? v / fast : vec2(0., 1.);
    q = along * position.y * (size + fast * .075) + vec2(along.y, -along.x) * position.x * size;
  } else {
    float c = cos(form.z), s = sin(form.z);
    q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
  }
  mv.xy += q;
  vUv = (uv + vec2(mod(kind, 3.), 1. - floor(kind / 3.))) * vec2(1. / 3., .5);
  vSolid = kind > 2.5 && kind < 3.5 ? 1. : 0.;
  float left = 1. - f;
  vColor = look.rgb * (vSolid > .5 ? min(1., left * 1.6) : left * (kind < .5 ? 1.6 : left * 1.5));
  gl_Position = projectionMatrix * mv;
}`,
  fragmentShader: `
uniform sampler2D tMap; varying vec3 vColor; varying vec2 vUv; varying float vSolid;
void main() {
  float a = texture2D(tMap, vUv).a;
  // Light is added, dust covers: both in one draw call
  gl_FragColor = vec4(vColor * a * mix(GAIN, 1., vSolid), a * vSolid * .3 * step(.001, vColor.r));
}`,
};

// The landing place: a ring with a dark edge that reads on green, and a wider one that shrinks onto it
const targetShader = {
  vertexShader: `
uniform vec4 uAt; varying vec2 vAt;
void main() { vAt = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position + uAt.xyz, 1.); }`,
  fragmentShader: `
uniform vec4 uAt; uniform vec3 uColor; varying vec2 vAt;
float ring(float d, float r, float w, float px) { return clamp((w - abs(d - r)) / px + .5, 0., 1.); }
void main() {
  float d = length(vAt), px = max(fwidth(d), .001), near = uAt.w, r = mix(1.5, .44, near);
  float turn = abs(fract(atan(vAt.y, vAt.x) / 1.5708 + .5) - .5);
  float ticks = clamp((.05 - turn * d * 1.57) / px + .5, 0., 1.) * clamp((.16 - abs(d - .62)) / px + .5, 0., 1.);
  float inner = max(ring(d, .44, .035, px), ticks), outer = ring(d, r, mix(.022, .045, near), px);
  float dark = max(max(ring(d, .44, .065, px), ring(d, r, .025 + mix(.022, .045, near), px)), clamp((.085 - turn * d * 1.57) / px + .5, 0., 1.) * clamp((.2 - abs(d - .62)) / px + .5, 0., 1.));
  float fill = clamp((.44 - d) / px + .5, 0., 1.) * (.22 + .3 * near);
  float bright = max(inner, outer), a = max(max(bright, dark * .62), fill);
  vec3 c = mix(uColor, vec3(1.), .25 * inner) * max(bright, fill / max(a, .001));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a);
}`,
};

// The timing ring. The wide ring closes on the small one: that is the moment to swing. Then it pops.
const bubbleShader = {
  vertexShader: `
uniform vec4 uAt, uPop; uniform float uSize, uWide; varying vec2 vAt; varying float vPop;
void main() {
  vPop = step(uPop.w, 1.) * position.z;
  // The first card is the ring, the second the pop, which may still run when the next ring starts
  vec4 mv = viewMatrix * vec4(position.z > .5 ? uPop.xyz : uAt.xyz, 1.);
  vAt = position.xy * 1.12;
  bool off = position.z > .5 ? uPop.w > 1. : uAt.w < 0.;
  mv.xy += off ? vec2(0.) : vAt * (position.z > .5 ? uWide : uSize);
  gl_Position = projectionMatrix * mv;
}`,
  fragmentShader: `
uniform vec4 uAt, uPop; uniform vec3 uColor, uPopColor; uniform float uLoud; varying vec2 vAt; varying float vPop;
float ring(float d, float r, float w, float px) { return clamp((w - abs(d - r)) / px + .5, 0., 1.); }
void main() {
  float d = length(vAt), px = max(fwidth(d), .001);
  if (vPop > .5) {
    float f = uPop.w, left = 1. - f, r = mix(.25, .8, 1. - left * left);
    float rays = pow(abs(cos(atan(vAt.y, vAt.x) * 4.)), 12.) * smoothstep(r * 1.25, r * .5, d) * smoothstep(.12, .3, d);
    float core = smoothstep(.34 * left, 0., d) * left, bright = clamp(max(max(ring(d, r, .075 * left + .006, px * 1.5), rays * .75), core), 0., 1.) * min(1., left * 1.7);
    gl_FragColor = vec4(mix(uPopColor, vec3(1.), max(core * .9, .5 - .5 * uLoud)), 1.);
    #include <colorspace_fragment>
    // The loud one covers what is behind it: added to the green court, gold would look green
    gl_FragColor = vec4(gl_FragColor.rgb * bright * uLoud, bright * .9 * step(.9, uLoud));
    return;
  }
  float near = uAt.w, r = mix(1., .25, near), w = mix(.026, .042, near);
  float small = ring(d, .25, .02, px), wide = ring(d, r, w, px);
  float dark = max(ring(d, .25, .038, px), ring(d, r, w + .018, px));
  float fill = clamp((r - d) / px + .5, 0., 1.) * (.05 + .16 * near * near);
  // It turns from a pale tint of the player's colour to amber just before the moment
  vec3 hue = mix(mix(uColor, vec3(1.), .55), vec3(1., .66, .1), smoothstep(.74, .88, near));
  float bright = max(small, wide), a = max(max(bright, dark * .55), fill);
  vec3 c = mix(hue * 1.15, vec3(1.), small * (1. - wide)) * max(bright, fill / max(a, .001));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a) * smoothstep(0., .08, near + .02);
}`,
};

const confettiShader = {
  vertexShader: `
attribute vec4 seed; attribute vec3 tint; uniform float uTime; uniform vec4 uSpan; varying vec3 vColor;
void main() {
  // Each piece falls again and again. It shows only if this fall began while the confetti was on.
  float speed = .16 + seed.z * .10, turn = uTime * speed + seed.w, f = fract(turn), began = uTime - f / speed;
  if (began < uSpan.x || began > uSpan.y) { gl_Position = vec4(0., 0., -9., 1.); return; }
  float a = uTime * (3. + seed.z * 5.) + seed.w * 40., b = uTime * (2. + seed.w * 4.) + seed.z * 30.;
  vec3 at = vec3((seed.x - .5) * 13.5 + sin(uTime * (1. + seed.w) + seed.z * 20.) * .5, 9.5 - f * 9.6, (seed.y - .5) * 20. + cos(uTime * (.8 + seed.z) + seed.w * 20.) * .5);
  vec2 q = position.xy * vec2(.13, .085) * smoothstep(1.5, 6., distance(at, cameraPosition)); // none in the viewer's face
  vec3 x = vec3(cos(b), sin(b) * .35, sin(b)), y = vec3(-sin(b) * sin(a), cos(a), cos(b) * sin(a));
  vColor = tint * (.45 + .75 * abs(cos(a) * .6 + sin(b) * .4));
  gl_Position = projectionMatrix * viewMatrix * vec4(at + x * q.x + y * q.y, 1.);
}`,
  fragmentShader: `
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.);
  #include <colorspace_fragment>
}`,
};

// Five small pictures in one texture, in the order of the kinds
function bitTexture() {
  const c = document.createElement('canvas'), S = 128;
  c.width = S * 3;
  c.height = S * 2;
  const g = c.getContext('2d');
  const cell = (n, draw) => {
    g.save();
    g.beginPath();
    g.rect((n % 3) * S + 1, Math.floor(n / 3) * S + 1, S - 2, S - 2);
    g.clip();
    g.translate((n % 3 + 0.5) * S, (Math.floor(n / 3) + 0.5) * S);
    draw();
    g.restore();
  };
  const soft = (r, ...a) => {
    const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
    a.forEach((v, i) => f.addColorStop(i / (a.length - 1), `rgba(255,255,255,${v})`));
    g.fillStyle = f;
    g.fillRect(-r, -r, r * 2, r * 2);
  };
  cell(0, () => { g.scale(0.62, 1); soft(60, 1, 0.9, 0.35, 0.08, 0); });
  cell(1, () => {
    soft(40, 1, 0.55, 0.12, 0);
    for (let i = 0; i < 12; i++) {
      const long = i % 3 === 0 ? 61 : i % 3 === 1 ? 34 : 46, wide = i % 3 === 0 ? 5 : 3.2;
      g.save();
      g.rotate(i * Math.PI / 6);
      const f = g.createLinearGradient(0, 0, 0, -long);
      f.addColorStop(0, 'rgba(255,255,255,1)');
      f.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = f;
      g.beginPath(); g.moveTo(-wide, 0); g.lineTo(0, -long); g.lineTo(wide, 0); g.fill();
      g.restore();
    }
  });
  cell(2, () => { for (const [w, a] of [[16, 0.16], [9, 0.3], [4, 1]]) { g.lineWidth = w; g.strokeStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.arc(0, 0, 52, 0, Math.PI * 2); g.stroke(); } });
  cell(3, () => { for (const [x, y, s] of [[0, 4, 1], [-22, 10, 0.72], [22, 8, 0.75], [-8, -16, 0.7], [14, -14, 0.6]]) { g.save(); g.translate(x, y); g.scale(s, s); soft(38, 0.75, 0.6, 0.3, 0); g.restore(); } });
  cell(4, () => soft(62, 1, 0.5, 0.18, 0.05, 0));
  return new CanvasTexture(c);
}

class Trail {
  constructor(index, owner) {
    this.index = index;
    this.owner = owner;
    this.width = index ? 0.3 : 0.12; // metres
    this.life = index ? 0.2 : 0.4; // seconds
    this.spots = new Float32Array(POINTS * 4); // x, y, z and when
    this.next = 0;
    this.clear();
  }

  add(x, y, z) {
    const { spots, owner } = this;
    if (this.has) {
      const last = ((this.next + POINTS - 1) % POINTS) * 4;
      const move = Math.abs(spots[last] - x) + Math.abs(spots[last + 1] - y) + Math.abs(spots[last + 2] - z);
      if (move < 0.012) { spots[last + 3] = owner.time; return; }
    }
    const i = this.next * 4;
    spots[i] = x;
    spots[i + 1] = y;
    spots[i + 2] = z;
    spots[i + 3] = owner.time;
    this.next = (this.next + 1) % POINTS;
    this.has = true;
  }

  clear() {
    this.spots.fill(NEVER);
    this.has = false;
  }

  color(hex) {
    const c = this.owner.trailColors[this.index];
    color.set(hex);
    const bright = this.index ? 1.3 : 1.25;
    c.set(color.r * bright, color.g * bright, color.b * bright);
  }
}

export class Effects {
  // ring: how big the timing ring is
  constructor(stage, { ring = 1 } = {}) {
    this.stage = stage;
    this.time = 0;
    this.high = stage.high;
    this.meshes = [];
    this.add = (geometry, material, order, matte) => {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      stage.scene.add(mesh);
      this.meshes.push(mesh);
      if (matte) stage.matte.push(mesh);
      return mesh;
    };
    this.make = (shader, uniforms, more) => new ShaderMaterial({
      ...shader, uniforms, toneMapped: false, transparent: true, depthWrite: false, defines: { GAIN: (this.high ? 1 : TV_GAIN).toFixed(2) }, ...more,
    });
    this.makeTrails();
    this.makeBits();
    this.makeMarks(ring);
    this.makeConfetti();
    this.fresh = 2; // everything is drawn, empty, in the first frames: the chip gets it all now, not at the first smash
  }

  // ---- Trails: ribbons with extra points on a smooth curve between the places given, all in one draw call
  makeTrails() {
    const steps = this.steps = this.high ? 4 : 2, row = this.row = (POINTS - 1) * steps + 1; // samples per trail
    const count = TRAILS * row * 2 + 4;
    this.spotData = new Float32Array(count * 4);
    this.wayData = new Float32Array(count * 4);
    const kind = new Float32Array(count * 3), idx = [];
    for (let t = 0; t < TRAILS; t++) for (let i = 0; i < row; i++) {
      const v = (t * row + i) * 2;
      kind.set([t, -1, 0, t, 1, 0], v * 3);
      if (i) idx.push(v - 2, v - 1, v, v, v - 1, v + 1);
    }
    const head = this.head = count - 4;
    for (let i = 0; i < 4; i++) {
      kind.set([0, i % 2 ? 1 : -1, 1], (head + i) * 3);
      this.spotData[(head + i) * 4 + 3] = i > 1 ? 1 : -1;
    }
    idx.push(head, head + 1, head + 2, head + 2, head + 1, head + 3);
    const g = new BufferGeometry();
    this.spotAttr = new BufferAttribute(this.spotData, 4).setUsage(DynamicDrawUsage);
    this.wayAttr = new BufferAttribute(this.wayData, 4).setUsage(DynamicDrawUsage);
    g.setAttribute('spot', this.spotAttr);
    g.setAttribute('way', this.wayAttr);
    g.setAttribute('kind', new BufferAttribute(kind, 3));
    g.setIndex(idx);
    this.trailColors = [];
    this.trails = [];
    for (let i = 0; i < TRAILS; i++) {
      this.trailColors.push(new Vector3());
      this.trails.push(new Trail(i, this));
      this.trails[i].color(i === 0 ? 0xbfe6ff : i % 2 ? 0x2aa8ff : 0xff8a1f);
    }
    this.trailMesh = this.add(g, this.make(trailShader, { uColors: { value: this.trailColors } }, { blending: AdditiveBlending, side: DoubleSide, forceSinglePass: true }), 5);
  }

  trail(i) { return this.trails[i]; }

  // Writes the living part of each ribbon. The rest is folded into its last point.
  drawTrails() {
    const { spotData: out, wayData: way, steps, row, time } = this;
    let any = false;
    for (let t = 0; t < TRAILS; t++) {
      const trail = this.trails[t], { spots, life, next } = trail, half = trail.width / 2;
      let v = t * row * 2 * 4, alive = 0;
      for (let k = 0; k < POINTS; k++) if (time - spots[((next + k) % POINTS) * 4 + 3] < life) { alive = POINTS - k; break; }
      if (alive < 2) {
        for (let i = 0; i < row * 2; i++) { out[v + 3] = 0; way[v + 3] = 0; v += 4; }
        continue;
      }
      any = true;
      let written = 0;
      for (let k = POINTS - alive; k < POINTS - 1; k++) {
        const first = POINTS - alive, i1 = ((next + k) % POINTS) * 4, i2 = ((next + k + 1) % POINTS) * 4;
        const i0 = k > first ? ((next + k - 1) % POINTS) * 4 : i1, i3 = k < POINTS - 2 ? ((next + k + 2) % POINTS) * 4 : i2;
        const n = k === POINTS - 2 ? steps + 1 : steps;
        for (let s = 0; s < n; s++) {
          // Catmull-Rom: the curve and its direction
          const f = s / steps, f2 = f * f, f3 = f2 * f;
          const a = -0.5 * f3 + f2 - 0.5 * f, b = 1.5 * f3 - 2.5 * f2 + 1, c = -1.5 * f3 + 2 * f2 + 0.5 * f, d = 0.5 * f3 - 0.5 * f2;
          const da = -1.5 * f2 + 2 * f - 0.5, db = 4.5 * f2 - 5 * f, dc = -4.5 * f2 + 4 * f + 0.5, dd = 1.5 * f2 - f;
          const x = spots[i0] * a + spots[i1] * b + spots[i2] * c + spots[i3] * d;
          const y = spots[i0 + 1] * a + spots[i1 + 1] * b + spots[i2 + 1] * c + spots[i3 + 1] * d;
          const z = spots[i0 + 2] * a + spots[i1 + 2] * b + spots[i2 + 2] * c + spots[i3 + 2] * d;
          const dx = spots[i0] * da + spots[i1] * db + spots[i2] * dc + spots[i3] * dd;
          const dy = spots[i0 + 1] * da + spots[i1 + 1] * db + spots[i2 + 1] * dc + spots[i3 + 1] * dd;
          const dz = spots[i0 + 2] * da + spots[i1 + 2] * db + spots[i2 + 2] * dc + spots[i3 + 2] * dd;
          const fresh = Math.max(0, 1 - (time - (spots[i1 + 3] + (spots[i2 + 3] - spots[i1 + 3]) * f)) / life);
          const glow = fresh * fresh, wide = half * (0.25 + 0.75 * fresh);
          for (let e = 0; e < 2; e++) {
            out[v] = x; out[v + 1] = y; out[v + 2] = z; out[v + 3] = wide;
            way[v] = dx; way[v + 1] = dy; way[v + 2] = dz; way[v + 3] = glow;
            v += 4;
          }
          written++;
        }
      }
      for (let i = written * 2; i < row * 2; i++) {
        out[v] = out[v - 8]; out[v + 1] = out[v - 7]; out[v + 2] = out[v - 6]; out[v + 3] = 0;
        way[v] = 0; way[v + 1] = 0; way[v + 2] = 0; way[v + 3] = 0;
        v += 4;
      }
    }
    // The shuttle's own light goes out soon after the last place it was given
    const { spots, next } = this.trails[0], last = ((next + POINTS - 1) % POINTS) * 4, lit = Math.max(0, 1 - (time - spots[last + 3]) * 6);
    for (let i = 0; i < 4; i++) {
      const v = (this.head + i) * 4;
      out[v] = spots[last]; out[v + 1] = spots[last + 1]; out[v + 2] = spots[last + 2];
      way[v + 3] = lit * 0.75;
    }
    this.trailMesh.visible = any || lit > 0;
    if (!this.trailMesh.visible) return;
    this.spotAttr.needsUpdate = true;
    this.wayAttr.needsUpdate = true;
  }

  // ---- Sparks and dust
  makeBits() {
    this.bitCount = this.high ? 420 : 200;
    this.bits = new Float32Array(this.bitCount * 16);
    for (let i = 0; i < this.bitCount; i++) this.bits[i * 16 + 3] = NEVER;
    this.nextBit = 0;
    this.bitsEnd = 0;
    const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('uv', plane.attributes.uv);
    this.bitBuffer = new InstancedInterleavedBuffer(this.bits, 16).setUsage(DynamicDrawUsage);
    ['from', 'move', 'look', 'form'].forEach((name, i) => g.setAttribute(name, new InterleavedBufferAttribute(this.bitBuffer, 4, i * 4)));
    g.instanceCount = this.bitCount;
    this.bitMap = bitTexture();
    this.bitMesh = this.add(g, this.make(bitShader, { uTime: { value: 0 }, tMap: { value: this.bitMap } }, { premultipliedAlpha: true }), 6);
  }

  bit(kind, x, y, z, vx, vy, vz, life, r, g, b, size1, size2, turn, fall) {
    const { bits } = this, i = this.nextBit * 16;
    this.nextBit = (this.nextBit + 1) % this.bitCount;
    bits[i] = x; bits[i + 1] = y; bits[i + 2] = z; bits[i + 3] = this.time;
    bits[i + 4] = vx; bits[i + 5] = vy; bits[i + 6] = vz; bits[i + 7] = life;
    bits[i + 8] = r; bits[i + 9] = g; bits[i + 10] = b; bits[i + 11] = kind;
    bits[i + 12] = size1; bits[i + 13] = size2; bits[i + 14] = turn; bits[i + 15] = fall;
    this.bitsEnd = Math.max(this.bitsEnd, this.time + life);
    this.bitBuffer.needsUpdate = true;
  }

  spark(x, y, z, hex, size) {
    color.set(hex);
    const { r, g, b } = color, turn = Math.random() * 6;
    // Soft light, a white star, and a ring. A smash adds a wider star and ring in the player's colour.
    this.bit(4, x, y, z, 0, 0, 0, 0.13 + size * 0.03, r * 0.7 + 0.1, g * 0.7 + 0.1, b * 0.7 + 0.1, 0.4 + size * 0.35, 0.6 + size * 0.5, 0, 0);
    this.bit(1, x, y, z, 0, 0, 0, 0.13 + size * 0.03, r * 0.4 + 0.75, g * 0.4 + 0.75, b * 0.4 + 0.75, 0.4 + size * 0.3, 0.6 + size * 0.5, turn, 0);
    this.bit(2, x, y, z, 0, 0, 0, 0.2 + size * 0.05, r + 0.15, g + 0.15, b + 0.15, 0.15, 0.5 + size * 0.6, 0, 0);
    if (size > 1.4) {
      this.bit(1, x, y, z, 0, 0, 0, 0.26, r * 0.9, g * 0.9, b * 0.9, 1.1, 2.3, turn + 0.4, 0);
      this.bit(2, x, y, z, 0, 0, 0, 0.36, r * 0.7, g * 0.7, b * 0.7, 0.3, 2.7, 0, 0);
    }
    const streaks = Math.round((this.high ? 12 : 8) + size * (this.high ? 14 : 8));
    for (let i = 0; i < streaks; i++) {
      // Even all round, so a burst never looks lopsided
      const a = (i + Math.random() * 0.8) / streaks * Math.PI * 2, up = Math.random() * 2 - 1, flat = Math.sqrt(1 - up * up);
      const fast = (3.5 + Math.random() * 6.5) * (0.6 + size * 0.55), hot = Math.random() * 0.7;
      this.bit(0, x, y, z, Math.cos(a) * flat * fast, (up * 0.9 + 0.25) * fast, Math.sin(a) * flat * fast, 0.22 + Math.random() * 0.3 + size * 0.05,
        r + hot, g + hot, b + hot, 0.05 + size * 0.018, 0.012, 0, 2.2);
    }
  }

  puff(x, z) {
    // Dust covers rather than glows, so on TV its colour is a screen colour
    const r = this.high ? 0.78 : 0.9, g = this.high ? 0.8 : 0.91, b = 1;
    for (let i = 0; i < 7; i++) {
      const a = (i + Math.random() * 0.7) / 7 * Math.PI * 2, fast = 0.9 + Math.random() * 1.1;
      this.bit(3, x + Math.cos(a) * 0.05, 0.07, z + Math.sin(a) * 0.05, Math.cos(a) * fast, 0.25 + Math.random() * 0.5, Math.sin(a) * fast,
        0.42 + Math.random() * 0.25, r * 0.3, g * 0.3, b * 0.3, 0.12, 0.5 + Math.random() * 0.25, a, 0);
    }
  }

  // ---- Landing marker and timing ring
  makeMarks(ring) {
    const mark = { premultipliedAlpha: true };
    this.targetAt = new Vector4(0, -9, 0, 0);
    this.targetColor = new Vector3(1, 1, 1);
    this.targetMesh = this.add(new PlaneGeometry(3.3, 3.3).rotateX(-Math.PI / 2), this.make(targetShader, { uAt: { value: this.targetAt }, uColor: { value: this.targetColor } }, mark), 2, true);

    this.bubbleAt = new Vector4(0, 0, 0, -1);
    this.popAt = new Vector4(0, 0, 0, 9);
    this.bubbleColor = new Vector3(1, 1, 1);
    this.popColor = new Vector3(1, 1, 1);
    const g = new BufferGeometry(), corners = [];
    for (const k of [0, 1]) corners.push(-1, -1, k, 1, -1, k, 1, 1, k, -1, 1, k);
    g.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    // Drawn over the players: seeing it matters more than being hidden by a back
    this.bubbleMesh = this.add(g, this.make(bubbleShader, { uAt: { value: this.bubbleAt }, uSize: { value: ring }, uPop: { value: this.popAt }, uColor: { value: this.bubbleColor }, uPopColor: { value: this.popColor }, uLoud: { value: 1 }, uWide: { value: ring } }, { ...mark, depthTest: false }), 10, true);
  }

  target(x, z, hex, progress) {
    this.targetMesh.visible = x !== null;
    if (x === null) return;
    color.set(hex);
    this.targetColor.set(color.r, color.g, color.b);
    this.targetAt.set(x, 0.02, z, Math.min(1, Math.max(0, progress)));
  }

  loud(bright, wide) { const u = this.bubbleMesh.material.uniforms; u.uLoud.value = bright; u.uWide.value = wide; }

  // A coloured burst where the racket or the bat meets it: the colour says how good the hit was
  pop(x, y, z, hex, size = 1) {
    color.set(hex);
    const { r, g, b } = color;
    this.popAt.set(x, y, z, 0);
    this.popColor.set(r, g, b);
    this.loud(1, 0.9 * size);
    this.bit(4, x, y, z, 0, 0, 0, 0.3, r * 0.7, g * 0.7, b * 0.7, 1.1 * size, 0.6 * size, 0, 0);
  }

  bubble(x, y, z, hex, progress) {
    const { bubbleAt: at, popAt: pop } = this, before = at.w;
    if (x === null) { at.w = -1; return; }
    color.set(hex);
    this.bubbleColor.set(color.r, color.g, color.b);
    if (progress < 1) { at.set(x, y, z, Math.max(0, progress)); return; }
    if (before >= 0) {
      pop.set(x, y, z, 0);
      this.popColor.copy(this.bubbleColor);
      this.loud(0.3, this.bubbleMesh.material.uniforms.uSize.value); // only "now". The bright one is for the hit
    }
    at.w = -1;
  }

  // ---- Confetti
  makeConfetti() {
    const n = this.high ? 800 : 280, seed = new Float32Array(n * 4), tint = new Float32Array(n * 3);
    const paper = [0x2aa8ff, 0xff8a1f, 0xffe45c, 0x35e09a, 0xff4f9a, 0xf5f7ff];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random();
      color.set(paper[i % paper.length]).toArray(tint, i * 3);
    }
    const g = new InstancedBufferGeometry(), plane = new PlaneGeometry(1, 1);
    g.index = plane.index;
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    g.setAttribute('tint', new InstancedBufferAttribute(tint, 3));
    g.instanceCount = n;
    this.span = new Vector4(1e9, 1e9, 0, 0); // when the confetti started and stopped
    this.confettiMesh = this.add(g, this.make(confettiShader, { uTime: { value: 0 }, uSpan: { value: this.span } }, { transparent: false, depthWrite: true, side: DoubleSide }), 0);
  }

  confetti(on) {
    if (on === this.raining) return;
    this.raining = on;
    if (on) this.span.set(this.time, 1e9, 0, 0);
    else this.span.y = this.time;
  }

  update(dt, t) {
    this.time += dt;
    const { time } = this;
    this.drawTrails();
    this.bitMesh.visible = time < this.bitsEnd;
    this.bitMesh.material.uniforms.uTime.value = time;
    this.popAt.w += dt * 3.6;
    this.bubbleMesh.visible = this.bubbleAt.w >= 0 || this.popAt.w < 1;
    this.confettiMesh.visible = time > this.span.x && time < this.span.y + 6.5;
    this.confettiMesh.material.uniforms.uTime.value = time;
    if (this.fresh > 0) {
      this.fresh--;
      for (let i = 0; i < this.meshes.length; i++) this.meshes[i].visible = true;
      this.targetMesh.visible = this.fresh > 0;
    }
  }

  dispose() {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.removeFromParent();
      const i = this.stage.matte.indexOf(mesh);
      if (i >= 0) this.stage.matte.splice(i, 1);
    }
    this.bitMap.dispose();
  }
}
