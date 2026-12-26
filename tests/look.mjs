// How the game looks, checked without a browser: grown-up bodies, triangle limits, calm colours, and the film curve.
// "node look.mjs". "node look.mjs --pictures" also opens a test browser and measures the real pictures of the hall and the stadium.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { B, KITS, LOOKS, buildBody, measure } from '../site/js/game/athlete-body.js';
import { calm, matTexture } from '../site/js/game/look.js';
import { ADS as HALL } from '../site/js/game/arena.js';
import { ADS as GROUND } from '../site/js/game/stadium-parts.js';
import { Color, SRGBColorSpace } from '../site/lib/three/three.module.js';

const LIMIT = { 0.7: 1650, 1: 2400, 1.5: 5000, 2: 9500 }; // triangles, by detail
const hue = (hex) => { const c = new Color(hex).getHSL({}, SRGBColorSpace); return c; };
const purple = (hex) => { const { h, s } = hue(hex); return h > 0.7 && h < 0.88 && s > 0.2; };
let checks = 0;
const ok = (yes, text) => { checks++; assert.ok(yes, text); };

// The joints: what the movement code, the reach and the rules rely on. Only head, hair and neck may ever move.
const JOINTS = { hips: [0, 0.95, 0], waist: [0, 1.07, 0], chest: [0, 1.2, 0], clavR: [0.05, 1.36, 0.004], armR: [0.188, 1.35, 0.006], elbowR: [0.188, 1.085, 0.006], handR: [0.188, 0.84, 0.006], thighR: [0.09, 0.905, 0], kneeR: [0.09, 0.49, 0], footR: [0.09, 0.085, 0], toeR: [0.09, 0.022, -0.125] };
const plain = measure({ s: 1, head: 1, shoulder: 1, hip: 1 });
for (const [name, at] of Object.entries(JOINTS)) at.forEach((v, k) => ok(Math.abs(plain.bind[B[name] * 3 + k] - v) < 1e-6, `the joint ${name} has moved`));
assert.deepEqual([plain.upper, plain.fore, plain.grip, plain.thigh, plain.shin], [0.265, 0.245, 0.075, 0.415, 0.405], 'the lengths of arms and legs have changed');

// Everyone is a grown-up of about 7.5 heads
LOOKS.forEach((look, i) => {
  const d = measure(look), g = buildBody({ ...look, style: 'bald' }, KITS.blue, { detail: 1, gear: 'none', hand: 'right' }), p = g.attributes.position, w = g.attributes.skinWeight, b = g.attributes.skinIndex;
  let top = 0, chin = 9, wide = 0;
  for (let k = 0; k < p.count; k++) {
    top = Math.max(top, p.getY(k));
    if (b.getX(k) !== B.head || w.getX(k) < 0.999) continue; // only the head itself
    chin = Math.min(chin, p.getY(k));
    if (p.getY(k) > d.bind[B.head * 3 + 1] + 0.12 * d.s) wide = Math.max(wide, Math.abs(p.getX(k))); // above the ears
  }
  const head = top - chin, heads = top / head;
  ok(top > 1.62 && top < 1.88, `look ${i} is ${top.toFixed(2)} m tall`);
  ok(heads > 7.1 && heads < 7.9, `look ${i} is ${heads.toFixed(2)} heads tall, not 7.5`);
  ok(wide * 2 > 0.13 && wide * 2 < 0.165, `the head of look ${i} is ${(wide * 2).toFixed(3)} m wide`);
});

// Every body the game can build: whole numbers, weights that add up, and not too many triangles
const JOBS = [['blue', 'racket'], ['orange', 'racket'], ['coach', 'none'], ['blueCricket', 'bat'], ['orangeCricket', 'bat'], ['violetCricket', 'none'], ['violetKeeper', 'none'], ['umpire', 'none']];
for (const detail of [0.7, 1, 1.5, 2]) for (const [kit, gear] of JOBS) for (const look of [0, 1, 5, 6]) {
  ok(KITS[kit], `the kit ${kit} is missing`);
  const g = buildBody(LOOKS[look], KITS[kit], { detail, gear, hand: 'right' }), n = g.index.count / 3, name = `${kit}, look ${look}, detail ${detail}`;
  ok(n <= LIMIT[detail], `${name}: ${n} triangles, more than ${LIMIT[detail]}`);
  for (const key of ['position', 'normal', 'color', 'uv', 'skinWeight']) ok(g.attributes[key].array.every(Number.isFinite), `${name}: a broken number in ${key}`);
  const w = g.attributes.skinWeight;
  for (let i = 0; i < w.count; i += 7) ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-3, `${name}: the bones' shares don't add up to one`);
}

