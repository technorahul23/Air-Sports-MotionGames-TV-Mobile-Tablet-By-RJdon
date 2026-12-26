// The look of a TV sports broadcast, in one place: the film curve that every picture goes through, the rule that keeps
// purple out of the halls, the plates of the LED boards, and the shadow in the shape of the player's body.
import {
  WebGLRenderTarget, Scene, Camera, SkinnedMesh, ShaderMaterial, Vector2, Vector4, DetachedBindMode, DoubleSide,
  RedFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, DataTexture, RGBAFormat, RepeatWrapping,
} from '../../lib/three/three.module.js';

// A camera's curve: dark parts sink, bright parts roll off softly instead of burning out. White paint in full light ends near 95%.
// On the light level every material ends with it. On High the finished picture goes through it once, in stage.js.
export const GRADE = `
vec3 grade(vec3 c) {
  c = max(mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, .93), 0.) * .82;
  return min(c * (2.51 * c + .03) / (c * (2.3 * c + .56) + .12), 1.);
}`;
// The end of a light level shader. added: for materials that add light to the picture, which is graded already
export const ending = (high) => (high ? '\n#include <colorspace_fragment>\n' : '\ngl_FragColor.rgb = grade(gl_FragColor.rgb);\n#include <colorspace_fragment>\n');

// Violet and purple become a dark blue-grey, as in a real hall. Other colours pass.
const hsl = { h: 0, s: 0, l: 0 };
export function calm(color) {
  color.getHSL(hsl, SRGBColorSpace);
  if (hsl.h > 0.6 && hsl.h < 0.9 && hsl.s > 0.12) color.setHSL(0.585, hsl.s * 0.26, hsl.l * 0.72, SRGBColorSpace);
  return color;
}

// LED boards and scoreboards: a few quiet plates, plain letters, nothing slanted
export const PLATE = { navy: '#0d2038', light: '#c6ced6', grey: '#20262e', ink: '#0d2038', white: '#f4f6f8', gold: '#0b1b30' };
export const inkOn = (plate) => (plate === PLATE.light ? PLATE.ink : plate === PLATE.gold ? '#e8b931' : PLATE.white); // big moments: amber letters
export const FACE = '"Segoe UI", "Helvetica Neue", Roboto, "Noto Sans", Arial, sans-serif';

// ---------------------------------------------------------------- the mat

// Uneven wear of a sports mat, for the floor's shader: red and green = a slight slope, blue = lighter and darker spots,
// alpha = how dull it is. It repeats without a seam. Made of soft random bumps in four sizes.
export function matTexture(size = 256) {
  const high = new Float32Array(size * size), wear = new Float32Array(size * size);
  let seed = 41;
  const luck = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const noise = (cells, out, much) => {
    const grid = Float32Array.from({ length: cells * cells }, luck);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b);
      const at = (m, n) => grid[((j + n) % cells) * cells + (i + m) % cells];
      out[y * size + x] += much * ((at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q - 0.5);
    }
  };
  for (const [cells, much] of [[128, 0.5], [64, 0.7], [20, 0.5]]) noise(cells, high, much);
  for (const [cells, much] of [[5, 0.9], [11, 0.6], [40, 0.35], [128, 0.4]]) noise(cells, wear, much);
  const data = new Uint8Array(size * size * 4), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4, right = y * size + (x + 1) % size, below = ((y + 1) % size) * size + x;
    data[k] = byte(0.5 + (high[i] - high[right]) * 0.9);
    data[k + 1] = byte(0.5 + (high[i] - high[below]) * 0.9);
    data[k + 2] = byte(0.5 + wear[i] * 0.62);
    data[k + 3] = byte(0.5 - wear[i] * 0.8);
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- shadows

const SLIDE = 'vec2 slide = max(p.y, 0.) * uSlide;';

