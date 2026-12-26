// The picture itself: the renderer, the picture quality, body-shaped shadows on a laptop, and on the High level the floor reflection, glow and film curve.
import {
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, OrthographicCamera, Mesh, BufferGeometry, BufferAttribute,
  ShaderMaterial, Color, Vector2, PCFShadowMap, HalfFloatType, UnsignedInt101111Type, RGBAFormat, RGBFormat,
  LinearFilter, LinearMipmapLinearFilter, NoBlending, AdditiveBlending,
} from '../../lib/three/three.module.js';
import { BodyShade, GRADE } from './look.js';

// Picture heights in pixels, best first. The width follows the screen's shape.
const RUNGS = { tv: [720, 630, 540], high: [1440, 1080, 900, 720], sharp: [1080, 900, 720, 630, 540] };
const SAMPLE = 60; // frames per speed check
const GLOWS = 4; // glow pictures, from a quarter of the size down

const vertexShader = 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const down = `
uniform sampler2D tMap; uniform vec2 uStep; uniform float uFrom; varying vec2 vUv;
vec3 at(float x, float y) { return min(texture2D(tMap, vUv + uStep * vec2(x, y)).rgb, 5.); }
void main() {
  vec3 c = (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .25;
  float peak = max(c.r, max(c.g, c.b));
  c *= smoothstep(uFrom, uFrom + .7, peak + step(uFrom, 0.)); // only what is brighter than white glows
  gl_FragColor = vec4(c, 1.);
}`;
const up = `
uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
vec3 at(float x, float y) { return texture2D(tMap, vUv + uStep * vec2(x, y)).rgb; }
void main() {
  gl_FragColor = vec4((at(-.75, -.75) + at(.75, -.75) + at(-.75, .75) + at(.75, .75)) * .25, 1.);
}`;
const finish = `
uniform sampler2D tMap; uniform sampler2D tGlow; uniform float uGlow; uniform float uEdge; varying vec2 vUv;
${GRADE}
void main() {
  vec3 c = texture2D(tMap, vUv).rgb + texture2D(tGlow, vUv).rgb * uGlow;
  vec2 d = vUv - .5;
  c = grade(c * (1. - uEdge * smoothstep(.12, .62, dot(d, d) * 1.25)));
  gl_FragColor = vec4(min(c, 1.), 1.);
  #include <colorspace_fragment>
  // A little noise hides the steps in dark gradients
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
}`;

export class Stage {
  // sharp: the light version on a laptop, which can draw more pixels than a TV. That one is also rich: rounder near players and real body shadows.
  constructor(canvas, { level = 'tv', sharp = false, smooth = true, rung = 0 } = {}) {
    this.level = level;
    this.high = level === 'high';
    this.rich = sharp && !this.high;
    this.canvas = canvas;
    this.rungs = RUNGS[sharp && !this.high ? 'sharp' : level];
    this.rung = Math.min(rung, this.rungs.length - 1);
    this.punch = 0;
    this.slow = false;
    this.matte = []; // things the floor doesn't mirror, filled by whoever makes them
    this.floor = null; // uniforms of a glossy floor at y = 0: { tMirror, uMirror }. Set by the arena on High
    this.now = { calls: 0, triangles: 0, extraCalls: 0, extraTriangles: 0, width: 0, height: 0, rung: 0, fps: 0, hz: 60 };

    const renderer = this.renderer = new WebGLRenderer({
      canvas, antialias: smooth && !this.high, depth: !this.high, alpha: false, stencil: false, powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(1);
    renderer.info.autoReset = false; // a frame is several passes
    const scene = this.scene = new Scene();
    scene.background = new Color(0x05070a);
    scene.matrixWorldAutoUpdate = false; // done once a frame here, not once a pass
    if (this.high) this.makeHigh(smooth);
    if (this.rich) this.shade = new BodyShade(); // the venue says which part of the floor it covers
    this.resetSample();
    this.resize();
  }

  makeHigh(smooth) {
    const { renderer } = this, gl = renderer.getContext();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    renderer.shadowMap.autoUpdate = false; // once a frame, even with two cameras and a mirror
    // Half the memory traffic of half floats, where the chip can draw smooth edges into it
    const modes = renderer.extensions.has('EXT_color_buffer_float') && gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES);
    const small = !!modes && modes[0] >= 4;
    const target = (more) => new WebGLRenderTarget(4, 4, {
      type: small ? UnsignedInt101111Type : HalfFloatType, format: small ? RGBFormat : RGBAFormat, depthBuffer: false, magFilter: LinearFilter, minFilter: LinearFilter, ...more,
    });
    this.picture = target({ depthBuffer: true, samples: smooth ? 4 : 0, resolveDepthBuffer: false });
    this.mirror = target({ depthBuffer: true, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
    this.mirrorCamera = new PerspectiveCamera();
    this.mirrorCamera.matrixAutoUpdate = false;
    this.glows = [];
    for (let i = 0; i < GLOWS; i++) this.glows.push(target());

    const pass = (fragmentShader, blending, extra) => new ShaderMaterial({
      vertexShader, fragmentShader, blending, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tMap: { value: null }, uStep: { value: new Vector2() }, ...extra },
    });
    this.down = pass(down, NoBlending, { uFrom: { value: 0 } });
    this.up = pass(up, AdditiveBlending);
    this.finish = pass(finish, NoBlending, { tGlow: { value: this.glows[0].texture }, uGlow: { value: 0 }, uEdge: { value: 0 } });
    this.finish.uniforms.tMap.value = this.picture.texture;
    const triangle = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sheet = new Mesh(triangle, this.finish);
    this.sheet.frustumCulled = false;
    this.sheetScene = new Scene().add(this.sheet);
    this.sheetCamera = new OrthographicCamera();
  }

  // Heights that make sense on this screen: never more than it really has
  height(rung) { return Math.min(this.rungs[rung], this.real); }

  resize() {
    const { canvas, now } = this, ratio = globalThis.devicePixelRatio || 1;
    this.real = Math.max(240, Math.round((canvas.clientHeight || 720) * ratio));
    const shape = canvas.clientWidth && canvas.clientHeight ? canvas.clientWidth / canvas.clientHeight : 16 / 9;
    const h = this.height(this.rung), w = Math.round(h * shape / 2) * 2; // even, so split screen has two equal halves
    now.rung = this.rung;
    if (w === now.width && h === now.height) return;
    now.width = w;
    now.height = h;
    this.renderer.setSize(w, h, false);
    if (!this.high) return;
    this.picture.setSize(w, h);
    this.mirror.setSize(Math.round(w / 3), Math.round(h / 3));
    for (let i = 0; i < GLOWS; i++) this.glows[i].setSize(Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2)));
  }

