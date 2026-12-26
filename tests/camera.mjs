// The camera's side of the set-up screen, without a camera: which picture is asked for, the "Sharp camera" setting on made-up webcams, and the three lights.
import assert from 'node:assert/strict';
import { SharpCamera, next, openPicture, wishes } from '../site/js/camera.js';
import { Calibration, cameraLight, lightLight, placeLight } from '../site/js/calibrate.js';
import { readBody } from '../site/js/body.js';
import { pose } from './body.mjs';

const oops = (name) => Object.assign(new Error(name), { name });

// Which picture
{
  const asked = [], camera = (can) => async ({ video }) => { const w = video.width.exact || video.width.ideal; asked.push(w); if (!can.includes(w) || (w === 640 && !can.includes(video.height.exact || video.height.ideal))) throw oops('OverconstrainedError'); return `${w}x${video.height.exact || video.height.ideal}`; };
  assert.equal(await openPicture(camera([640, 360]), 'user', true), '640x360');
  assert.equal(await openPicture(camera([1280]), 'user', true), '1280x720');
  assert.equal(await openPicture(camera([640, 480]), 'user', true), '640x480', 'an old webcam still gets the old request');
  asked.length = 0;
  assert.equal(await openPicture(camera([640, 480]), 'environment', false), '640x480');
  assert.deepEqual(asked, [640], 'a phone is asked once, as before');
  assert.deepEqual(wishes('user', false)[0], { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } });
  let times = 0;
  await assert.rejects(openPicture(async () => { times++; throw oops('NotAllowedError'); }, 'user', true), /NotAllowed/);
  assert.equal(times, 1, 'someone who said no must not be asked again');
  await assert.rejects(openPicture(async () => { throw oops('NotReadableError'); }, 'user', true), /NotReadable/);
}

