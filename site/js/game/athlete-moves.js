// The athletes' movements as data: named tracks of key poses. Written for a right-hander; left-handers are mirrored.
//
// Directions: x = to the racket side, y = up, -z = forward, towards the net. Turning is in radians, + = to the left.
//   hand, off            where the racket hand and the free hand are, seen from their own shoulder. 1 = a stretched arm
//   elbow, offElbow      which way the elbows point
//   axis, face           which way the racket points (grip to head), and which way its strings (or the bat's face) look
//   turn, hip, chest     turning of the feet, then the hips, then the chest, each on top of the one before
//   fwd, side, crouch    leaning forward, leaning to the racket side, and bending the knees (0..1)
//   sway, lift, hop      moving the hips [x, z], raising them, and jumping, in metres
//   width, stepR, stepL  how far apart the feet are (1 = hip width), and each foot forward in metres. R = racket side
//   heel, kneeR, kneeL   standing on the toes (0..1), and lifting a knee, in metres
//   nod, headTurn, tilt  the head; look = how much it follows the look-at point (0..1)
//   both                 1 = the free hand holds the handle too
//   mood                 the face: 0 calm, 1 shout, 2 sad
// A strike's keys count from the moment of contact (0). The key at 0 is bent to meet the real point.
// A track may leave parts out: those stay as they are, so a hand signal can play while the legs do their own thing.

const PARTS = {
  lift: 1, sway: 2, turn: 1, hip: 1, chest: 1, fwd: 1, side: 1, crouch: 1, nod: 1, headTurn: 1, tilt: 1, look: 1,
  hand: 3, elbow: 3, axis: 3, face: 3, off: 3, offElbow: 3,
  width: 1, stepR: 1, stepL: 1, heel: 1, hop: 1, both: 1, mood: 1, kneeR: 1, kneeL: 1,
};
export const CH = {}; // where each part starts in a pose
let size = 0;
for (const name of Object.keys(PARTS)) { CH[name] = size; size += PARTS[name]; }
export const SIZE = size;

const READY = {
  lift: 0, sway: [0, 0], turn: 0, hip: 0, chest: -0.08, fwd: 0.17, side: 0, crouch: 0.42, nod: 0, headTurn: 0, tilt: 0, look: 1,
  hand: [0.4, -0.2, -0.52], elbow: [0.65, -0.75, 0.2], axis: [-0.08, 0.93, -0.36], face: [0.3, 0.3, -0.9],
  off: [-0.2, -0.28, -0.62], offElbow: [-0.75, -0.7, 0.15],
  width: 2.1, stepR: -0.05, stepL: 0.05, heel: 0.55, hop: 0, both: 0, mood: 0, kneeR: 0, kneeL: 0,
};

export const MOVES = {};