  render(cameras, dt) {
    const { renderer, scene, now, high } = this, { info } = renderer;
    info.reset();
    this.punch = Math.max(0, this.punch - dt * 2.2);
    scene.updateMatrixWorld();
    if (high) renderer.shadowMap.needsUpdate = true;
    const split = cameras.length > 1, w = split ? now.width / 2 : now.width, h = now.height;
    let calls = 0, triangles = 0;
    if (this.rich) { // counted with the picture, because the light level has a budget
      this.shade.draw(renderer, scene);
      calls = info.render.calls;
      triangles = info.render.triangles;
    }
    for (let i = 0; i < (split ? 2 : 1); i++) {
      const camera = cameras[i], x = i * w;
      if (camera.aspect !== w / h) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      if (high && this.floor) this.drawMirror(camera, x, w, h, split);
      calls -= info.render.calls;
      triangles -= info.render.triangles;
      if (high) {
        this.picture.viewport.set(x, 0, w, h);
        this.picture.scissor.set(x, 0, w, h);
        this.picture.scissorTest = split;
        renderer.setRenderTarget(this.picture);
      } else {
        renderer.setViewport(x, 0, w, h);
        renderer.setScissor(x, 0, w, h);
        renderer.setScissorTest(split);
      }
      renderer.render(scene, camera);
      calls += info.render.calls;
      triangles += info.render.triangles;
    }
    if (high) this.develop();
    now.calls = calls;
    now.triangles = triangles;
    now.extraCalls = info.render.calls - calls;
    now.extraTriangles = info.render.triangles - triangles;
  }

  // Draws the hall again from under the floor, at a third of the size. The floor's shader reads it at the same place
  // on the screen, upside down, so no projection is needed.
  drawMirror(camera, x, w, h, split) {
    const { mirror, mirrorCamera: m, matte, floor, renderer } = this;
    camera.updateMatrixWorld();
    const a = camera.matrixWorld.elements, b = m.matrix.elements;
    for (let i = 0; i < 16; i++) b[i] = a[i];
    b[1] = -a[1]; b[4] = -a[4]; b[6] = -a[6]; b[9] = -a[9]; b[13] = -a[13];
    m.matrixWorldNeedsUpdate = true;
    m.projectionMatrix.copy(camera.projectionMatrix);
    m.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.viewport.set(0, 0, split ? mirror.width / 2 : mirror.width, mirror.height);
    for (let i = 0; i < matte.length; i++) {
      matte[i].userData.shown = matte[i].visible;
      matte[i].visible = false;
    }
    renderer.setRenderTarget(mirror);
    renderer.render(this.scene, m);
    for (let i = 0; i < matte.length; i++) matte[i].visible = matte[i].userData.shown;
    floor.tMirror.value = mirror.texture;
    floor.uMirror.value.set(x, (split ? 0.5 : 1) / w, 1 / h);
  }

