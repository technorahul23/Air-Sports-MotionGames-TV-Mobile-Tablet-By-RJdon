// Decides when everyone is standing in a good place. All must be well for 3 seconds.
// It also says how good the camera, the light and the place are: three lights on the set-up screen, each with one line of advice.
export const HOLD = 3000;
const APART = 3; // torsos, about 1.5 metres
const STUCK = 10000, ENOUGH = 20000; // ms with only the camera or the light in the way: then "Play anyway" is offered, and then it starts by itself, so nobody is ever locked out
const DOUBT = 1000; // ms. In dim light a hip or the head is unsure now and then: that must not begin the long wait again

// What the camera can see of a player, from the top down.
export function view(body) {
  const seen = (...ids) => ids.every((i) => body.p[i].v > 0.5 && Math.abs(body.p[i].y) < 0.5);
  if (!seen(0, 11, 12, 23, 24)) return 'part';
  if (!seen(25, 26)) return 'hips';
  return seen(27, 28) ? 'ankles' : 'knees';
}

// state: 'good', 'poor' (it works, but could be better), 'bad' or 'wait'
const light = (id, state, text) => ({ id, state, text });

// list: the last seconds, each { fps: pictures the tracker managed, camera: pictures the camera sent, dim: the camera itself was slow }
export function cameraLight(list) {
  if (list.length < 2) return light('camera', 'wait', 'Checking the camera…');
  const last = list.slice(-3).sort((a, b) => a.fps - b.fps), { fps } = last[last.length >> 1], dim = last.filter((q) => q.dim).length * 2 > last.length;
  if (fps >= 25) return light('camera', 'good', `${Math.round(fps / 5) * 5} pictures a second`);
  if (fps >= 18) return light('camera', 'poor', `Fast swings may be missed. ${dim ? 'More light helps' : 'Plug in the charger'}`);
  return light('camera', 'bad', dim ? 'Too slow. Put a lamp beside it, shining on you' : 'Too slow. Plug in the charger and close other apps');
}

// Brightness, 0 to 255: of the head and chest, and of the whole picture. A dark shirt in a light room is no reason to complain
export function lightLight(player, whole) {
  if (whole === null || whole === undefined) return light('light', 'wait', 'Checking the light…');
  const dark = 'Too dark. Turn on a light in front of you', seen = player ?? whole;
  if (whole - seen > 60) return light('light', 'poor', 'Bright window behind you. Close the curtain');
  if (seen < 45 && whole < 90) return light('light', 'bad', dark);
  if (seen < 80 && whole < 110) return light('light', 'poor', 'A bit dark. A light in front of you helps');
  return light('light', 'good', 'Good');
}

// The distance, from the length of the body in the picture. Only advice: small rooms exist. problem: what Calibration has to complain about, or ''
export function placeLight(bodies, problem) {
  if (problem) return light('place', 'bad', problem);
  for (const b of bodies) {
    if (b.torso > 0.27 || view(b) !== 'ankles') return light('place', 'poor', 'One big step back, so your feet are in view');
    if (b.torso < 0.13) return light('place', 'poor', 'One step closer');
  }
  return light('place', bodies.length ? 'good' : 'wait', bodies.length ? 'Good' : '');
}

export class Calibration {
  // camera: what cameraLight() says, set from outside when it's known. anyway: the player wants to begin although the camera is slow or the room is dark.
  // known: they wanted that before, on this visit, so they aren't made to wait for it again. Only a camera that is still getting ready is worth a moment
  constructor(count) { Object.assign(this, { count, since: null, lastGood: 0, camera: null, anyway: false, known: false, placedAt: null, placeSeen: 0, bodies: [] }); }

  // light is the picture's average brightness, 0 to 255, or null when it wasn't measured.
  update(t, bodies, aspect, light) {
    this.bodies = bodies;
    const place = this.problem(bodies, aspect), dark = light !== null && light < 40 ? 'Too dark. Turn on a light' : null;
    const { state, text } = this.camera || {}, room = dark || (['bad', 'wait'].includes(state) ? text : null); // what someone may choose to ignore
    if (!place) { this.placedAt ??= t; this.placeSeen = t; } else if (t - this.placeSeen > DOUBT) this.placedAt = null;
    const waited = room && this.placedAt !== null ? t - this.placedAt : 0; // since they stand well, also when the light goes back and forth between slow and just fast enough
    if (waited >= ENOUGH) this.anyway = true;
    const stuck = waited >= STUCK && !this.anyway;
    const problem = this.anyway || (this.known && state !== 'wait') ? place : dark || place || room;
    if (problem) {
      if (this.since === null || t - this.lastGood > 250) this.since = null; // forgive one bad frame
      return { ok: false, message: problem, place, stuck, progress: 0, done: false, knees: true };
    }
    if (this.since === null) this.since = t;
    this.lastGood = t;
    const progress = Math.min(1, (t - this.since) / HOLD);
    const knees = bodies.every((b) => view(b) !== 'hips');
    return { ok: true, message: `Hold still… ${Math.max(1, Math.ceil(3 - 3 * progress))}`, place: null, stuck: false, progress, done: progress >= 1, knees };
  }

  problem(bodies, aspect) {
    if (bodies.length < this.count) return this.count === 2 ? 'Both players, step into view' : 'Step into view';
    for (const b of bodies.slice(0, this.count)) {
      if (Math.abs(b.center.x) > aspect / 2 - 0.4 * b.torso) return 'Move towards the middle';
      if (view(b) === 'part') return 'Step back. Show your head and hips';
      if (b.shoulders.y - 0.8 * b.torso < -0.5) return 'Step back, or tilt the camera up';
      if (b.torso < 0.1) return 'Come a little closer';
    }
    if (this.count === 2 && Math.abs(bodies[0].center.x - bodies[1].center.x) < APART * Math.max(bodies[0].torso, bodies[1].torso)) {
      return 'Move apart, about two big steps';
    }
    return null;
  }
}