// Trousers in cricket, and never a skirt over them
for (const kit of ['blueCricket', 'orangeCricket', 'violetCricket']) ok(KITS[kit].long && KITS[kit].trousers, `${kit} has no trousers`);
{
  const width = (kit) => { const p = buildBody(LOOKS[1], KITS[kit], { detail: 1, gear: 'none', hand: 'right' }).attributes.position; let w = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.7 && p.getY(i) < 0.76) w = Math.max(w, Math.abs(p.getX(i))); return w; };
  ok(width('blueCricket') < width('blue') - 0.02, 'the skirt is still there in cricket');
}

// Calm colours: nobody and nothing wears purple, and no kit is a neon colour
for (const [name, kit] of Object.entries(KITS)) for (const key of ['main', 'deep', 'accent', 'trim', 'shorts', 'trousers']) {
  if (!kit[key]) continue;
  const { s, l } = hue(kit[key]);
  ok(!purple(kit[key]), `${name}.${key} is purple`);
  ok(!(s > 0.85 && l > 0.4 && l < 0.7), `${name}.${key} is a neon colour`);
}
for (const hex of ['#4b2ba6', '#8f6bff', '#6a34b8', '#7a3cff']) ok(!purple(`#${calm(new Color(hex)).getHexString()}`), `calm() leaves ${hex} purple`);
{ const green = new Color('#2a7e61'), before = green.getHex(); ok(calm(green).getHex() === before, 'calm() must leave the green court alone'); }

// Trousers in the colour of skin look like bare legs from the sofa
for (const [name, { trousers }] of Object.entries(KITS)) if (trousers) { const { h, s, l } = hue(trousers); ok(!(h < 0.12 && s > 0.2 && l > 0.15), `${name}: the trousers ${trousers} look like skin`); }

// The screen check stands beside the game: no purple hall and no neon crowd there either
for (const [, hex] of readFileSync(new URL('../site/js/scene.js', import.meta.url), 'utf8').matchAll(/(?:#|0x)([0-9a-f]{6})\b/g)) {
  const { h, s, l } = hue(`#${hex}`);
  ok(!(h > 0.62 && h < 0.9 && s > 0.3 && l > 0.1 && l < 0.85), `the screen check has the purple ${hex}`);
  ok(!(s > 0.85 && l > 0.4 && l < 0.6), `the screen check has the neon colour ${hex}`);
}

// The LED boards slide past the corners, which cut the names anywhere. No two halves side by side may make this word
for (const ads of [HALL, GROUND]) {
  const names = ads.flatMap((row) => row.split('|'));
  for (const a of names) for (const b of names) for (let i = 0; i <= a.length; i++) for (let k = 0; k <= b.length; k++) ok(!/NIG+[AER]/.test((a.slice(0, i) + b.slice(k)).replace(/ /g, '')), `"${a.slice(0, i)}" beside "${b.slice(k)}" on the boards`);
}

// The mat's picture: even on average, so it changes neither the court's brightness nor its slope
{
  const { data } = matTexture(64).image, sum = [0, 0, 0, 0];
  for (let i = 0; i < data.length; i++) sum[i % 4] += data[i];
  sum.forEach((v, k) => ok(Math.abs(v / (data.length / 4) - 127.5) < 9, `channel ${k} of the mat is ${Math.round(v / (data.length / 4))}, not about 128`));
}
console.log(`PASS look: ${checks} checks, everyone about 7.5 heads tall`);

if (process.argv.includes('--pictures')) await pictures();

// The real pictures: a bright court, a dark crowd, no purple, and shadows where the players stand
async function pictures() {
  const { default: puppeteer } = await import('puppeteer-core'), { serve } = await import('./serve.mjs');
  const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
  const web = await serve(), browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist'] }), errors = [];
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 720 });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (['error', 'warn'].includes(m.type()) && !/404|WebSocket|ERR_/.test(m.text())) errors.push(m.text().slice(0, 300)); });
    await page.goto(`http://localhost:${web.address().port}/js/config.js`); // any page of the same address, without the game
    for (const level of ['tv', 'laptop', 'high']) for (const place of ['arena', 'stadium']) {
      const out = await page.evaluate(measurePicture, level, place), name = `${place}, ${level}`;
      ok(out.stands < out.floor * 0.35, `${name}: the stands are ${Math.round(100 * out.stands / out.floor)}% as bright as the floor, more than 35%`);
      ok(out.purple < 0.03, `${name}: ${(out.purple * 100).toFixed(1)}% of the picture is purple`);
      ok(out.burnt < 0.02, `${name}: ${(out.burnt * 100).toFixed(1)}% of the picture is burnt out`);
      if (level !== 'high') ok(out.calls <= 60 && out.triangles <= 50000, `${name}: ${out.calls} draws, ${out.triangles} triangles`);
      if (level === 'laptop') ok(out.empty < 0.001 && out.shade > 0.001 && out.away < 1.1, `${name}: the shadow covers ${out.empty} without and ${out.shade} with a player, ${out.away.toFixed(2)} m from the feet`);
      console.log(`PASS ${name}: floor ${out.floor.toFixed(2)}, stands ${out.stands.toFixed(2)}, ${out.calls} draws, ${Math.round(out.triangles / 1000)}k triangles${level === 'laptop' ? `, shadow ${out.away.toFixed(2)} m from the feet` : ''}`);
    }
    const cards = await stretch(await browser.newPage(), web, errors);
    for (const [who, free] of Object.entries(cards)) ok(free > 0, `workout: ${who}'s hand goes ${Math.round(-free)} dots behind the card`);
    console.log(`PASS workout: with their arms out, both hands stay clear of the cards (${Object.values(cards).map(Math.round).join(' and ')} dots)`);
    assert.deepEqual(errors, [], 'errors in the browser');
  } finally { await browser.close().catch(() => {}); web.close(); }
}

