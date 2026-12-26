// Small binary messages between the phone and the TV.
import { KEY } from './body.js';

export const DOT = 1, PING = 2, PONG = 3, POSE = 4;

// Padded to 240 bytes, about the size of two players' body points, so the link is tested fairly.
const dotBuffer = new ArrayBuffer(240);
const dotView = new DataView(dotBuffer);
export function packDot(seq, time, x, y, down) {
  dotView.setUint8(0, DOT);
  dotView.setUint8(1, down ? 1 : 0);
  dotView.setUint16(2, seq);
  dotView.setFloat64(4, time);
  dotView.setFloat32(12, x);
  dotView.setFloat32(16, y);
  return dotBuffer;
}

// A reply carries the phone's own clock, so the TV can work out the difference.
export function packPing(type, time, clock = 0) {
  const v = new DataView(new ArrayBuffer(20));
  v.setUint8(0, type);
  v.setFloat64(4, time);
  v.setFloat64(12, clock);
  return v.buffer;
}

// Body positions: a 14-byte header, then 65 bytes a player (13 points and how the body moves), then 11 bytes for each repeated "swing started".
// Version 1 had 62 bytes: without the depth (Int16, mm towards the camera) and the flags (bit 0: the legs move, the rest is 0 for now).
// It is still read, and still written to a TV that doesn't say it knows version 2 (see net.js).
export const POSE_VERSION = 2;
const POINTS = KEY.length, BODY = 3 + POINTS * 4, OLD = BODY + 7, PLAYER = BODY + 10, START = 11, UNKNOWN = -32768;
const whole = (n, most) => Math.max(-most, Math.min(most, Math.round(n))) || 0;
export function packPose(seq, time, players, starts, bodies, deep = true) {
  const here = players.map((p, i) => [p, i]).filter(([p]) => p), size = deep ? PLAYER : OLD;
  const v = new DataView(new ArrayBuffer(14 + here.length * size + starts.length * START));
  v.setUint8(0, POSE);
  v.setUint16(2, seq);
  v.setFloat64(4, time);
  v.setUint8(12, here.length);
  v.setUint8(13, starts.length);
  let o = 14;
  for (const [p, i] of here) {
    v.setUint8(o, i);
    v.setUint16(o + 1, p.reduce((bits, q, k) => bits | (q.ok ? 1 << k : 0), 0));
    p.forEach((q, k) => {
      v.setInt16(o + 3 + k * 4, whole(q.x * 10000, 32767));
      v.setInt16(o + 5 + k * 4, whole(q.y * 10000, 32767));
    });
    const b = bodies && bodies[i];
    if (b) {
      v.setInt16(o + BODY, whole(b.x * 1000, 32767));
      v.setInt16(o + BODY + 2, whole(b.up * 1000, 32767));
      v.setUint8(o + BODY + 4, whole(b.crouch * 255, 255));
      v.setInt8(o + BODY + 5, whole(b.lean * 100, 127));
      v.setUint8(o + BODY + 6, whole(b.run * 127, 127) + (b.knees ? 128 : 0));
    }
    if (deep) {
      v.setInt16(o + BODY + 7, b && Number.isFinite(b.z) ? whole(b.z * 1000, 32767) : UNKNOWN);
      v.setUint8(o + BODY + 9, b && b.stir ? 1 : 0);
    }
    o += size;
  }
  for (const s of starts) {
    v.setUint8(o, s.player);
    v.setUint16(o + 1, s.id);
    v.setFloat64(o + 3, s.at);
    o += START;
  }
  return v.buffer;
}

// Thirty of these a second arrive in the middle of a rally, so the same objects are used every time: copy what must be kept.
const pool = [0, 1].map(() => ({ points: KEY.map(() => ({ x: 0, y: 0, ok: false })), body: { x: 0, up: 0, crouch: 0, lean: 0, knees: false, run: 0, z: null, stir: false } }));
const pose = { type: POSE, time: 0, seq: 0, players: [null, null], bodies: [null, null], starts: [] };
const NO_STARTS = [];
function unpackPose(v, time) {
  const count = v.getUint8(12), repeats = v.getUint8(13);
  const size = count ? (v.byteLength - 14 - repeats * START) / count : PLAYER;
  if (count > 2 || (size !== PLAYER && size !== OLD) || v.byteLength !== 14 + count * size + repeats * START) return null;
  pose.time = time;
  pose.seq = v.getUint16(2);
  pose.players[0] = pose.players[1] = pose.bodies[0] = pose.bodies[1] = null;
  let o = 14;
  for (let n = 0; n < count; n++, o += size) {
    const i = v.getUint8(o), bits = v.getUint16(o + 1);
    if (i > 1) return null;
    const { points, body } = pool[i];
    for (let k = 0; k < POINTS; k++) {
      points[k].x = v.getInt16(o + 3 + k * 4) / 10000;
      points[k].y = v.getInt16(o + 5 + k * 4) / 10000;
      points[k].ok = ((bits >> k) & 1) === 1;
    }
    body.x = v.getInt16(o + BODY) / 1000;
    body.up = v.getInt16(o + BODY + 2) / 1000;
    body.crouch = v.getUint8(o + BODY + 4) / 255;
    body.lean = v.getInt8(o + BODY + 5) / 100;
    body.knees = v.getUint8(o + BODY + 6) > 127;
    body.run = (v.getUint8(o + BODY + 6) & 127) / 127;
    const z = size === PLAYER ? v.getInt16(o + BODY + 7) : UNKNOWN;
    body.z = z === UNKNOWN ? null : z / 1000;
    body.stir = size === PLAYER && (v.getUint8(o + BODY + 9) & 1) === 1;
    pose.players[i] = points;
    pose.bodies[i] = body;
  }
  pose.starts = repeats ? [] : NO_STARTS;
  for (let n = 0; n < repeats; n++, o += START) pose.starts.push({ player: v.getUint8(o), id: v.getUint16(o + 1), at: v.getFloat64(o + 3) });
  return pose;
}

// Returns null for anything that isn't a well-formed message.
export function unpack(buffer) {
  if (buffer.byteLength < 12) return null;
  const v = new DataView(buffer);
  const type = v.getUint8(0);
  const time = v.getFloat64(4);
  if (type === PING || type === PONG) return buffer.byteLength < 20 ? null : { type, time, clock: v.getFloat64(12) };
  if (type === POSE) return buffer.byteLength < 14 ? null : unpackPose(v, time);
  if (type !== DOT || buffer.byteLength < 20) return null;
  const x = v.getFloat32(12), y = v.getFloat32(16);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const clamp = (n) => Math.min(1, Math.max(0, n));
  return { type, time, seq: v.getUint16(2), down: v.getUint8(1) === 1, x: clamp(x), y: clamp(y) };
}

// True when seq is newer than last. The 16-bit counter wraps round.
export const isNewer = (seq, last) => last < 0 || (((seq - last) & 0xffff) !== 0 && ((seq - last) & 0xffff) < 0x8000);

export function asBuffer(data) {
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  return null;
}