const TRACKS = {
  // ---------------------------------------------------------------- strikes
  smash: { pre: 0.46, post: 0.72, jump: 0.2, keys: [
    [-0.46, { hand: [0.4, 0.1, -0.05], elbow: [0.9, -0.3, 0.3], axis: [0.05, 0.95, -0.1], face: [0.3, 0, -0.95], off: [-0.15, 0.3, -0.7], offElbow: [-0.8, -0.5, -0.1], hip: -0.45, chest: -0.35, turn: -0.25, fwd: -0.02, side: 0.06, crouch: 0.55, stepR: -0.2, stepL: 0.12, width: 1.8, heel: 0.6, nod: 0, look: 1, lift: 0, sway: [0.02, 0.05], mood: 0 }],
    [-0.24, { hand: [0.46, 0.36, 0.28], elbow: [0.9, 0.1, 0.35], axis: [-0.12, 0.88, 0.42], face: [0.75, 0.2, -0.5], off: [-0.12, 0.78, -0.5], offElbow: [-0.9, -0.2, -0.3], hip: -0.65, chest: -0.65, fwd: -0.24, side: 0.15, crouch: 0.5, heel: 0.8, mood: 1 }],
    [-0.12, { hand: [0.34, 0.5, 0.26], elbow: [0.8, 0.55, 0.05], axis: [0.05, -0.45, 0.88], face: [0.98, 0.1, 0.1], off: [-0.3, 0.55, -0.6], hip: -0.35, chest: -0.5, fwd: -0.2, side: 0.04, crouch: 0.15 }],
    [-0.05, { hand: [0.24, 0.8, 0.08], elbow: [0.75, 0.2, -0.6], axis: [0.12, 0.02, 0.99], face: [0.85, 0.5, -0.1], off: [-0.45, 0.2, -0.55], hip: 0, chest: -0.1, fwd: 0.02, side: -0.06, crouch: 0.1 }],
    [0, { hand: [0.12, 0.92, -0.3], elbow: [0.7, 0, -0.5], axis: [0.02, 0.94, -0.33], face: [0, -0.33, -0.94], off: [-0.5, -0.15, -0.3], offElbow: [-0.7, -0.4, 0.6], hip: 0.2, chest: 0.2, turn: 0, fwd: 0.18, side: -0.1, crouch: 0.05, heel: 1, stepR: -0.05, stepL: 0.02 }],
    [0.045, { hand: [0.02, 0.7, -0.64], axis: [-0.05, 0.1, -0.99], face: [0, -0.99, -0.1], hip: 0.3, chest: 0.36, fwd: 0.3, nod: 0.05 }],
    [0.11, { hand: [-0.2, 0.12, -0.82], elbow: [0.6, 0.1, -0.7], axis: [-0.22, -0.82, -0.52], face: [0.1, -0.52, 0.85], hip: 0.42, chest: 0.55, fwd: 0.5, crouch: 0.2, off: [-0.5, -0.3, 0.15] }],
    [0.22, { hand: [-0.58, -0.42, -0.5], elbow: [0.4, 0.3, -0.85], axis: [-0.6, -0.72, 0.3], face: [0.45, 0, 0.9], hip: 0.45, chest: 0.65, fwd: 0.52, crouch: 0.6, stepR: 0.3, off: [-0.5, -0.45, 0.4], mood: 1 }],
    [0.42, { hand: [-0.6, -0.48, -0.42], axis: [-0.72, -0.5, 0.45], face: [0.5, 0, 0.85], hip: 0.25, chest: 0.5, fwd: 0.34, crouch: 0.52, stepR: 0.25, off: [-0.45, -0.5, 0.2], mood: 0 }],
    [0.72, { hand: [0.1, -0.3, -0.62], elbow: [0.6, -0.7, 0], axis: [-0.3, 0.75, -0.55], face: [0.5, 0.2, -0.8], off: [-0.2, -0.3, -0.58], hip: 0.05, chest: 0.05, fwd: 0.18, crouch: 0.42, stepR: 0, stepL: 0.05, heel: 0.5, side: 0 }],
  ] },
  clear: { pre: 0.44, post: 0.7, jump: 0.05, keys: [
    [-0.44, { hand: [0.42, 0.08, -0.08], elbow: [0.9, -0.4, 0.3], axis: [0.05, 0.95, -0.1], face: [0.3, 0, -0.95], off: [-0.15, 0.25, -0.7], offElbow: [-0.8, -0.5, -0.1], hip: -0.4, chest: -0.35, turn: -0.2, fwd: -0.02, side: 0.06, crouch: 0.5, stepR: -0.18, stepL: 0.1, width: 1.8, heel: 0.5, lift: 0, sway: [0, 0.04], mood: 0 }],
    [-0.22, { hand: [0.46, 0.34, 0.24], elbow: [0.92, 0.05, 0.3], axis: [-0.1, 0.8, 0.55], face: [0.8, 0.2, -0.45], off: [-0.15, 0.68, -0.55], hip: -0.5, chest: -0.5, fwd: -0.14, side: 0.12, crouch: 0.36 }],
    [-0.11, { hand: [0.34, 0.5, 0.2], elbow: [0.8, 0.5, 0], axis: [0.08, -0.4, 0.9], face: [0.98, 0.1, 0.1], off: [-0.32, 0.45, -0.6], hip: -0.25, chest: -0.35, crouch: 0.2 }],
    [-0.045, { hand: [0.24, 0.82, 0.02], elbow: [0.75, 0.2, -0.6], axis: [0.1, 0.1, 0.98], face: [0.85, 0.5, -0.1], hip: 0, chest: -0.05, fwd: -0.02 }],
    [0, { hand: [0.14, 0.95, -0.16], elbow: [0.7, 0, -0.5], axis: [0.02, 0.99, -0.12], face: [0, 0.05, -0.99], off: [-0.48, 0, -0.4], hip: 0.15, chest: 0.18, turn: 0, fwd: 0.06, side: -0.08, crouch: 0.04, heel: 1, stepR: -0.03 }],
    [0.05, { hand: [0.04, 0.85, -0.5], axis: [-0.06, 0.55, -0.83], face: [0, -0.83, -0.55], hip: 0.25, chest: 0.32, fwd: 0.14 }],
    [0.13, { hand: [-0.16, 0.45, -0.82], elbow: [0.6, 0, -0.7], axis: [-0.25, -0.4, -0.88], face: [0.1, -0.88, 0.4], hip: 0.32, chest: 0.45, fwd: 0.24, crouch: 0.15, off: [-0.5, -0.3, 0.1] }],
    [0.27, { hand: [-0.52, -0.15, -0.6], elbow: [0.45, 0.1, -0.85], axis: [-0.66, -0.66, -0.1], face: [0.5, -0.4, 0.75], hip: 0.3, chest: 0.5, fwd: 0.26, crouch: 0.35, stepR: 0.14, off: [-0.5, -0.4, 0.25] }],
    [0.42, { hand: [-0.45, -0.28, -0.52], axis: [-0.7, -0.35, -0.2], face: [0.5, 0.1, 0.8], hip: 0.2, chest: 0.38, fwd: 0.24, crouch: 0.42 }],
    [0.7, { hand: [0.2, -0.25, -0.58], elbow: [0.6, -0.7, 0], axis: [-0.2, 0.85, -0.45], face: [0.4, 0.2, -0.85], off: [-0.2, -0.3, -0.6], hip: 0, chest: 0, fwd: 0.17, crouch: 0.42, stepR: 0, stepL: 0.05, side: 0 }],
  ] },
  lift: { pre: 0.42, post: 0.66, keys: [ // a clear from below, racket side
    [-0.42, { hand: [0.5, -0.12, 0.05], elbow: [0.6, -0.6, 0.5], axis: [0.2, 0.85, 0.3], face: [0.6, 0.2, -0.7], off: [-0.4, -0.05, -0.6], offElbow: [-0.7, -0.6, 0.2], hip: -0.3, chest: -0.35, fwd: 0.2, side: 0.08, crouch: 0.5, width: 1.9, heel: 0.4, mood: 0, sway: [0, 0] }],
    [-0.18, { hand: [0.55, -0.42, 0.42], elbow: [0.5, -0.3, 0.8], axis: [0.25, 0.15, 0.95], face: [0.95, 0.1, -0.2], hip: -0.4, chest: -0.45, fwd: 0.24, crouch: 0.6, off: [-0.45, 0.1, -0.55], stepR: 0.35, stepL: -0.1, sway: [0.03, -0.08] }],
    [-0.065, { hand: [0.42, -0.85, 0.08], elbow: [0.5, -0.3, 0.8], axis: [0.25, -0.8, 0.5], face: [0.6, -0.45, -0.65], hip: -0.1, chest: -0.2, fwd: 0.3, crouch: 0.6 }],
    [0, { hand: [0.28, -0.72, -0.52], elbow: [0.6, -0.4, 0.5], axis: [0.22, -0.56, -0.8], face: [-0.05, 0.8, -0.58], hip: 0.08, chest: 0, fwd: 0.32, crouch: 0.85, stepR: 0.55, stepL: -0.18, sway: [0.03, -0.18], off: [-0.55, 0.1, -0.2], mood: 1 }],
    [0.06, { hand: [0.14, -0.25, -0.88], axis: [0.1, 0.3, -0.95], face: [0, 0.95, 0.3], hip: 0.2, chest: 0.15, fwd: 0.22, crouch: 0.45 }],
    [0.15, { hand: [-0.12, 0.42, -0.8], elbow: [0.7, -0.4, -0.3], axis: [-0.25, 0.95, -0.12], face: [0.1, 0.12, 0.98], hip: 0.3, chest: 0.35, fwd: 0.08, crouch: 0.28, off: [-0.6, 0, 0.1] }],
    [0.3, { hand: [-0.36, 0.55, -0.5], elbow: [0.6, 0.1, -0.7], axis: [-0.55, 0.62, 0.55], face: [0.5, 0, 0.85], hip: 0.3, chest: 0.42, fwd: 0.04, crouch: 0.3, mood: 0 }],
    [0.42, { hand: [-0.3, 0.4, -0.52], axis: [-0.5, 0.7, 0.4], face: [0.5, 0, 0.8], hip: 0.2, chest: 0.3, crouch: 0.45, stepR: 0.4, sway: [0.02, -0.12] }],
    [0.66, { hand: [0.3, -0.18, -0.56], elbow: [0.6, -0.7, 0.1], axis: [-0.15, 0.92, -0.3], face: [0.4, 0.2, -0.85], off: [-0.2, -0.3, -0.6], hip: 0, chest: 0, fwd: 0.17, crouch: 0.42, stepR: -0.05, stepL: 0.05, sway: [0, 0] }],
  ] },
  liftBack: { pre: 0.4, post: 0.66, keys: [ // a clear from below, across the body
    [-0.4, { hand: [-0.42, -0.1, -0.42], elbow: [0.4, -0.2, -0.85], axis: [-0.45, 0.8, 0.1], face: [0.7, 0.3, -0.5], off: [-0.3, -0.35, -0.45], offElbow: [-0.8, -0.5, 0.3], hip: 0.25, chest: 0.4, fwd: 0.2, side: -0.08, crouch: 0.5, width: 1.9, heel: 0.4, mood: 0, sway: [0, 0] }],
    [-0.17, { hand: [-0.55, -0.4, -0.16], elbow: [0.35, 0.1, -0.9], axis: [-0.62, 0.05, 0.78], face: [0.7, 0.3, 0.5], hip: 0.38, chest: 0.6, fwd: 0.26, crouch: 0.6, stepR: 0.4, stepL: -0.1, sway: [-0.04, -0.08] }],
    [-0.065, { hand: [-0.45, -0.68, -0.35], elbow: [0.4, 0, -0.9], axis: [-0.6, -0.75, 0.25], face: [0.5, -0.1, 0.85], hip: 0.3, chest: 0.4, fwd: 0.32, crouch: 0.6 }],
    [0, { hand: [-0.12, -0.62, -0.72], elbow: [0.6, -0.1, -0.7], axis: [-0.42, -0.5, -0.76], face: [0.1, 0.8, -0.58], hip: 0.2, chest: 0.15, fwd: 0.32, crouch: 0.85, off: [-0.55, -0.2, 0.2], mood: 1, stepR: 0.6, stepL: -0.18, sway: [-0.05, -0.18] }],
    [0.06, { hand: [0.08, -0.15, -0.92], axis: [-0.18, 0.32, -0.93], face: [0, 0.93, 0.32], hip: 0.12, chest: 0, fwd: 0.22, crouch: 0.45 }],
    [0.15, { hand: [0.36, 0.42, -0.74], elbow: [0.85, -0.3, -0.2], axis: [0.22, 0.95, -0.2], face: [-0.2, 0.2, 0.95], hip: 0, chest: -0.2, fwd: 0.08, crouch: 0.3, off: [-0.6, -0.15, 0.45] }],
    [0.32, { hand: [0.55, 0.5, -0.45], elbow: [0.9, -0.3, 0.1], axis: [0.45, 0.85, 0.2], face: [-0.4, 0, 0.9], hip: -0.08, chest: -0.3, fwd: 0.05, crouch: 0.42, mood: 0, stepR: 0.4, sway: [-0.02, -0.12] }],
    [0.66, { hand: [0.42, -0.15, -0.52], elbow: [0.6, -0.7, 0.1], axis: [0, 0.94, -0.3], face: [0.3, 0.2, -0.9], off: [-0.2, -0.3, -0.6], hip: 0, chest: -0.05, fwd: 0.17, crouch: 0.42, stepR: -0.05, stepL: 0.05, sway: [0, 0] }],
  ] },
  drive: { pre: 0.36, post: 0.6, keys: [
    [-0.36, { hand: [0.56, 0.05, 0.02], elbow: [0.7, -0.6, 0.4], axis: [0.15, 0.9, 0.2], face: [0.5, 0.1, -0.8], off: [-0.35, -0.1, -0.68], offElbow: [-0.8, -0.5, 0.1], hip: -0.35, chest: -0.35, turn: -0.12, fwd: 0.12, side: 0.06, crouch: 0.45, width: 2.1, heel: 0.4, mood: 0, sway: [0.03, 0.02] }],
    [-0.15, { hand: [0.62, -0.02, 0.44], elbow: [0.7, -0.6, 0.35], axis: [0.22, 0.42, 0.88], face: [0.95, 0, -0.25], off: [-0.42, 0.05, -0.62], hip: -0.5, chest: -0.6, crouch: 0.48 }],
    [-0.055, { hand: [0.68, -0.08, 0.12], elbow: [0.4, -0.85, 0.3], axis: [0.72, 0.05, 0.69], face: [0.65, 0, -0.75], hip: -0.15, chest: -0.3, sway: [0.04, -0.02] }],
    [0, { hand: [0.6, -0.04, -0.42], elbow: [0.4, -0.85, 0.2], axis: [0.86, 0.26, -0.44], face: [-0.42, 0, -0.9], hip: 0.12, chest: 0.08, turn: 0, fwd: 0.2, crouch: 0.55, off: [-0.5, -0.1, -0.35], mood: 1, stepR: 0.3, stepL: -0.05, width: 2.5, sway: [0.09, -0.07] }],
    [0.05, { hand: [0.32, 0.04, -0.8], axis: [0.35, 0.3, -0.89], face: [-0.92, 0, -0.36], hip: 0.28, chest: 0.3 }],
    [0.13, { hand: [-0.2, 0.16, -0.84], elbow: [0.65, -0.4, -0.6], axis: [-0.72, 0.42, -0.55], face: [-0.6, 0, 0.8], hip: 0.4, chest: 0.55, fwd: 0.2, off: [-0.55, -0.25, 0.1] }],
    [0.27, { hand: [-0.58, 0.28, -0.46], elbow: [0.5, 0.1, -0.85], axis: [-0.62, 0.62, 0.48], face: [0.55, 0, 0.8], hip: 0.36, chest: 0.65, fwd: 0.2, crouch: 0.5, stepR: 0.3, sway: [0.04, -0.08], mood: 0, off: [-0.5, -0.4, 0.2] }],
    [0.38, { hand: [-0.52, 0.18, -0.48], axis: [-0.6, 0.7, 0.35], face: [0.55, 0.2, 0.7], hip: 0.26, chest: 0.5 }],
    [0.6, { hand: [0.2, -0.18, -0.58], elbow: [0.6, -0.7, 0.1], axis: [-0.2, 0.9, -0.38], face: [0.4, 0.2, -0.85], off: [-0.2, -0.3, -0.6], hip: 0, chest: 0, fwd: 0.17, crouch: 0.42, stepR: -0.05, stepL: 0.05, width: 2.1, sway: [0, 0], side: 0 }],
  ] },
  driveBack: { pre: 0.36, post: 0.6, keys: [
    [-0.36, { hand: [-0.36, 0, -0.5], elbow: [0.5, 0, -0.85], axis: [-0.35, 0.92, 0], face: [0.7, 0.2, -0.6], off: [-0.25, -0.4, -0.45], offElbow: [-0.8, -0.5, 0.3], hip: 0.28, chest: 0.45, turn: 0.1, fwd: 0.14, side: -0.06, crouch: 0.45, width: 2.1, heel: 0.4, mood: 0, sway: [-0.03, 0.02] }],
    [-0.15, { hand: [-0.6, 0, -0.24], elbow: [0.4, 0.2, -0.9], axis: [-0.55, 0.42, 0.72], face: [0.75, 0, 0.6], hip: 0.42, chest: 0.72, crouch: 0.48 }],
    [-0.055, { hand: [-0.52, -0.02, -0.52], elbow: [0.5, 0.1, -0.85], axis: [-0.92, 0.1, 0.36], face: [0.35, 0, 0.92], hip: 0.32, chest: 0.52 }],
    [0, { hand: [-0.2, 0.02, -0.84], elbow: [0.7, -0.1, -0.7], axis: [-0.84, 0.3, -0.45], face: [0.45, 0, -0.88], hip: 0.2, chest: 0.24, turn: 0.15, fwd: 0.2, crouch: 0.55, off: [-0.5, -0.3, -0.05], mood: 1, stepR: 0.42, stepL: -0.08, sway: [-0.08, -0.08] }],
    [0.05, { hand: [0.1, 0.06, -0.93], axis: [-0.25, 0.34, -0.9], face: [0.95, 0, -0.26], hip: 0.12, chest: 0.05, off: [-0.58, -0.25, 0.25] }],
    [0.13, { hand: [0.52, 0.14, -0.72], elbow: [0.85, -0.45, -0.1], axis: [0.7, 0.45, -0.55], face: [0.6, 0, 0.78], hip: 0, chest: -0.25, off: [-0.6, -0.15, 0.5] }],
    [0.28, { hand: [0.76, 0.22, -0.32], elbow: [0.8, -0.6, 0.2], axis: [0.72, 0.66, 0.2], face: [0.2, 0, 0.97], hip: -0.08, chest: -0.42, crouch: 0.46, stepR: 0.35, sway: [-0.03, -0.07], mood: 0, off: [-0.58, -0.2, 0.5] }],
    [0.4, { hand: [0.68, 0.12, -0.38], axis: [0.5, 0.82, 0.05], face: [0.2, 0, 0.9], hip: -0.05, chest: -0.3, off: [-0.5, -0.3, 0.2] }],
    [0.6, { hand: [0.42, -0.15, -0.52], elbow: [0.6, -0.7, 0.1], axis: [0, 0.94, -0.32], face: [0.3, 0.2, -0.9], off: [-0.2, -0.3, -0.6], hip: 0, chest: -0.05, turn: 0, fwd: 0.17, crouch: 0.42, stepR: -0.05, stepL: 0.05, sway: [0, 0], side: 0 }],
  ] },
  drop: { pre: 0.42, post: 0.6, keys: [ // soft, from above: the same start as a smash, then it only strokes the shuttle
    [-0.42, { hand: [0.42, 0.08, -0.08], elbow: [0.9, -0.4, 0.3], axis: [0.05, 0.95, -0.1], face: [0.3, 0, -0.95], off: [-0.15, 0.25, -0.7], offElbow: [-0.8, -0.5, -0.1], hip: -0.35, chest: -0.3, turn: -0.18, fwd: 0, side: 0.05, crouch: 0.45, stepR: -0.15, stepL: 0.08, width: 1.8, heel: 0.5, mood: 0, sway: [0, 0.03] }],
    [-0.2, { hand: [0.44, 0.36, 0.14], elbow: [0.9, 0.05, 0.2], axis: [-0.05, 0.75, 0.62], face: [0.5, 0.4, -0.7], off: [-0.15, 0.6, -0.58], hip: -0.4, chest: -0.4, fwd: -0.08, side: 0.08, crouch: 0.32 }],
    [-0.08, { hand: [0.3, 0.72, 0.02], elbow: [0.8, 0.2, -0.4], axis: [0.06, 0.55, 0.82], face: [0.3, 0.8, -0.5], hip: -0.08, chest: -0.12, fwd: 0, crouch: 0.15 }],
    [0, { hand: [0.14, 0.9, -0.34], elbow: [0.75, 0, -0.5], axis: [0.02, 0.92, -0.38], face: [0, -0.3, -0.95], off: [-0.42, 0.05, -0.5], hip: 0.1, chest: 0.12, turn: 0, fwd: 0.12, side: -0.05, crouch: 0.08, heel: 0.9 }],
    [0.1, { hand: [0.08, 0.66, -0.68], axis: [0, 0.62, -0.78], face: [0, -0.78, -0.62], hip: 0.15, chest: 0.2, fwd: 0.18 }],
    [0.24, { hand: [0.04, 0.3, -0.82], elbow: [0.7, -0.4, -0.4], axis: [-0.05, 0.25, -0.97], face: [0.05, -0.97, -0.25], off: [-0.4, -0.2, -0.45], hip: 0.15, chest: 0.2, fwd: 0.2, crouch: 0.3 }],
    [0.6, { hand: [0.32, -0.18, -0.58], elbow: [0.6, -0.7, 0.1], axis: [-0.1, 0.9, -0.4], face: [0.3, 0.3, -0.9], off: [-0.2, -0.3, -0.6], hip: 0, chest: -0.05, fwd: 0.17, crouch: 0.42, stepR: 0, side: 0 }],
  ] },
  net: { pre: 0.34, post: 0.55, keys: [ // soft, from below: a touch at arm's length
    [-0.34, { hand: [0.42, -0.12, -0.5], elbow: [0.6, -0.75, 0.2], axis: [0.1, 0.8, -0.55], face: [0.1, 0.55, -0.8], off: [-0.4, -0.1, -0.4], offElbow: [-0.8, -0.4, 0.4], hip: -0.1, chest: -0.12, fwd: 0.2, crouch: 0.5, width: 1.9, heel: 0.3, mood: 0 }],
    [-0.12, { hand: [0.34, -0.2, -0.72], axis: [0.12, 0.1, -0.98], face: [0, 0.98, 0.05], off: [-0.5, 0, 0], hip: -0.18, chest: -0.2, fwd: 0.24 }],
    [0, { hand: [0.26, -0.12, -0.92], axis: [0.1, 0.02, -0.99], face: [0.1, 0.97, -0.2], off: [-0.55, 0.02, 0.4], hip: -0.2, chest: -0.2, fwd: 0.26, crouch: 0.8, stepR: 0.6, stepL: -0.2, sway: [0.02, -0.2] }],
    [0.12, { hand: [0.24, 0, -0.93], axis: [0.06, 0.2, -0.97], face: [0.1, 0.96, 0.2] }],
    [0.28, { hand: [0.28, -0.06, -0.85], axis: [0, 0.45, -0.88], face: [0.2, 0.8, 0.4], off: [-0.5, -0.1, 0.2], hip: -0.1, chest: -0.12, fwd: 0.2, crouch: 0.6, stepR: 0.5, sway: [0, -0.16] }],
    [0.55, { hand: [0.4, -0.2, -0.54], axis: [-0.08, 0.92, -0.38], face: [0.3, 0.3, -0.9], off: [-0.2, -0.28, -0.62], hip: 0, chest: -0.08, fwd: 0.17, crouch: 0.42, stepR: -0.05, stepL: 0.05, sway: [0, 0] }],
  ] },
  serve: { pre: 0.62, post: 0.7, keys: [
    [-0.62, { hand: [0.42, -0.35, 0.1], elbow: [0.5, -0.4, 0.75], axis: [0.2, 0.5, 0.8], face: [0.8, 0.2, -0.5], off: [0.12, -0.12, -0.78], offElbow: [-0.8, -0.6, 0.1], hip: -0.3, chest: -0.3, turn: -0.3, fwd: 0.06, side: 0.03, crouch: 0.2, stepR: -0.18, stepL: 0.18, width: 1.3, heel: 0.1, mood: 0, sway: [0, 0.06] }],
    [-0.3, { hand: [0.46, -0.48, 0.5], elbow: [0.4, -0.2, 0.9], axis: [0.2, 0.1, 0.97], face: [0.95, 0, -0.2], off: [0.12, -0.1, -0.8], hip: -0.42, chest: -0.42, crouch: 0.26, sway: [0, 0.09] }],
    [-0.1, { hand: [0.42, -0.88, 0.14], elbow: [0.5, -0.2, 0.85], axis: [0.15, -0.72, 0.68], face: [0.6, -0.5, -0.6], off: [0.02, -0.2, -0.78], hip: -0.15, chest: -0.2, sway: [0, 0] }],
    [0, { hand: [0.3, -0.78, -0.45], elbow: [0.6, -0.3, 0.6], axis: [0.12, -0.7, -0.7], face: [0, 0.7, -0.71], off: [-0.25, -0.2, -0.62], hip: 0.08, chest: 0, fwd: 0.12, crouch: 0.22, sway: [0, -0.05] }],
    [0.08, { hand: [0.14, -0.25, -0.88], axis: [0, 0.28, -0.96], face: [0, 0.96, 0.28], hip: 0.2, chest: 0.15 }],
    [0.2, { hand: [-0.14, 0.38, -0.8], elbow: [0.7, -0.3, -0.4], axis: [-0.3, 0.94, -0.1], face: [0.2, 0.1, 0.97], off: [-0.5, -0.25, -0.2], hip: 0.28, chest: 0.3, fwd: 0.06, crouch: 0.15, heel: 0.6, sway: [0, -0.07] }],
    [0.4, { hand: [-0.24, 0.42, -0.62], axis: [-0.45, 0.85, 0.2], face: [0.4, 0, 0.9], hip: 0.2, chest: 0.25 }],
    [0.7, { hand: [0.32, -0.18, -0.56], elbow: [0.6, -0.7, 0.1], axis: [-0.12, 0.92, -0.36], face: [0.4, 0.2, -0.85], off: [-0.2, -0.3, -0.6], hip: 0, chest: -0.05, turn: 0, fwd: 0.17, crouch: 0.42, stepR: 0, stepL: 0.05, width: 2.1, sway: [0, 0], side: 0 }],
  ] },

  // ---------------------------------------------------------------- cricket bat, both hands on the handle
  batDrive: { pre: 0.6, post: 0.8, keys: [
    [-0.6, { hand: [0.42, -0.6, -0.1], elbow: [0.7, -0.4, 0.6], axis: [0.1, 0.2, 0.97], face: [0.4, 0.6, -0.4], offElbow: [-0.4, 0.2, -0.9], turn: -1.05, hip: -0.15, chest: -0.15, fwd: 0.1, side: 0, crouch: 0.3, width: 2, stepR: 0, stepL: 0, both: 1, mood: 0 }],
    [-0.3, { hand: [0.38, -0.36, 0.05], axis: [0.05, 0.6, 0.8], face: [0.3, 0.75, -0.55], hip: -0.15, chest: -0.3, crouch: 0.34, stepL: 0.2, mood: 1 }],
    [-0.1, { hand: [0.2, -0.72, -0.08], elbow: [0.6, -0.5, 0.6], axis: [0.06, -0.55, 0.83], face: [0, -0.8, -0.55], offElbow: [-0.5, 0.4, -0.75], hip: 0.05, chest: -0.05, fwd: 0.24, crouch: 0.42, stepL: 0.4 }],
    [0, { hand: [0.02, -0.72, -0.42], axis: [0.03, -0.99, -0.06], face: [0, 0.06, -0.99], hip: 0.15, chest: 0.1, fwd: 0.3, crouch: 0.45, stepL: 0.4 }],
    [0.1, { hand: [-0.06, -0.3, -0.88], elbow: [0.6, -0.6, 0.2], axis: [0.02, -0.35, -0.94], face: [0, 0.94, -0.35], hip: 0.3, chest: 0.25, fwd: 0.24 }],
    [0.26, { hand: [-0.18, 0.42, -0.72], elbow: [0.7, -0.3, -0.4], axis: [-0.1, 0.9, 0.35], face: [0, 0.35, 0.9], offElbow: [-0.8, 0.1, -0.5], hip: 0.45, chest: 0.4, fwd: 0.12, crouch: 0.3, heel: 0.4 }],
    [0.5, { hand: [-0.2, 0.4, -0.62], axis: [-0.15, 0.7, 0.7], face: [0, 0.7, 0.6], hip: 0.45, chest: 0.4, crouch: 0.28, mood: 0 }],
    [0.8, { hand: [0.3, -0.6, -0.2], axis: [0.1, -0.7, 0.6], face: [0.1, 0.2, -0.9], hip: 0, chest: 0, fwd: 0.16, stepL: 0 }],
  ] },
  batPull: { pre: 0.55, post: 0.8, keys: [
    [-0.55, { hand: [0.42, -0.45, -0.1], elbow: [0.7, -0.4, 0.6], axis: [0.1, 0.4, 0.9], face: [0.4, 0.6, -0.4], offElbow: [-0.4, 0.2, -0.9], turn: -1.05, hip: -0.15, chest: -0.2, fwd: 0.06, side: 0, crouch: 0.3, width: 2, stepR: 0, stepL: 0, both: 1, mood: 0 }],
    [-0.26, { hand: [0.42, -0.08, 0.1], axis: [0.15, 0.75, 0.62], face: [0.5, 0.5, -0.6], hip: -0.2, chest: -0.4, crouch: 0.28, stepR: -0.15, mood: 1 }],
    [-0.08, { hand: [0.42, -0.2, -0.3], elbow: [0.6, -0.7, 0.3], axis: [0.75, 0.2, 0.6], face: [0.5, 0, -0.8], hip: 0.2, chest: 0 }],
    [0, { hand: [0.2, -0.2, -0.76], axis: [0.9, -0.08, -0.4], face: [-0.4, 0.05, -0.9], hip: 0.5, chest: 0.3, fwd: 0.1, crouch: 0.3 }],
    [0.09, { hand: [-0.25, -0.05, -0.82], elbow: [0.7, -0.4, -0.4], axis: [-0.1, 0.1, -0.99], face: [-0.99, 0.1, 0.1], hip: 0.8, chest: 0.5 }],
    [0.24, { hand: [-0.5, 0.2, -0.45], elbow: [0.5, 0, -0.85], axis: [-0.7, 0.55, 0.45], face: [0.2, 0.5, 0.8], offElbow: [-0.7, -0.5, 0.4], hip: 1, chest: 0.65, crouch: 0.32 }],
    [0.5, { hand: [-0.46, 0.2, -0.42], axis: [-0.5, 0.5, 0.7], face: [0.3, 0.6, 0.6], hip: 0.9, chest: 0.55, mood: 0 }],
    [0.8, { hand: [0.3, -0.6, -0.2], axis: [0.1, -0.7, 0.6], face: [0.1, 0.2, -0.9], hip: 0, chest: 0, fwd: 0.16, stepR: 0 }],
  ] },
  batBlock: { pre: 0.45, post: 0.7, keys: [
    [-0.45, { hand: [0.42, -0.7, -0.15], elbow: [0.7, -0.4, 0.6], axis: [0.1, -0.2, 0.95], face: [0.2, 0.9, 0.2], offElbow: [-0.4, 0.3, -0.85], turn: -1.05, hip: -0.1, chest: -0.1, fwd: 0.14, side: 0, crouch: 0.32, width: 2, stepR: 0, stepL: 0, both: 1, mood: 0 }],
    [-0.12, { hand: [0.14, -0.72, -0.25], axis: [0.05, -0.85, 0.5], face: [0, -0.5, -0.85], fwd: 0.3, crouch: 0.46, stepL: 0.38 }],
    [0, { hand: [0.02, -0.66, -0.5], axis: [0.02, -0.95, 0.3], face: [0, -0.3, -0.95], hip: 0.05, fwd: 0.36, crouch: 0.5, stepL: 0.38 }],
    [0.3, { hand: [0.02, -0.64, -0.54], axis: [0.02, -0.95, 0.3], face: [0, -0.3, -0.95], fwd: 0.34, crouch: 0.48, stepL: 0.38 }],
    [0.7, { hand: [0.34, -0.7, -0.2], axis: [0.1, -0.8, 0.5], face: [0.1, -0.4, -0.9], hip: 0, fwd: 0.16, crouch: 0.32, stepL: 0 }],
  ] },

  // ---------------------------------------------------------------- moods: they run round and round
  ready: { loop: 2.6, keys: [
    [0, READY],
    [0.9, { hand: [0.43, -0.17, -0.52], axis: [-0.02, 0.94, -0.33], off: [-0.22, -0.25, -0.62], chest: -0.12, sway: [0.015, 0] }],
    [1.8, { hand: [0.38, -0.23, -0.54], axis: [-0.13, 0.93, -0.36], off: [-0.17, -0.31, -0.61], chest: -0.04, sway: [-0.015, 0] }],
  ] },
  idle: { loop: 4.4, keys: [ // racket low, weight going from foot to foot
    [0, { ...READY, crouch: 0.06, fwd: 0.03, width: 1.35, heel: 0, stepR: -0.04, stepL: 0.06, chest: 0, hand: [0.3, -0.76, -0.24], elbow: [0.6, -0.2, 0.75], axis: [0.12, -0.3, -0.94], face: [0.95, 0, 0.1], off: [-0.2, -0.93, -0.05], offElbow: [-0.6, 0, 0.8], sway: [0.035, 0], side: 0.03, tilt: 0.05 }],
    [1.5, { sway: [0.04, 0], hand: [0.32, -0.74, -0.27], chest: -0.06, headTurn: -0.12 }],
    [2.2, { sway: [-0.035, 0], side: -0.03, tilt: -0.05, chest: 0.05, axis: [0.05, -0.2, -0.97], headTurn: 0.08 }],
    [3.7, { sway: [-0.04, 0], hand: [0.28, -0.78, -0.22], headTurn: 0.1 }],
  ] },
  idleShoulder: { loop: 3.8, keys: [ // racket on the shoulder, a hand on the hip
    [0, { ...READY, crouch: 0.05, fwd: 0, width: 1.4, heel: 0, stepR: 0.05, stepL: -0.04, chest: 0.1, hand: [0.06, -0.24, -0.4], elbow: [0.75, -0.65, -0.1], axis: [0.2, 0.72, 0.66], face: [0.1, 0.65, -0.75], off: [0.0, -0.62, -0.1], offElbow: [-1, 0.05, 0.25], sway: [-0.04, 0], side: -0.03, tilt: -0.06, headTurn: 0.05 }],
    [1.2, { hand: [0.06, -0.21, -0.4], axis: [0.2, 0.62, 0.75], sway: [-0.045, 0], headTurn: 0.12 }],
    [2.1, { hand: [0.07, -0.25, -0.41], axis: [0.2, 0.78, 0.58], tilt: 0.02, headTurn: -0.1 }],
  ] },
  idleBounce: { loop: 1.24, keys: [ // can't stand still: hopping from foot to foot, shaking out the free arm
    [0, { ...READY, crouch: 0.2, fwd: 0.08, width: 1.4, heel: 1, stepR: 0, stepL: 0, chest: 0.08, hand: [0.36, -0.5, -0.45], elbow: [0.7, -0.5, 0.45], axis: [0.1, 0.35, -0.92], face: [0.8, 0.3, 0.2], off: [-0.3, -0.74, -0.3], offElbow: [-0.8, -0.2, 0.5], sway: [0.03, 0], kneeL: 0.1, kneeR: 0 }],
    [0.31, { crouch: 0.3, kneeL: 0, hand: [0.36, -0.54, -0.45], off: [-0.3, -0.68, -0.4] }],
    [0.62, { crouch: 0.2, chest: -0.08, sway: [-0.03, 0], kneeR: 0.1, kneeL: 0, hand: [0.36, -0.5, -0.45], off: [-0.32, -0.74, -0.25] }],
    [0.93, { crouch: 0.3, kneeR: 0, hand: [0.36, -0.54, -0.45], off: [-0.3, -0.66, -0.4] }],
  ] },
  cheerJump: { loop: 0.96, keys: [ // both arms up, jumping
    [0, { ...READY, crouch: 0.75, fwd: 0.2, width: 1.5, heel: 0.6, hand: [0.45, 0.25, -0.35], elbow: [0.9, -0.3, 0.1], axis: [0.1, 0.95, -0.1], face: [0, 0.1, -0.99], off: [-0.45, 0.25, -0.35], offElbow: [-0.9, -0.3, 0.1], hop: 0, mood: 1, look: 0.4, nod: -0.05 }],
    [0.17, { crouch: 0, fwd: -0.06, hand: [0.4, 0.88, -0.05], axis: [0.2, 0.97, 0.05], off: [-0.42, 0.88, -0.05], hop: 0.06, heel: 1, nod: -0.2 }],
    [0.36, { crouch: 0, fwd: -0.1, hand: [0.45, 0.88, 0], axis: [0.3, 0.95, 0.1], off: [-0.5, 0.84, 0], hop: 0.3, nod: -0.25 }],
    [0.55, { crouch: 0.1, hand: [0.45, 0.8, -0.1], off: [-0.48, 0.78, -0.1], hop: 0.06 }],
    [0.68, { crouch: 0.6, fwd: 0.12, hop: 0, hand: [0.5, 0.5, -0.2], off: [-0.5, 0.5, -0.2], heel: 0.4 }],
  ] },
  cheerPump: { loop: 1.5, keys: [ // "yes!": the free fist pulls down hard, twice, with a knee up
    [0, { ...READY, crouch: 0.3, fwd: 0.05, width: 1.6, heel: 0.3, turn: -0.3, hip: -0.1, chest: -0.1, hand: [0.5, -0.3, -0.3], elbow: [0.8, -0.4, 0.4], axis: [0.4, 0.8, -0.3], face: [0.3, 0.2, -0.9], off: [-0.3, 0.62, -0.5], offElbow: [-0.85, -0.45, -0.1], mood: 1, look: 0.35, nod: 0 }],
    [0.16, { off: [-0.3, 0.72, -0.42], crouch: 0.15, nod: -0.12, chest: -0.2, kneeL: 0.12 }],
    [0.32, { off: [-0.28, -0.3, -0.42], crouch: 0.6, fwd: 0.3, nod: 0.12, chest: 0.12, hop: 0, kneeL: 0, hand: [0.52, -0.42, -0.1] }],
    [0.5, { off: [-0.28, -0.32, -0.42], crouch: 0.55, fwd: 0.28 }],
    [0.72, { off: [-0.3, 0.6, -0.45], crouch: 0.12, fwd: 0, nod: -0.15, chest: -0.2, kneeL: 0.2 }],
    [0.9, { off: [-0.28, -0.32, -0.42], crouch: 0.62, fwd: 0.32, nod: 0.12, chest: 0.12, kneeL: 0, hand: [0.52, -0.42, -0.1] }],
    [1.2, { off: [-0.28, -0.28, -0.44], crouch: 0.5, fwd: 0.22 }],
  ] },
  cheerWave: { loop: 1.3, keys: [ // racket high, waving to the crowd and swaying
    [0, { ...READY, crouch: 0.12, fwd: -0.04, width: 1.6, heel: 0.5, hand: [0.3, 0.88, -0.05], elbow: [0.9, -0.2, 0], axis: [0.55, 0.82, 0], face: [0, 0, -1], off: [-0.75, 0.42, -0.2], offElbow: [-0.5, -0.85, 0], sway: [0.07, 0], side: 0.1, tilt: 0.12, mood: 1, look: 0.3, nod: -0.18, headTurn: -0.3 }],
    [0.32, { crouch: 0.4, off: [-0.7, 0.55, -0.2] }],
    [0.65, { crouch: 0.12, hand: [0.05, 0.92, -0.05], axis: [-0.5, 0.86, 0], off: [-0.6, 0.68, -0.15], sway: [-0.07, 0], side: -0.1, tilt: -0.12, headTurn: 0.3 }],
    [0.97, { crouch: 0.4, off: [-0.7, 0.55, -0.2] }],
  ] },
  sad: { loop: 3.6, keys: [ // head down, shaking it slowly, racket hanging
    [0, { ...READY, crouch: 0.1, fwd: 0.22, width: 1.3, heel: 0, chest: 0, hand: [0.18, -0.93, -0.18], elbow: [0.6, 0, 0.8], axis: [0.1, -0.85, -0.5], face: [0.95, 0, 0.2], off: [-0.12, -0.95, -0.16], offElbow: [-0.6, 0, 0.8], nod: 0.42, look: 0, mood: 2, lift: 0 }],
    [0.7, { headTurn: 0.28, sway: [0.02, 0] }],
    [1.4, { headTurn: -0.28, fwd: 0.26 }],
    [2.1, { headTurn: 0.16, sway: [-0.02, 0] }],
    [2.8, { headTurn: 0, fwd: 0.2 }],
  ] },
  sadHead: { loop: 4, keys: [ // a hand on the head: how did I miss that?
    [0, { ...READY, crouch: 0.08, fwd: 0.08, width: 1.4, heel: 0, chest: 0.08, hand: [0.26, -0.86, -0.2], elbow: [0.6, 0, 0.8], axis: [0.2, -0.6, -0.75], face: [0.95, 0, 0.2], off: [0.24, 0.5, -0.24], offElbow: [-0.95, 0.1, -0.3], nod: 0.22, tilt: -0.1, look: 0, mood: 2 }],
    [1.3, { nod: 0.3, headTurn: 0.15, sway: [0.03, 0] }],
    [2.6, { nod: 0.16, headTurn: -0.15, sway: [-0.03, 0] }],
  ] },
  clap: { loop: 0.44, keys: [
    [0, { ...READY, crouch: 0.12, fwd: 0.04, width: 1.4, heel: 0, chest: 0, hand: [-0.12, -0.22, -0.6], elbow: [0.8, -0.65, 0], axis: [0.5, 0.82, -0.2], face: [0.3, 0, -0.95], off: [0.02, -0.2, -0.62], offElbow: [-0.8, -0.65, 0], look: 0.7 }],
    [0.2, { hand: [-0.24, -0.22, -0.6], off: [0.24, -0.22, -0.6], crouch: 0.17 }],
  ] },
  clapHigh: { loop: 0.5, keys: [
    [0, { ...READY, crouch: 0.08, fwd: -0.02, width: 1.5, heel: 0.2, chest: 0, hand: [0, 0.62, -0.42], elbow: [0.9, -0.3, 0], axis: [0.45, 0.88, 0], face: [0.3, 0, -0.95], off: [-0.1, 0.62, -0.42], offElbow: [-0.9, -0.3, 0], mood: 1, look: 0.5, nod: -0.08, sway: [0.02, 0] }],
    [0.23, { hand: [-0.22, 0.64, -0.42], off: [0.22, 0.64, -0.42], crouch: 0.16, sway: [-0.02, 0] }],
  ] },
  batReady: { loop: 1.7, keys: [ // side-on, tapping the bat behind the back foot
    [0, { ...READY, turn: -1.05, hip: -0.12, chest: -0.08, fwd: 0.16, side: 0, crouch: 0.3, width: 2, stepR: 0, stepL: 0, heel: 0.1, hand: [0.4, -0.72, -0.18], elbow: [0.7, -0.4, 0.5], axis: [0.12, -0.8, 0.58], face: [0.1, -0.5, -0.85], offElbow: [-0.5, 0.2, -0.8], both: 1 }],
    [0.5, { axis: [0.12, -0.7, 0.7], hand: [0.4, -0.7, -0.17], crouch: 0.33 }],
    [0.75, { axis: [0.12, -0.84, 0.52] }],
    [1.1, { axis: [0.12, -0.78, 0.6], crouch: 0.29 }],
  ] },
};