// Jumping jacks in the real game: how far the fingertips stay away from the two cards at the top. The player's figure stands like
// the coach's in a mirror, and nobody moves it here, so the coach's hands are measured on both sides
async function stretch(page, web, errors) {
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 1920, height: 1080 });
  await page.evaluateOnNewDocument(() => localStorage.setItem('airsports', JSON.stringify({ settings: { graphics: 'tv' } })));
  await page.goto(`http://localhost:${web.address().port}/?peerport=9&nocache`);
  await page.waitForSelector('#launch:not([hidden])');
  await page.click('#play');
  await page.waitForFunction(() => window.airsports && airsports.game.screen === 'pair', { timeout: 60000 });
  await page.evaluate(() => { const { press, game } = airsports; airsports.stage.watch = () => {}; press('keys'); press('workout'); press('start'); if (game.screen === 'how') press('start'); });
  await page.waitForFunction(() => airsports.game.playing && airsports.game.venue.state === 'play' && airsports.game.venue.coaching, { timeout: 40000 });
  return page.evaluate(async () => {
    const { Vector3 } = await import('/lib/three/three.module.js'), { venue } = airsports.game, { gym } = venue, { workout, coach } = gym, at = new Vector3(), free = { you: 999, coach: 999 };
    Object.assign(workout.part, { name: 'Jumping jacks', mood: 'coachJacks', seconds: 60 });
    workout.count = 38; // two wide digits
    gym.begin(workout.part);
    for (const from = performance.now(); performance.now() - from < 5000;) {
      await new Promise(requestAnimationFrame);
      if (performance.now() - from < 1000) continue; // the camera and the coach are still on their way
      const [name, count] = ['.h-exercise', '.h-reps'].map((s) => document.querySelector(s).getBoundingClientRect());
      for (const hand of [10, 15]) for (const side of [1, -1]) {
        const h = hand * 3, e = h - 6, tip = (k) => coach.p[h + k] + 0.7 * (coach.p[h + k] - coach.p[e + k]); // from the wrist on to the fingers
        at.set(tip(0), tip(1), tip(2)).applyMatrix4(coach.root.matrixWorld);
        at.x *= side;
        at.project(venue.near);
        const x = (at.x + 1) * innerWidth / 2, y = (1 - at.y) * innerHeight / 2;
        if (side < 0 && y < name.bottom) free.you = Math.min(free.you, x - name.right);
        if (side > 0 && y < count.bottom) free.coach = Math.min(free.coach, count.left - x);
      }
    }
    return free;
  });
}