// A made-up webcam: light = room x time x gain, and never more pictures than the time allows
function webcam({ room, manual = true, refuses = false, deaf = false, lies = false, slow = 30, before = { exposureMode: 'continuous', exposureCompensation: 0 }, rates }) {
  const now = { exposureTime: 312, ...before }, log = [];
  const auto = () => Math.min(640, Math.max(20, (110 / room) * 312)); // automatic: as long as it needs, down to 15 pictures a second
  return {
    log, now,
    getCapabilities: () => ({ ...(manual && { exposureMode: ['continuous', 'manual'], exposureTime: { min: 3, max: 2047 }, exposureCompensation: { min: 0, max: 10 } }), ...(rates && { frameRate: { min: 1, max: rates } }) }),
    getSettings: () => (lies ? { ...now, exposureMode: 'continuous' } : { ...now }),
    applyConstraints(c) {
      log.push(c);
      if (deaf) return new Promise(() => {});
      if (refuses) return Promise.reject(oops('OverconstrainedError'));
      if (c.frameRate) now.rate = c.frameRate.ideal; else for (const a of c.advanced) Object.assign(now, a);
      return Promise.resolve();
    },
    look: async () => {
      const time = now.exposureMode === 'manual' ? now.exposureTime : auto();
      return { light: Math.min(255, room * (time / 312) * (1 + 0.15 * (now.exposureCompensation || 0))), fps: Math.min(now.rate || slow, slow === 30 ? now.rate || 30 : slow, 10000 / time) };
    },
  };
}
const box = () => { const b = { v: null, get: () => b.v, set: (v) => { b.v = v; } }; return b; };
const no = () => Promise.resolve();
const slowly = (ms) => new Promise((ok) => setTimeout(ok, ms / 100)); // so that a camera that never answers loses the race
async function run(cam, keep = box()) {
  const s = new SharpCamera(cam, cam.look, { keep, wait: slowly }), result = await s.sharpen(), time = cam.now.exposureTime, mode = cam.now.exposureMode;
  return { s, keep, result, time, mode };
}
for (const [name, cam, want, time] of [
  ['a bright room', webcam({ room: 400 }), 'sharp', 155],
  ['daylight', webcam({ room: 700 }), 'sharp', 155],
  ['an evening room', webcam({ room: 90 }), 'sharp', 155],
  ['a dim room', webcam({ room: 45 }), 'sharp', 310],
  ['a very dark room', webcam({ room: 8 }), 'dark'],
  ['a slow camera', webcam({ room: 400, slow: 15 }), 'slow'],
  ['no manual mode', webcam({ room: 100, manual: false }), 'refused'],
  ['one that refuses', webcam({ room: 100, refuses: true }), 'refused'],
  ['one that never answers', webcam({ room: 100, deaf: true }), 'refused'],
  ['one that lies', webcam({ room: 100, lies: true }), 'refused'],
]) {
  const r = await run(cam);
  assert.equal(r.result, want, name);
  if (want === 'sharp') {
    assert.deepEqual([r.mode, r.time], ['manual', time], name);
    assert.ok(r.keep.v, `${name}: the old setting is written down before anything else happens`);
    assert.match(r.s.text, /^1\/\d+ s$/);
    await r.s.restore();
  }
  if (!['one that refuses', 'one that never answers'].includes(name)) {
    assert.equal(cam.now.exposureMode, 'continuous', `${name}: automatic again`);
    assert.equal(cam.now.exposureCompensation ?? 0, 0, `${name}: the gain as it was`);
    assert.equal(r.keep.v, null, `${name}: nothing left to repair`);
  }
  assert.ok(cam.log.every((c) => !(c.advanced && (c.frameRate || c.width))), 'size and speed are never mixed with the exposure');
}
{ // somebody had set their camera by hand: exactly that comes back
  const cam = webcam({ room: 400, before: { exposureMode: 'manual', exposureTime: 500, exposureCompensation: 3 } }), r = await run(cam);
  assert.equal(r.result, 'sharp');
  await r.s.restore();
  assert.deepEqual([cam.now.exposureMode, cam.now.exposureTime, cam.now.exposureCompensation], ['manual', 500, 3]);
}
{ // the browser crashes: the next start puts it right, even with the setting off
  const cam = webcam({ room: 400 }), { keep } = await run(cam);
  assert.equal(cam.now.exposureMode, 'manual');
  await new SharpCamera(cam, cam.look, { keep, wait: no }).repair();
  assert.deepEqual([cam.now.exposureMode, cam.now.exposureCompensation, keep.v], ['continuous', 0, null]);
  const log = cam.log.length;
  await new SharpCamera(cam, cam.look, { keep, wait: no }).repair();
  assert.equal(cam.log.length, log, 'an untouched camera stays untouched');
}
// Switched off while the search is still going, at every single step of it: the old setting comes back, and stays
for (const room of [90, 8]) {
  let steps = 0;
  for (let at = 0, going = true; going; at++) {
    const cam = webcam({ room }), keep = box();
    let n = 0, off = null, back = null;
    const s = new SharpCamera(cam, async (ms) => { if (n++ === at) off(); await slowly(ms); return cam.look(); }, { keep, wait: (ms) => { if (n++ === at) off(); return slowly(ms); } });
    off = () => { back = s.restore(); };
    const result = await s.sharpen();
    if (back) { await back; assert.ok(result === 'off' || (room === 8 && result === 'dark'), result); steps++; } else { going = false; await s.restore(); } // dark: it was giving the setting back itself just then
    await slowly(1500);
    assert.deepEqual([cam.now.exposureMode, cam.now.exposureCompensation, keep.v], ['continuous', 0, null], `room ${room}, switched off at step ${at}`);
  }
  assert.ok(steps > 4, `only ${steps} steps`);
}
{ // off and on again at once: it ends sharp, and still knows the first setting
  const cam = webcam({ room: 400 }), s = new SharpCamera(cam, async (ms) => { await slowly(ms); return cam.look(); }, { keep: box(), wait: slowly }), first = s.sharpen();
  await slowly(1500);
  assert.equal(cam.now.exposureMode, 'manual');
  s.restore();
  const second = s.sharpen();
  assert.equal(s.sharpen(), second, 'one search at a time');
  assert.deepEqual([await first, await second, cam.now.exposureMode], ['off', 'sharp', 'manual']);
  await s.restore();
  assert.deepEqual([cam.now.exposureMode, cam.now.exposureCompensation], ['continuous', 0]);
}
{ // the page closes: at once, and the mark stays in case it was too late
  const cam = webcam({ room: 400 }), { s, keep } = await run(cam);
  s.restore(true);
  assert.equal(cam.now.exposureMode, 'continuous');
  assert.ok(keep.v);
}
assert.equal((await run(webcam({ room: 150, manual: false, rates: 60 }))).result, 'sharp', 'no short time by hand, but 60 pictures a second');
{ // says it can do 60, and still sends 29: back to the usual 30
  const cam = webcam({ room: 150, manual: false, rates: 60, slow: 29 });
  assert.deepEqual([(await run(cam)).result, cam.now.rate], ['refused', 30]);
}
assert.deepEqual(next({ time: 155, gain: 0.5 }, { manual: true, light: 30, fps: 30 }), { time: 310, gain: 0.5 });