  // Glow and grade, then on to the canvas
  develop() {
    const { renderer, glows, picture, down: d, up: u, finish: f, punch } = this;
    renderer.autoClear = false;
    let from = picture;
    d.uniforms.uFrom.value = 0.95;
    for (let i = 0; i < GLOWS; i++) {
      this.pass(d, from, glows[i]);
      d.uniforms.uFrom.value = -1;
      from = glows[i];
    }
    for (let i = GLOWS - 1; i > 0; i--) this.pass(u, glows[i], glows[i - 1]);
    f.uniforms.uGlow.value = 0.16 + punch * 0.12;
    f.uniforms.uEdge.value = 0.3 + punch * 0.2;
    this.sheet.material = f;
    renderer.setRenderTarget(null);
    renderer.render(this.sheetScene, this.sheetCamera);
    renderer.autoClear = true;
  }

  pass(material, from, to) {
    material.uniforms.tMap.value = from.texture;
    material.uniforms.uStep.value.set(1 / from.width, 1 / from.height);
    this.sheet.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.sheetScene, this.sheetCamera);
  }

  resetSample() {
    this.last = 0;
    this.wait = SAMPLE; // the first frames after a change are always slow
    this.bad = 0;
    this.clearSample();
  }

  clearSample() { this.count = this.sum = this.worst = this.second = this.third = this.steady = this.quick = 0; }

  // Once a frame. Goes down a rung when two checks in a row miss the screen's speed, and up again after 20 good ones, once per size that
  // turns out too heavy. calm: no rally is running, so the picture may change size upwards. this.most: all this screen can show, if that's under 50.
  watch(time, calm = true) {
    const gap = time - this.last;
    this.last = time;
    if (gap <= 0 || gap > 1000 || document.hidden) { this.wait = Math.max(this.wait, 10); return; }
    if (this.wait > 0) { this.wait--; return; }
    this.count++;
    this.sum += gap;
    // The three longest frames are left out, so one hiccup changes nothing
    if (gap > this.worst) { this.third = this.second; this.second = this.worst; this.worst = gap; }
    else if (gap > this.second) { this.third = this.second; this.second = gap; }
    else if (gap > this.third) this.third = gap;
    if (gap > 18.4 && gap < 21.6) this.steady++;
    if (gap < 18.4) this.quick++;
    if (this.count < SAMPLE) return;

    const { now } = this, last = this.rungs.length - 1;
    // Frames that come every 20 ms and never faster mean a 50 Hz screen
    if (this.steady > SAMPLE * 0.75 && this.quick < SAMPLE * 0.1) now.hz = 50;
    else if (this.quick > SAMPLE * 0.3) { now.hz = 60; this.most = 0; } // it was set to 60 Hz meanwhile
    if (this.most) now.hz = this.most;
    now.fps = 1000 * SAMPLE / this.sum;
    const held = 1000 * (SAMPLE - 3) / (this.sum - this.worst - this.second - this.third);
    this.clearSample();
    this.bad = held < now.hz * 0.93 ? this.bad + 1 : 0;
    this.good = held > now.hz * 0.97 ? (this.good || 0) + 1 : 0;
    if (this.good > 19) {
      this.tried = Infinity; // this size has proven itself
      if (calm && this.rung > (this.lowest || 0)) { this.tried = --this.rung; this.good = 0; this.resize(); this.resetSample(); return; }
    }
    if (this.rung === last) {
      if (this.bad > 1) this.slow = held < Math.min(now.hz === 50 ? 45 : 50, now.hz * 0.93);
      else if (!this.bad) this.slow = false;
    } else if (this.bad > 1 && this.rich && this.shade.on) {
      this.shade.on = false; // the shadows go before the sharpness
      this.resetSample();
    } else if (this.bad > 1) {
      const before = this.height(this.rung);
      while (this.rung < last && this.height(++this.rung) >= before);
      if (this.rung > this.tried) this.lowest = this.rung; // it was too heavy: don't try it again
      this.resize();
      this.resetSample();
    }
  }

  // Less work for the graphics chip, for when the camera's tracker needs more of it: first without the body shadows, then one step fewer pixels.
  // true if there was something to give up
  lower(least = 720) {
    if (this.rich && this.shade.on) { this.shade.on = false; this.resetSample(); return true; }
    if (this.rung >= this.rungs.length - 1 || this.height(this.rung + 1) < least) return false;
    this.rung++;
    this.lowest = this.rung;
    this.resize();
    this.resetSample();
    return true;
  }

  get cost() { return this.now; }

  // The same canvas can be used again, but smooth edges and the like are fixed for a canvas's life:
  // to change level, start with a new canvas.
  dispose() {
    if (this.shade) this.shade.dispose();
    if (this.high) {
      for (const t of [this.picture, this.mirror, ...this.glows]) t.dispose();
      for (const m of [this.down, this.up, this.finish]) m.dispose();
      this.sheet.geometry.dispose();
    }
    this.renderer.setRenderTarget(null);
    this.renderer.resetState();
    this.renderer.dispose();
  }
}