// Which loops stand for a mood. Rivals get different ones, so they never move in step.
export const MOODS = {
  ready: ['ready'], idle: ['idle', 'idleShoulder', 'idleBounce'], cheer: ['cheerJump', 'cheerPump', 'cheerWave'], sad: ['sad', 'sadHead'], clap: ['clap', 'clapHigh'],
};
export const BAT_MOODS = { ready: ['batReady'] };

// The best track for a shot, from where the shuttle will be: x = to the racket side of the body, y = height, in body sizes
export function pick(kind, x, y) {
  if (MOVES[kind] && !MOODS[kind] && !SHOTS.includes(kind)) return kind;
  if (kind === 'serve') return 'serve';
  if (kind === 'drop') return y > 1.62 ? 'drop' : 'net';
  if ((kind === 'smash' && y > 1.45) || (kind === 'clear' && y > 1.5)) return kind;
  if (kind === 'clear' && y < 0.95) return x < -0.08 ? 'liftBack' : 'lift';
  if (kind === 'drive' && y > 1.9) return 'clear';
  return x < -0.08 ? 'driveBack' : 'drive';
}
const SHOTS = ['smash', 'clear', 'drive', 'drop', 'serve'];

// Turns key poses into plain number tables with smooth slopes, once at the start.
function compile({ keys, loop = 0, pre = 0, post = 0, jump = 0 }) {
  const n = keys.length + (loop ? 1 : 0), count = keys.length;
  const time = new Float64Array(n), value = new Float64Array(n * SIZE), slope = new Float64Array(n * SIZE), used = new Uint8Array(SIZE);
  for (let i = 0; i < n; i++) time[i] = i < count ? keys[i][0] : loop;
  const calc = { t: 0, v: 0 };
  for (const [name, wide] of Object.entries(PARTS)) {
    const given = keys.map(([t, pose], i) => ({ i, t, v: pose[name] })).filter((k) => k.v !== undefined);
    if (!given.length) continue;
    for (let w = 0; w < wide; w++) {
      const c = CH[name] + w, list = given.map((k) => ({ t: k.t, v: wide > 1 ? k.v[w] : k.v }));
      used[c] = 1;
      if (loop) { list.unshift({ t: list[list.length - 1].t - loop, v: list[list.length - 1].v }); list.push({ t: list[1].t + loop, v: list[1].v }, { t: (list[2] || list[1]).t + loop, v: (list[2] || list[1]).v }); }
      for (let i = 0; i < n; i++) {
        const t = time[i];
        let k = 0;
        while (k + 1 < list.length && list[k + 1].t <= t) k++;
        const a = list[k], b = list[Math.min(k + 1, list.length - 1)];
        const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
        value[i * SIZE + c] = name === 'mood' ? a.v : a.v + (b.v - a.v) * f * f * (3 - 2 * f);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const p = loop ? (i ? i - 1 : n - 2) : Math.max(0, i - 1), q = loop ? (i < n - 1 ? i + 1 : 1) : Math.min(n - 1, i + 1);
    let gap = time[q] - time[p];
    if (gap <= 0) gap += loop;
    for (let c = 0; c < SIZE; c++) slope[i * SIZE + c] = gap && c !== CH.mood ? (value[q * SIZE + c] - value[p * SIZE + c]) / gap : 0;
  }
  if (!loop) for (let c = 0; c < SIZE; c++) slope[c] = slope[(n - 1) * SIZE + c] = 0;
  return { n, time, value, slope, used, loop, pre, post, jump };
}

// Another file can add its own tracks (cricket does): same shape as TRACKS above.
export function addMoves(tracks) { for (const name of Object.keys(tracks)) MOVES[name] = compile(tracks[name]); }
addMoves(TRACKS);

// Writes the pose at time t into out. No new objects.
export function sample(move, t, out) {
  const { n, time, value, slope, loop } = move;
  if (loop) { t %= loop; if (t < 0) t += loop; }
  let i = 0;
  while (i < n - 2 && time[i + 1] <= t) i++;
  const d = time[i + 1] - time[i], f = Math.min(1, Math.max(0, (t - time[i]) / d)), f2 = f * f, f3 = f2 * f;
  const a = 2 * f3 - 3 * f2 + 1, b = (f3 - 2 * f2 + f) * d, c = 3 * f2 - 2 * f3, e = (f3 - f2) * d;
  const p = i * SIZE, q = p + SIZE;
  for (let k = 0; k < SIZE; k++) out[k] = a * value[p + k] + b * slope[p + k] + c * value[q + k] + e * slope[q + k];
  out[CH.mood] = value[p + CH.mood];
}