// The three lights
const seen = (fps, camera = 30, dim = false, n = 3) => Array.from({ length: n }, () => ({ fps, camera, dim }));
assert.equal(cameraLight(seen(29, 30, false, 1)).state, 'wait');
assert.deepEqual(cameraLight(seen(29)), { id: 'camera', state: 'good', text: '30 pictures a second' });
assert.deepEqual([cameraLight(seen(21)).state, cameraLight(seen(12)).state], ['poor', 'bad']);
assert.match(cameraLight(seen(12, 12, true)).text, /lamp/i);
assert.match(cameraLight(seen(12, 30)).text, /charger/i);
assert.match(cameraLight(seen(21, 21, true)).text, /light|lamp/i);
assert.deepEqual([lightLight(120, 120).state, lightLight(60, 70).state, lightLight(30, 60).state, lightLight(null, null).state], ['good', 'poor', 'bad', 'wait']);
assert.match(lightLight(60, 150).text, /window/i);
assert.notEqual(lightLight(35, 120).state, 'bad', 'dark clothes in a light room are not a dark room');
const at = (o) => placeLight([readBody(pose({ torso: 0.17, ...o }), 4 / 3)], '');
assert.equal(at({}).state, 'good');
assert.match(at({ torso: 0.29 }).text, /big step back/i);
assert.equal(at({ torso: 0.29 }).state, 'poor', 'a small room is never locked out');
assert.match(at({ torso: 0.12 }).text, /closer/i);
assert.deepEqual([placeLight([], 'Step into view').state, placeLight([], 'Step into view').text], ['bad', 'Step into view']);

// The countdown waits for a usable camera, offers "Play anyway" after ten seconds, and never waits for good
const stand = [readBody(pose({ torso: 0.17 }), 4 / 3)];
function countdown(camera, { anywayAt = Infinity, light = 120 } = {}) {
  const c = new Calibration(1);
  let offered = null;
  for (let t = 0; t < 60000; t += 40) {
    c.camera = typeof camera === 'function' ? camera(t) : camera;
    if (t >= anywayAt) c.anyway = true;
    const r = c.update(t, stand, 4 / 3, light);
    if (r.stuck && offered === null) offered = t;
    if (r.done) return { t, offered };
  }
  return { t: Infinity, offered };
}
const bad = cameraLight(seen(12)), fine = cameraLight(seen(29));
assert.equal(countdown(null).t, 3000, 'as before for someone who never looked at the speed');
assert.equal(countdown(fine).t, 3000);
assert.equal(countdown((t) => (t < 1600 ? cameraLight([]) : fine)).t, 4600);
assert.deepEqual(countdown(bad, { anywayAt: 12000 }), { t: 15000, offered: 10000 });
const alone = countdown(bad);
assert.ok(alone.offered === 10000 && alone.t < 30000, `someone who can't press anything still gets to play, after ${alone.t} ms`);
assert.ok(countdown(fine, { light: 20 }).offered === 10000, 'a dark room gets the button as well');
assert.equal(new Calibration(1).update(0, [], 4 / 3, 120).stuck, false);
// In dim light the tracker isn't sure of a hip now and then. That must not begin the long wait again, and neither must a camera that is sometimes just fast enough
const unsure = [readBody(pose({ torso: 0.17 }).map((p, i) => (i === 23 ? { ...p, visibility: 0.3 } : p)), 4 / 3)], nobody = [];
function dim({ every = Infinity, seen: what = unsure, camera = () => bad, known = false }) {
  const c = new Calibration(1);
  c.known = known;
  let offered = null, doubt = every;
  for (let t = 0; t < 60000; t += 1000 / 15) {
    let bodies = stand;
    if (t >= doubt) { bodies = what; doubt += every; }
    c.camera = camera(t);
    const r = c.update(t, bodies, 4 / 3, 120);
    if (r.stuck && offered === null) offered = t;
    if (r.done) return { t, offered, anyway: c.anyway };
  }
  return { t: Infinity, offered };
}
for (const [name, how] of [['an unsure hip every 9 s', { every: 9000 }], ['every 2 s', { every: 2000 }], ['nobody found every 4 s', { every: 4000, seen: nobody }], ['a camera on the edge', { camera: (t) => (t % 4000 < 2000 ? bad : fine) }]]) {
  const r = dim(how);
  assert.ok(r.offered < 13000 && r.t < 26000 && r.anyway, `${name}: "Play anyway" after ${r.offered} ms, begun after ${r.t} ms`);
}
{ // whoever walks away for longer does begin again
  const c = new Calibration(1);
  c.camera = bad;
  for (let t = 0; t < 9000; t += 50) c.update(t, stand, 4 / 3, 120);
  for (let t = 9000; t < 11000; t += 50) c.update(t, nobody, 4 / 3, 120);
  assert.equal(c.update(11000, stand, 4 / 3, 120).stuck, false);
}
// The second set-up of a visit doesn't make them wait again, but a picture that is being made sharper is waited for
assert.ok(dim({ known: true }).t < 3100);
const sharper = dim({ known: true, camera: (t) => (t < 5000 ? { state: 'wait', text: 'Making the picture sharper…' } : bad) }).t;
assert.ok(sharper > 7900 && sharper < 8200, `begun after ${sharper} ms`);
console.log('PASS camera: the wide picture, the sharp camera and the three lights');