// Runs in the page: draws one still of the place and reads it back
async function measurePicture(level, place) {
  const [{ Stage }, { Athlete }, venue, T] = await Promise.all([import('/js/game/stage.js'), import('/js/game/athlete.js'), import(`/js/game/${place}.js`), import('/lib/three/three.module.js')]);
  document.documentElement.innerHTML = '<body style="margin:0"><canvas style="width:1280px;height:720px;display:block"></canvas></body>';
  const canvas = document.querySelector('canvas'), stage = new Stage(canvas, { level: level === 'high' ? 'high' : 'tv', sharp: level === 'laptop' }), cricket = place === 'stadium';
  const hall = new (cricket ? venue.Stadium : venue.Arena)(stage), camera = new T.PerspectiveCamera(cricket ? 38 : 44, 16 / 9, 0.1, 190), gl = stage.renderer.getContext();
  if (cricket) { camera.position.set(0.5, 2.5, 15.6); camera.lookAt(0, 1, -8); hall.focus(0, 6); } else { camera.position.set(0, 3.55, 10.3); camera.lookAt(0, 1.35, -1.7); }
  for (let i = 0; i < 120; i++) hall.update(1 / 60, i / 60, 0.3);
  // How much of the shadow picture is dark, and how far its middle is from a point on the floor
  const shadow = (x, z) => {
    if (!stage.rich) return [0, 0];
    const { target, uniforms } = stage.shade, { width: w, height: h } = target, data = new Uint8Array(w * h), a = uniforms.uShade.value; // one byte a dot
    stage.renderer.readRenderTargetPixels(target, 0, 0, w, h, data);
    let n = 0, sx = 0, sz = 0;
    for (let i = 0; i < w * h; i++) if (data[i] > 127) { n++; sx += ((i % w) + 0.5) / w - 0.5; sz += (Math.floor(i / w) + 0.5) / h - 0.5; }
    return [n / (w * h), n ? Math.hypot(sx / n / a.z + a.x - x, sz / n / a.w + a.y - z) : 0];
  };
  stage.render([camera], 1 / 60);
  const [empty] = shadow(0, 0), x = cricket ? -0.4 : 1, z = cricket ? 8.9 : 3.9;
  const man = new Athlete({ detail: level === 'high' ? 2 : level === 'laptop' ? 1.5 : 1, kit: cricket ? 'blueCricket' : 'blue', gear: cricket ? 'bat' : 'racket' });
  man.place(x, 0, z, 0);
  stage.scene.add(man.root);
  for (let i = 0; i < 40; i++) man.update(1 / 60, i / 60);
  stage.render([camera], 1 / 60);
  const w = canvas.width, h = canvas.height, data = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  // Average light (not screen numbers) of a box, in shares of the picture from the top left
  const light = (x1, y1, x2, y2) => {
    let sum = 0, n = 0;
    for (let j = Math.round((1 - y2) * h); j < (1 - y1) * h; j += 2) for (let i = Math.round(x1 * w); i < x2 * w; i += 2) { const k = (j * w + i) * 4; sum += 0.2126 * (data[k] / 255) ** 2.2 + 0.7152 * (data[k + 1] / 255) ** 2.2 + 0.0722 * (data[k + 2] / 255) ** 2.2; n++; }
    return sum / n;
  };
  let purple = 0, burnt = 0;
  for (let k = 0; k < data.length; k += 4) {
    const r = data[k] / 255, g = data[k + 1] / 255, b = data[k + 2] / 255, max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
    if (min > 0.985) burnt++;
    if (c < 0.04 || max < 0.15) continue;
    const l = (max + min) / 2, s = c / (1 - Math.abs(2 * l - 1)), hue = ((max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4) / 6);
    if (hue > 0.7 && hue < 0.86 && s > 0.35) purple++;
  }
  const [shade, away] = shadow(x, z), n = data.length / 4;
  const out = { floor: cricket ? light(0.05, 0.62, 0.35, 0.95) : light(0.35, 0.7, 0.65, 0.95), stands: cricket ? light(0, 0.2, 0.3, 0.38) : light(0.05, 0.18, 0.95, 0.33), purple: purple / n, burnt: burnt / n, empty, shade, away, calls: stage.cost.calls, triangles: stage.cost.triangles };
  man.dispose();
  hall.dispose();
  stage.dispose();
  return out;
}