// The players' own shape on the floor, drawn once a frame into a small picture that the floor's shader reads.
// Only for a laptop's light level: a TV keeps the soft spots, and High has real shadows.
// slide: how far the shadow of a point one metre up falls to x and z. most: how many people get one.
export class BodyShade {
  constructor() {
    this.on = true;
    this.slide = new Vector2(-0.41, -0.23);
    this.most = 4;
    this.target = new WebGLRenderTarget(512, 768, { format: RedFormat, type: UnsignedByteType, depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter });
    // uShade: the middle of the area in the world, and one over its size
    this.uniforms = { tShade: { value: this.target.texture }, uShade: { value: new Vector4(0, 0, 1 / 13.4, 1 / 20.2) }, uDark: { value: 0 } };
    this.scene = new Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.camera = new Camera();
    this.twins = new Map(); // the athletes' bodies, and their stand-ins here: same shape, same bones
    this.material = new ShaderMaterial({
      uniforms: { uShade: this.uniforms.uShade, uSlide: { value: this.slide } }, side: DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: `
#include <common>
#include <skinning_pars_vertex>
uniform vec4 uShade; uniform vec2 uSlide;
void main() {
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec3 p = (modelMatrix * vec4(transformed, 1.)).xyz;
  ${SLIDE}
  gl_Position = vec4((p.xz + slide - uShade.xy) * uShade.zw * 2., 0., 1.);
}`,
      fragmentShader: 'void main() { gl_FragColor = vec4(1.); }',
    });
  }

  // The part of the floor that the picture covers, in metres
  area(x, z, w, d) { this.uniforms.uShade.value.set(x, z, 1 / w, 1 / d); }

  // scene: the game's. An athlete is a group whose first part is the body.
  draw(renderer, scene) {
    const { uniforms, twins, scene: own } = this;
    uniforms.uDark.value = this.on ? 1 : 0;
    if (!this.on) return;
    const { x, y, z, w } = uniforms.uShade.value, list = scene.children;
    for (const twin of own.children) twin.visible = false;
    for (let i = 0, n = 0; i < list.length && n < this.most; i++) {
      const root = list[i], body = root.children[0];
      if (!root.visible || !body || !body.isSkinnedMesh || !body.visible) continue;
      if (Math.abs(root.position.x - x) * z > 0.56 || Math.abs(root.position.z - y) * w > 0.56) continue;
      let twin = twins.get(body);
      if (!twin) twins.set(body, twin = this.twin(body));
      twin.geometry = body.geometry;
      twin.visible = true;
      n++;
    }
    renderer.setRenderTarget(this.target);
    renderer.render(own, this.camera);
    renderer.setRenderTarget(null);
    if (twins.size > 8) this.forget();
  }

  twin(body) {
    const t = new SkinnedMesh(body.geometry, this.material);
    t.skeleton = body.skeleton;
    t.bindMode = DetachedBindMode;
    t.frustumCulled = t.matrixAutoUpdate = t.matrixWorldAutoUpdate = false;
    t.boundingSphere = body.boundingSphere;
    t.matrixWorld = body.matrixWorld;
    this.scene.add(t);
    return t;
  }

  // People who have left the court
  forget() {
    for (const [body, twin] of this.twins) if (!body.parent || !body.parent.parent) { this.scene.remove(twin); this.twins.delete(body); }
  }

  dispose() { this.target.dispose(); this.material.dispose(); this.twins.clear(); }
}

// For the floor's shader: 0 in full light, 1 in the middle of a shadow. at: x and z in the world
export const SHADE = `
uniform sampler2D tShade; uniform vec4 uShade; uniform float uDark;
float shade(vec2 at) {
  vec2 uv = (at - uShade.xy) * uShade.zw + .5, edge = abs(uv - .5);
  if (max(edge.x, edge.y) > .497) return 0.;
  vec2 o = uShade.zw * .035;
  return uDark * (textureLod(tShade, uv, .7).r * .4 + (textureLod(tShade, uv + o, 1.5).r + textureLod(tShade, uv - o, 1.5).r) * .3);
}`;
