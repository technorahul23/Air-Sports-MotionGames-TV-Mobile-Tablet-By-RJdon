// Cricket's movements, the umpire's signals and the workout coach: more tracks of key poses for the athletes.
// Loading this file is enough: everything goes into MOVES, MOODS and BAT_MOODS. What the names of the parts mean is explained at
// the top of athlete-moves.js. Written for a right-hander; left-handers are mirrored.
// Side-on batters are turned to the off side, so "width" is what brings the front foot down the pitch.
import { BAT_MOODS, MOODS, addMoves } from './athlete-moves.js';

// Standing easy, arms hanging. Loops start from this, because a loop has to say where everything is.
const STAND = {
  lift: 0, sway: [0, 0], turn: 0, hip: 0, chest: 0, fwd: 0.02, side: 0, crouch: 0.05, nod: 0, headTurn: 0, tilt: 0, look: 1,
  hand: [0.14, -0.94, -0.08], elbow: [0.5, 0, 0.85], axis: [0.15, -0.4, -0.9], face: [0.95, 0, 0.1],
  off: [-0.14, -0.94, -0.08], offElbow: [-0.5, 0, 0.85],
  width: 1.3, stepR: 0, stepL: 0, heel: 0, hop: 0, both: 0, mood: 0, kneeR: 0, kneeL: 0,
};
const TOGETHER = { both: 1, axis: [1, 0, 0] }; // both hands next to each other, the free hand on its own side

// ---------------------------------------------------------------- the bat

// Every stroke starts the same way: the bat goes back and up while the front foot looks for the ball
const backlift = (t) => [t, { hand: [0.36, -0.5, 0.04], elbow: [0.7, -0.3, 0.6], axis: [0.05, 0.35, 0.93], face: [0.5, 0.7, -0.4], offElbow: [-0.5, 0.35, -0.8], turn: -1.15, hip: -0.12, chest: -0.12, fwd: 0.14, side: 0.05, crouch: 0.32, width: 2.2, stepR: 0, stepL: 0, sway: [0, 0.03], lift: 0, heel: 0.1, both: 1, mood: 0, look: 1, headTurn: 0, nod: 0 }];
const guard = (t) => [t, { hand: [0.38, -0.7, -0.14], elbow: [0.7, -0.4, 0.5], axis: [0.12, -0.75, 0.62], face: [0.1, -0.5, -0.85], offElbow: [-0.5, 0.2, -0.8], turn: -1.05, hip: -0.12, chest: -0.08, fwd: 0.16, side: 0, crouch: 0.3, width: 2, stepR: 0, stepL: 0, sway: [0, 0], lift: 0, heel: 0.1, both: 1, look: 1, headTurn: 0 }];

const STROKES = {
  batDrive: { pre: 0.6, post: 1.5, keys: [
    backlift(-0.6),
    [-0.27, { hand: [0.4, -0.16, 0.26], axis: [-0.02, 0.9, 0.42], face: [0.6, 0.35, -0.6], hip: -0.2, chest: -0.3, crouch: 0.36, width: 3.4, sway: [0.03, -0.02] }],
    [-0.1, { hand: [0.28, -0.6, 0.06], elbow: [0.6, -0.4, 0.7], axis: [0.06, -0.3, 0.95], face: [0, -0.95, -0.3], offElbow: [-0.5, 0.6, -0.6], hip: 0, chest: -0.1, fwd: 0.26, crouch: 0.46, width: 4, sway: [0.06, -0.14] }],
    [0, { hand: [0.1, -0.74, -0.4], axis: [0.03, -0.99, 0.08], face: [0, -0.08, -0.99], hip: 0.12, chest: 0.05, fwd: 0.34, side: 0.1, crouch: 0.55, width: 4, stepL: 0.16, sway: [0.08, -0.2], mood: 1 }],
    [0.09, { hand: [-0.02, -0.28, -0.9], elbow: [0.6, -0.7, 0.1], axis: [0, -0.15, -0.99], face: [0, 0.99, -0.15], hip: 0.26, chest: 0.2, fwd: 0.28, crouch: 0.5 }],
    [0.22, { hand: [-0.1, 0.4, -0.8], elbow: [0.7, -0.45, -0.3], axis: [-0.06, 0.95, 0], face: [0, 0, 0.99], offElbow: [-0.75, 0.35, -0.5], hip: 0.42, chest: 0.36, fwd: 0.18, crouch: 0.42, heel: 0.35 }],
    [0.4, { hand: [-0.2, 0.52, -0.58], axis: [-0.2, 0.5, 0.84], face: [0, 0.84, -0.5], hip: 0.45, chest: 0.4, fwd: 0.14, crouch: 0.4, sway: [0.08, -0.22] }],
    [0.75, { hand: [-0.2, 0.48, -0.58], axis: [-0.2, 0.6, 0.77], hip: 0.42, chest: 0.36, crouch: 0.38, mood: 0, width: 4, stepL: 0.16 }],
    guard(1.5),
  ] },
  // The big one: the front leg clears, the bat goes right over the shoulder, and the batter watches the ball go
  batLoft: { pre: 0.62, post: 2, keys: [
    backlift(-0.62),
    [-0.29, { hand: [0.46, 0.02, 0.4], elbow: [0.8, -0.2, 0.5], axis: [-0.15, 0.9, 0.35], face: [0.7, 0.3, -0.5], hip: -0.32, chest: -0.42, fwd: 0.04, crouch: 0.42, width: 3.3, sway: [0.02, 0.1] }],
    [-0.1, { hand: [0.34, -0.5, 0.22], elbow: [0.6, -0.4, 0.7], axis: [0.15, -0.1, 0.98], face: [0, -0.98, -0.1], offElbow: [-0.5, 0.5, -0.7], hip: 0.1, chest: -0.12, fwd: 0.12, crouch: 0.42, width: 3.8, sway: [0.05, -0.02] }],
    [0, { hand: [0.08, -0.62, -0.6], axis: [0.05, -0.93, -0.36], face: [0, 0.36, -0.93], hip: 0.42, chest: 0.12, fwd: 0.08, side: 0, crouch: 0.32, width: 3.8, stepL: 0.05, sway: [0.05, -0.08], mood: 1 }],
    [0.08, { hand: [-0.04, 0, -0.95], elbow: [0.6, -0.7, 0], axis: [0, 0.45, -0.9], face: [0, 0.9, 0.45], hip: 0.62, chest: 0.3, fwd: -0.04, crouch: 0.2 }],
    [0.19, { hand: [-0.2, 0.72, -0.55], elbow: [0.8, 0, -0.5], axis: [-0.3, 0.85, 0.45], face: [0.1, -0.45, 0.88], offElbow: [-0.85, 0.2, -0.3], hip: 0.85, chest: 0.5, fwd: -0.14, side: -0.08, crouch: 0.12, heel: 0.6, nod: -0.12 }],
    [0.34, { hand: [-0.34, 0.6, -0.16], elbow: [0.7, 0.3, -0.6], axis: [-0.35, -0.25, 0.9], face: [0.2, 0.9, 0.3], offElbow: [-0.9, 0.1, 0.1], hip: 1, chest: 0.6, fwd: -0.16, side: -0.1, sway: [0.03, -0.12], nod: -0.2 }],
    [0.6, { hand: [-0.34, 0.54, -0.2], axis: [-0.4, -0.1, 0.9], hip: 0.98, chest: 0.55, fwd: -0.1, crouch: 0.1 }],
    [1.15, { hand: [-0.3, 0.5, -0.28], axis: [-0.42, 0.15, 0.88], hip: 0.9, chest: 0.5, fwd: -0.06, crouch: 0.12, nod: -0.2, mood: 1, width: 3.6 }],
    guard(2),
  ] },
  batPull: { pre: 0.55, post: 1.5, keys: [
    backlift(-0.55),
    [-0.25, { hand: [0.5, 0.12, 0.3], elbow: [0.8, -0.3, 0.5], axis: [0.1, 0.8, 0.58], face: [0.7, 0.3, -0.5], hip: -0.25, chest: -0.42, fwd: 0.02, crouch: 0.28, width: 2.6, stepR: 0.12, sway: [0, 0.1] }],
    [-0.09, { hand: [0.62, -0.06, 0.02], elbow: [0.6, -0.7, 0.3], axis: [0.75, 0.25, 0.62], face: [0.6, 0, -0.8], hip: 0.2, chest: -0.1, crouch: 0.32 }],
    [0, { hand: [0.24, -0.08, -0.82], elbow: [0.6, -0.8, 0], axis: [0.92, -0.05, -0.38], face: [-0.38, 0, -0.92], offElbow: [-0.6, -0.6, -0.4], hip: 0.62, chest: 0.34, fwd: 0.06, side: 0.04, crouch: 0.36, width: 2.9, stepR: 0.05, sway: [0, 0.06], mood: 1 }],
    [0.07, { hand: [-0.2, 0.04, -0.9], elbow: [0.7, -0.6, -0.3], axis: [0, 0.14, -0.99], face: [-0.99, 0, 0], hip: 0.85, chest: 0.5 }],
    [0.17, { hand: [-0.56, 0.24, -0.6], elbow: [0.6, -0.2, -0.75], axis: [-0.92, 0.38, 0.1], face: [0.1, 0, 0.99], offElbow: [-0.7, -0.6, 0.3], hip: 1.1, chest: 0.66, crouch: 0.3, heel: 0.5 }],
    [0.32, { hand: [-0.56, 0.42, -0.24], elbow: [0.5, 0.2, -0.85], axis: [-0.3, 0.5, 0.82], face: [0.8, 0.3, 0.3], offElbow: [-0.9, -0.2, 0.3], hip: 1.25, chest: 0.7, fwd: 0, side: -0.06, crouch: 0.26 }],
    [0.75, { hand: [-0.5, 0.36, -0.28], axis: [-0.3, 0.62, 0.72], hip: 1.15, chest: 0.6, crouch: 0.24, mood: 0, width: 2.8 }],
    guard(1.5),
  ] },
  // Square of the wicket to the off side, from the back foot, hitting down on it
  batCut: { pre: 0.52, post: 1.5, keys: [
    backlift(-0.52),
    [-0.24, { hand: [0.32, 0.22, 0.36], elbow: [0.85, 0, 0.4], axis: [-0.25, 0.85, 0.42], face: [0.8, 0.4, -0.3], hip: -0.25, chest: -0.45, fwd: 0.04, side: 0.02, crouch: 0.28, width: 2.3, stepR: 0.3, sway: [0.03, 0.12] }],
    [-0.09, { hand: [0.52, 0.02, 0.32], elbow: [0.7, -0.5, 0.5], axis: [0.35, 0.35, 0.87], face: [0.9, -0.3, -0.35], hip: -0.3, chest: -0.35, side: 0.16, crouch: 0.38 }],
    [0, { hand: [0.8, -0.32, -0.04], elbow: [0.4, -0.8, 0.4], axis: [0.96, -0.16, -0.2], face: [-0.2, -0.1, -0.97], offElbow: [-0.2, -0.4, -0.9], hip: -0.15, chest: -0.1, fwd: 0.1, side: 0.28, crouch: 0.46, width: 2.4, stepR: 0.36, sway: [0.1, 0.1], mood: 1 }],
    [0.08, { hand: [0.52, -0.3, -0.62], elbow: [0.5, -0.8, 0.2], axis: [0.4, -0.05, -0.91], face: [-0.91, 0, -0.4], hip: 0, chest: 0.1, side: 0.24 }],
    [0.18, { hand: [0, 0.05, -0.88], elbow: [0.7, -0.6, -0.2], axis: [-0.72, 0.4, -0.56], face: [-0.5, 0.2, 0.8], offElbow: [-0.7, -0.6, -0.1], hip: 0.16, chest: 0.26, side: 0.16, crouch: 0.4 }],
    [0.33, { hand: [-0.34, 0.36, -0.62], elbow: [0.7, -0.2, -0.6], axis: [-0.6, 0.75, 0.28], face: [0.5, 0, 0.85], hip: 0.25, chest: 0.36, side: 0.1, crouch: 0.34 }],
    [0.7, { hand: [-0.32, 0.32, -0.6], axis: [-0.55, 0.75, 0.36], hip: 0.22, chest: 0.32, crouch: 0.32, stepR: 0.3, mood: 0 }],
    guard(1.5),
  ] },
  // Down on the back knee, the bat swings round just above the ground
  batSweep: { pre: 0.6, post: 1.7, keys: [
    backlift(-0.6),
    [-0.28, { hand: [0.48, -0.02, 0.32], elbow: [0.8, -0.3, 0.5], axis: [0.1, 0.8, 0.6], face: [0.7, 0.3, -0.5], turn: -0.9, hip: -0.1, chest: -0.35, fwd: 0.24, crouch: 0.75, lift: -0.06, width: 4, sway: [0.04, -0.1] }],
    [-0.09, { hand: [0.6, -0.4, 0], elbow: [0.6, -0.6, 0.4], axis: [0.8, -0.2, 0.55], face: [0.5, -0.1, -0.85], turn: -0.7, hip: 0.1, chest: -0.1, fwd: 0.44, crouch: 1, lift: -0.2 }],
    [0, { hand: [0.22, -0.42, -0.72], elbow: [0.6, -0.7, 0], axis: [0.9, -0.24, -0.36], face: [-0.36, 0.1, -0.92], offElbow: [-0.7, -0.3, -0.4], turn: -0.6, hip: 0.3, chest: 0.25, fwd: 0.5, side: 0, crouch: 1, lift: -0.33, width: 4.2, stepL: 0.2, stepR: -0.22, heel: 1, sway: [0.03, -0.1], mood: 1 }],
    [0.08, { hand: [-0.18, -0.36, -0.84], axis: [0, -0.12, -0.99], face: [-0.99, 0, 0], hip: 0.45, chest: 0.42 }],
    [0.19, { hand: [-0.6, -0.12, -0.55], elbow: [0.6, -0.3, -0.7], axis: [-0.92, 0.3, 0.15], face: [0.1, 0.2, 0.97], offElbow: [-0.7, -0.6, 0.3], hip: 0.62, chest: 0.6, fwd: 0.4 }],
    [0.35, { hand: [-0.6, 0.2, -0.32], elbow: [0.5, 0, -0.85], axis: [-0.45, 0.6, 0.66], face: [0.7, 0.4, 0.4], offElbow: [-0.9, -0.2, 0.3], hip: 0.72, chest: 0.65, fwd: 0.28, crouch: 1, lift: -0.33 }],
    [0.8, { hand: [-0.54, 0.18, -0.36], axis: [-0.45, 0.65, 0.6], hip: 0.65, chest: 0.58, fwd: 0.24, crouch: 1, lift: -0.28, mood: 0, width: 4, stepR: -0.2, stepL: 0.2, heel: 1 }],
    guard(1.7),
  ] },
  // Off the legs: straight bat, then the wrists roll it away to the leg side
  batFlick: { pre: 0.5, post: 1.45, keys: [
    backlift(-0.5),
    [-0.23, { hand: [0.4, -0.22, 0.2], axis: [0.05, 0.85, 0.52], face: [0.6, 0.35, -0.6], hip: -0.12, chest: -0.25, crouch: 0.36, width: 2.8, sway: [-0.02, 0] }],
    [-0.08, { hand: [0.24, -0.6, -0.06], elbow: [0.6, -0.4, 0.6], axis: [0.18, -0.4, 0.9], face: [0, -0.9, -0.4], offElbow: [-0.5, 0.5, -0.7], hip: 0.12, chest: 0, fwd: 0.24, crouch: 0.42 }],
    [0, { hand: [0, -0.6, -0.62], axis: [0.24, -0.93, -0.26], face: [-0.5, 0.1, -0.86], hip: 0.3, chest: 0.16, fwd: 0.26, side: 0, crouch: 0.44, width: 3, sway: [-0.03, -0.1], mood: 1 }],
    [0.07, { hand: [-0.2, -0.36, -0.86], elbow: [0.7, -0.6, 0], axis: [-0.32, -0.35, -0.88], face: [-0.85, 0.5, 0.1], hip: 0.46, chest: 0.3 }],
    [0.17, { hand: [-0.42, 0, -0.76], elbow: [0.7, -0.4, -0.4], axis: [-0.8, 0.46, -0.38], face: [0.1, 0.6, 0.78], offElbow: [-0.75, -0.4, 0.1], hip: 0.62, chest: 0.42, fwd: 0.18, crouch: 0.38, heel: 0.4 }],
    [0.32, { hand: [-0.46, 0.2, -0.56], axis: [-0.6, 0.75, 0.25], face: [0.5, 0.2, 0.8], hip: 0.68, chest: 0.46, crouch: 0.34 }],
    [0.65, { hand: [-0.42, 0.18, -0.55], axis: [-0.5, 0.8, 0.3], hip: 0.6, chest: 0.4, mood: 0, width: 2.8 }],
    guard(1.45),
  ] },
  batBlock: { pre: 0.45, post: 1.15, keys: [
    backlift(-0.45),
    [-0.2, { hand: [0.36, -0.44, 0.1], axis: [0.05, 0.3, 0.95], face: [0.2, 0.9, -0.3], chest: -0.16, fwd: 0.22, crouch: 0.4, width: 3.6, sway: [0.05, -0.08] }],
    [-0.07, { hand: [0.2, -0.7, -0.2], elbow: [0.6, -0.4, 0.6], axis: [0.04, -0.85, 0.52], face: [0, -0.52, -0.85], offElbow: [-0.4, 0.75, -0.5], hip: -0.02, chest: 0, fwd: 0.34, crouch: 0.52, width: 4, sway: [0.08, -0.18] }],
    [0, { hand: [0.12, -0.62, -0.5], axis: [0.02, -0.95, 0.3], face: [0, -0.3, -0.95], fwd: 0.4, side: 0.1, crouch: 0.56, stepL: 0.18, sway: [0.09, -0.2], nod: 0.12 }],
    [0.12, { hand: [0.12, -0.6, -0.5], axis: [0.02, -0.96, 0.26], face: [0, -0.26, -0.96] }],
    [0.5, { hand: [0.12, -0.6, -0.52], axis: [0.02, -0.95, 0.3], face: [0, -0.3, -0.95], fwd: 0.38, crouch: 0.54, width: 4, stepL: 0.18, nod: 0.1 }],
    guard(1.15),
  ] },
  // A big swing through thin air: it pulls the batter round, then a look back at the stumps
  batMiss: { pre: 0.55, post: 1.9, keys: [
    backlift(-0.55),
    [-0.26, { hand: [0.46, 0, 0.36], elbow: [0.8, -0.2, 0.5], axis: [-0.1, 0.9, 0.4], face: [0.7, 0.3, -0.5], hip: -0.3, chest: -0.4, crouch: 0.4, width: 3.2, sway: [0.02, 0.05] }],
    [-0.09, { hand: [0.36, -0.46, 0.14], elbow: [0.6, -0.4, 0.7], axis: [0.3, -0.1, 0.95], face: [0, -0.95, -0.1], hip: 0.05, chest: -0.1, fwd: 0.18 }],
    [0, { hand: [0.08, -0.52, -0.68], axis: [0.3, -0.85, -0.42], face: [-0.3, 0.3, -0.9], hip: 0.4, chest: 0.2, fwd: 0.2, crouch: 0.42, width: 3.4, sway: [0.04, -0.12], mood: 1 }],
    [0.09, { hand: [-0.2, 0.02, -0.9], elbow: [0.7, -0.6, -0.2], axis: [-0.3, 0.4, -0.87], face: [-0.8, 0.4, 0.4], hip: 0.75, chest: 0.42 }],
    [0.21, { hand: [-0.55, 0.42, -0.4], elbow: [0.6, 0.1, -0.8], axis: [-0.6, 0.5, 0.62], face: [0.7, 0.3, 0.5], offElbow: [-0.9, 0, 0.2], hip: 1.15, chest: 0.65, fwd: 0.02, side: -0.14, crouch: 0.3, heel: 0.6, sway: [-0.03, -0.12] }],
    [0.42, { hand: [-0.52, 0.34, -0.36], hip: 1.2, chest: 0.7, side: -0.18, crouch: 0.42, look: 1, headTurn: 0, mood: 2 }],
    [0.8, { hand: [-0.05, -0.55, -0.4], elbow: [0.7, -0.4, 0.5], axis: [0.1, -0.85, -0.45], face: [0.3, 0.2, -0.9], offElbow: [-0.7, 0, -0.5], hip: 0.1, chest: -0.35, fwd: 0.08, side: 0, crouch: 0.16, look: 0, headTurn: -0.75, heel: 0, width: 2.4 }],
    [1.4, { hand: [0, -0.62, -0.36], hip: 0, chest: -0.4, look: 0, headTurn: -0.85, nod: 0.1, width: 2.2, sway: [0, 0] }],
    guard(1.9),
  ] },
  // Fifty! The bat goes up to one side of the ground, then to the other
  batRaise: { pre: 0.5, post: 2.1, keys: [
    [-0.5, { hand: [0.3, -0.6, -0.2], elbow: [0.7, -0.4, 0.5], axis: [0.1, -0.5, -0.86], face: [0.9, 0, -0.2], off: [-0.3, -0.6, -0.3], offElbow: [-0.8, -0.3, 0.5], turn: -0.5, hip: 0, chest: 0, fwd: 0.05, side: 0, crouch: 0.12, width: 1.6, stepR: 0, stepL: 0, sway: [0, 0], lift: 0, both: 0, heel: 0, mood: 0, look: 0.4, headTurn: 0, nod: 0 }],
    [0, { hand: [0.2, 0.95, -0.12], elbow: [0.9, 0, -0.3], axis: [0.16, 0.98, -0.05], face: [0, 0, -1], off: [-0.62, -0.42, -0.2], offElbow: [-0.8, -0.4, 0.5], turn: -0.35, chest: -0.15, fwd: -0.08, side: -0.06, crouch: 0.02, heel: 0.5, mood: 1, nod: -0.22, headTurn: -0.2, look: 0.2 }],
    [0.45, { hand: [0.22, 0.9, -0.16], axis: [0.24, 0.96, -0.1], headTurn: -0.35, sway: [0.03, 0] }],
    [0.95, { hand: [0.1, 0.95, -0.15], axis: [-0.05, 0.99, -0.1], turn: 0.5, chest: 0.2, off: [-0.7, -0.1, -0.35], headTurn: 0.25, sway: [-0.03, 0] }],
    [1.4, { hand: [0.14, 0.9, -0.2], axis: [0.05, 0.99, -0.15], headTurn: 0.35, turn: 0.5, chest: 0.2, mood: 1 }],
    [2.1, { hand: [0.3, -0.5, -0.3], axis: [0.1, -0.3, -0.95], off: [-0.3, -0.6, -0.3], turn: 0, chest: 0, fwd: 0.05, nod: 0, headTurn: 0, heel: 0 }],
  ] },
  // The end of a run: the bat stretches out low and slides over the line
  batSlide: { pre: 0.42, post: 0.75, keys: [
    [-0.42, { hand: [0.3, -0.5, -0.4], elbow: [0.6, -0.3, 0.7], axis: [0.1, -0.3, -0.95], face: [0.2, 0.9, -0.3], off: [-0.3, -0.4, -0.3], offElbow: [-0.6, -0.2, 0.8], fwd: 0.3, side: 0.05, crouch: 0.3, turn: 0, hip: 0, chest: 0, both: 0, mood: 1, lift: 0 }],
    [-0.12, { hand: [0.24, -0.65, -0.62], axis: [0.04, -0.45, -0.88], off: [-0.55, -0.1, 0.35], fwd: 0.72, crouch: 0.75, chest: 0.25, stepR: 0.3, stepL: -0.1, sway: [0, -0.08], nod: -0.25 }],
    [0, { hand: [0.2, -0.74, -0.64], axis: [0.02, -0.42, -0.9], off: [-0.6, 0, 0.5], fwd: 0.95, side: 0.1, crouch: 0.9, chest: 0.35, lift: -0.04, stepR: 0.4, stepL: -0.2, sway: [0, -0.14], nod: -0.4 }],
    [0.22, { hand: [0.22, -0.7, -0.64], axis: [0.04, -0.42, -0.9], off: [-0.6, -0.1, 0.35], fwd: 0.7, crouch: 0.7, lift: 0, stepR: 0.3 }],
    [0.75, { hand: [0.3, -0.45, -0.4], axis: [0.1, -0.2, -0.97], off: [-0.3, -0.45, -0.3], fwd: 0.15, side: 0, crouch: 0.2, chest: 0, stepR: 0, stepL: 0, sway: [0, 0], nod: 0 }],
  ] },
};

// ---------------------------------------------------------------- bowling and fielding

const FIELDING = {
  bowlPace: { pre: 0.95, post: 1.05, keys: [
    [-0.95, { hand: [0.12, -0.35, -0.5], elbow: [0.7, -0.5, 0.5], axis: [0, 1, 0], off: [-0.12, -0.35, -0.5], offElbow: [-0.7, -0.5, 0.5], turn: 0, hip: 0, chest: 0, fwd: 0.18, side: 0, crouch: 0.15, width: 1.1, stepR: 0, stepL: 0, sway: [0, 0], lift: 0, heel: 0.6, hop: 0, both: 0, mood: 0, kneeR: 0, kneeL: 0, nod: 0, look: 1 }],
    [-0.62, { hand: [0.04, -0.1, -0.5], off: [-0.1, 0.05, -0.62], crouch: 0.4, hop: 0, fwd: 0.12, turn: -0.2 }],
    [-0.46, { hand: [-0.04, 0.14, -0.42], elbow: [0.8, -0.5, 0.2], off: [-0.06, 0.6, -0.6], turn: -0.3, hip: -0.5, chest: -0.2, fwd: -0.08, crouch: 0.02, hop: 0.19, kneeL: 0.1, stepR: 0.4, stepL: 0.4 }],
    [-0.3, { hand: [0.1, -0.3, -0.3], off: [-0.04, 0.88, -0.42], offElbow: [-0.9, 0, -0.3], turn: -0.35, hip: -0.8, chest: -0.25, fwd: -0.2, side: -0.12, crouch: 0.06, hop: 0.03, width: 1.3, kneeL: 0, stepR: 0.42, stepL: 0.5 }],
    [-0.18, { hand: [0.24, -0.72, 0.42], elbow: [0.5, 0, 0.8], off: [-0.12, 0.86, -0.5], turn: -0.35, hip: -0.75, chest: -0.3, fwd: -0.18, side: -0.16, crouch: 0.06, hop: 0, stepR: 0.1, stepL: 0.55 }],
    [-0.09, { hand: [0.34, 0.1, 0.92], elbow: [0.6, 0.4, 0.6], off: [-0.4, 0.42, -0.72], turn: -0.35, hip: -0.35, chest: -0.2, fwd: -0.04, side: -0.22, crouch: 0.1, width: 1.6, stepR: -0.1, stepL: 0.45 }],
    [-0.035, { hand: [0.26, 0.78, 0.5], elbow: [0.8, 0.2, 0.3], off: [-0.5, -0.05, -0.5], turn: -0.3, hip: 0, chest: 0, fwd: 0.06, side: -0.36, crouch: 0.06, lift: 0.05, stepR: -0.15, stepL: 0.3 }],
    [0, { hand: [0.18, 0.97, -0.06], elbow: [0.9, 0, 0], off: [-0.5, -0.35, -0.1], offElbow: [-0.7, 0, 0.7], turn: -0.2, hip: 0.2, chest: 0.2, fwd: 0.16, side: -0.42, crouch: 0, lift: 0.1, heel: 1, width: 1.6, stepR: -0.15, stepL: 0.2, sway: [-0.02, -0.12], mood: 1 }],
    [0.06, { hand: [0.06, 0.5, -0.84], off: [-0.42, -0.4, 0.4], hip: 0.3, chest: 0.42, fwd: 0.42, side: -0.3, crouch: 0.1, lift: 0.02 }],
    [0.15, { hand: [-0.3, -0.45, -0.8], elbow: [0.7, 0.2, -0.6], off: [-0.4, -0.2, 0.78], offElbow: [-0.5, 0.5, 0.7], turn: 0.05, hip: 0.4, chest: 0.6, fwd: 0.82, side: -0.14, crouch: 0.4, lift: 0, stepR: 0.4, stepL: -0.1, width: 1.4 }],
    [0.28, { hand: [-0.62, -0.62, -0.3], elbow: [0.6, 0.3, -0.7], off: [-0.45, 0, 0.72], hip: 0.4, chest: 0.6, fwd: 0.78, crouch: 0.45, stepR: 0.35, stepL: 0 }],
    [0.55, { hand: [-0.2, -0.6, -0.3], elbow: [0.7, -0.2, 0.3], off: [-0.4, -0.6, 0.2], offElbow: [-0.7, -0.2, 0.6], turn: 0, hip: 0.1, chest: 0.15, fwd: 0.36, side: 0, crouch: 0.3, stepR: 0, stepL: 0, heel: 0.3 }],
    [1.05, { hand: [0.2, -0.6, -0.3], elbow: [0.6, -0.3, 0.7], off: [-0.2, -0.6, -0.3], offElbow: [-0.6, -0.3, 0.7], hip: 0, chest: 0, fwd: 0.12, crouch: 0.15, sway: [0, 0], mood: 0 }],
  ] },
  bowlSpin: { pre: 0.85, post: 0.9, keys: [
    [-0.85, { hand: [-0.12, -0.3, -0.5], elbow: [0.7, -0.6, 0.3], axis: [0, 1, 0], off: [0.08, -0.32, -0.52], offElbow: [-0.7, -0.6, 0.3], turn: -0.1, hip: 0, chest: 0, fwd: 0.1, side: 0, crouch: 0.12, width: 1.2, stepR: 0, stepL: 0, sway: [0, 0], lift: 0, heel: 0.3, hop: 0, both: 0, mood: 0, kneeR: 0, kneeL: 0, nod: 0, look: 1 }],
    [-0.5, { hand: [-0.08, -0.02, -0.46], off: [0, 0.3, -0.62], turn: -0.6, hip: -0.1, chest: -0.1, fwd: 0, crouch: 0.2, hop: 0.04 }],
    [-0.3, { hand: [0.2, -0.45, -0.1], elbow: [0.6, -0.2, 0.7], off: [-0.04, 0.85, -0.45], offElbow: [-0.9, 0, -0.3], turn: -1, hip: -0.15, chest: -0.2, fwd: -0.1, side: -0.1, crouch: 0.24, hop: 0, width: 2.8 }],
    [-0.15, { hand: [0.42, -0.35, 0.6], elbow: [0.6, 0, 0.8], off: [-0.25, 0.6, -0.62], turn: -0.8, hip: -0.05, chest: -0.2, fwd: -0.04, side: -0.14, width: 3.4, crouch: 0.2 }],
    [-0.055, { hand: [0.42, 0.5, 0.42], elbow: [0.8, 0, 0.4], off: [-0.45, 0.1, -0.6], turn: -0.5, hip: 0.05, chest: 0, fwd: 0.06, side: -0.18, crouch: 0.1 }],
    [0, { hand: [0.24, 0.92, -0.06], elbow: [0.9, 0, 0], off: [-0.45, -0.3, -0.2], offElbow: [-0.7, 0, 0.7], turn: -0.3, hip: 0.18, chest: 0.16, fwd: 0.1, side: -0.36, crouch: 0, lift: 0.05, heel: 1, width: 2.4, sway: [-0.02, -0.08] }],
    [0.09, { hand: [0, 0.5, -0.78], off: [-0.4, -0.4, 0.2], hip: 0.3, chest: 0.36, fwd: 0.28, side: -0.2, crouch: 0.12, lift: 0 }],
    [0.22, { hand: [-0.42, -0.1, -0.62], elbow: [0.7, -0.1, -0.6], off: [-0.42, -0.35, 0.4], turn: 0, hip: 0.35, chest: 0.5, fwd: 0.36, side: 0, crouch: 0.3, stepR: 0.25, width: 1.5 }],
    [0.42, { hand: [-0.4, -0.4, -0.4], hip: 0.25, chest: 0.35, fwd: 0.3, crouch: 0.3, stepR: 0.2 }],
    [0.9, { hand: [0.2, -0.6, -0.3], elbow: [0.6, -0.3, 0.7], off: [-0.2, -0.6, -0.3], offElbow: [-0.6, -0.3, 0.7], hip: 0, chest: 0, fwd: 0.1, crouch: 0.15, stepR: 0, sway: [0, 0] }],
  ] },
  catchHigh: { pre: 0.6, post: 1.1, keys: [
    [-0.6, { hand: [-0.02, -0.2, -0.6], elbow: [0.8, -0.6, 0], ...TOGETHER, both: 0, face: [0, 0.4, 0.9], off: [0.02, -0.2, -0.6], offElbow: [-0.8, -0.6, 0], turn: 0, hip: 0, chest: 0, fwd: 0.05, side: 0, crouch: 0.35, width: 2.2, heel: 0.4, lift: 0, nod: -0.1, mood: 0, look: 1, sway: [0, 0] }],
    [-0.22, { hand: [-0.18, 0.42, -0.62], off: [0.18, 0.42, -0.62], both: 0, crouch: 0.45, fwd: -0.05, nod: -0.25 }],
    [0, { hand: [-0.24, 0.62, -0.5], both: 1, crouch: 0.3, fwd: -0.1, nod: -0.25, heel: 0.6 }],
    [0.12, { hand: [-0.26, 0.26, -0.5], both: 1, crouch: 0.55, fwd: 0, nod: -0.05 }],
    [0.3, { hand: [-0.24, -0.16, -0.42], both: 1, crouch: 0.6, fwd: 0.2, nod: 0.15, mood: 1 }],
    [0.65, { hand: [-0.24, -0.1, -0.44], both: 1, crouch: 0.35, fwd: 0.08, nod: 0, mood: 1 }],
    [1.1, { hand: [0, -0.2, -0.5], both: 0, off: [0, -0.2, -0.5], crouch: 0.2, heel: 0.2 }],
  ] },
  catchLow: { pre: 0.45, post: 1, keys: [
    [-0.45, { hand: [0, -0.4, -0.55], elbow: [0.8, -0.4, 0.3], ...TOGETHER, both: 0, face: [0, 0.9, -0.4], off: [0, -0.4, -0.55], offElbow: [-0.8, -0.4, 0.3], turn: 0, hip: 0, chest: 0, fwd: 0.35, side: 0, crouch: 0.5, width: 2.3, heel: 0.3, lift: 0, nod: 0, mood: 0, look: 1, sway: [0, 0] }],
    [-0.16, { hand: [-0.22, -0.72, -0.4], off: [0.22, -0.72, -0.4], both: 0, fwd: 0.65, crouch: 0.85, lift: -0.06 }],
    [0, { hand: [-0.24, -0.8, -0.36], both: 1, fwd: 0.85, crouch: 1, lift: -0.12, stepR: 0.25, heel: 0.6, nod: 0.1 }],
    [0.14, { hand: [-0.24, -0.62, -0.3], both: 1, fwd: 0.75, crouch: 1, lift: -0.12 }],
    [0.4, { hand: [-0.24, -0.2, -0.45], both: 1, fwd: 0.25, crouch: 0.5, lift: 0, nod: 0, mood: 1, stepR: 0.1 }],
    [1, { hand: [0, -0.1, -0.5], both: 0, off: [0, -0.1, -0.5], fwd: 0.08, crouch: 0.2, stepR: 0, heel: 0.2 }],
  ] },
  pickUp: { pre: 0.42, post: 0.75, keys: [
    [-0.42, { hand: [0.25, -0.5, -0.45], elbow: [0.6, -0.2, 0.7], axis: [0, -1, 0], off: [-0.35, -0.4, -0.2], offElbow: [-0.7, -0.2, 0.7], turn: 0, hip: 0, chest: 0, fwd: 0.4, side: 0.05, crouch: 0.4, lift: 0, both: 0, heel: 0.4, mood: 0, look: 1, nod: 0, sway: [0, 0] }],
    [-0.13, { hand: [0.24, -0.88, -0.3], off: [-0.65, -0.1, 0.35], chest: 0.2, hip: 0.1, fwd: 0.95, side: 0.2, crouch: 0.9, lift: -0.1, stepL: 0.3, stepR: -0.15, nod: -0.2 }],
    [0, { hand: [0.16, -0.95, -0.12], off: [-0.68, 0, 0.5], chest: 0.28, hip: 0.15, fwd: 1.15, side: 0.24, crouch: 1, lift: -0.18, stepL: 0.4, stepR: -0.25, nod: -0.3 }],
    [0.13, { hand: [0.2, -0.8, -0.1], off: [-0.6, -0.2, 0.3], fwd: 0.9, side: 0.15, crouch: 0.8, lift: -0.08 }],
    [0.4, { hand: [0.4, -0.2, 0.1], elbow: [0.8, -0.3, 0.4], off: [-0.3, -0.1, -0.5], chest: -0.1, hip: 0, fwd: 0.25, side: 0, crouch: 0.4, lift: 0, stepL: 0, stepR: 0, nod: 0 }],
    [0.75, { hand: [0.5, 0, 0.2], off: [-0.3, 0.1, -0.6], chest: -0.25, fwd: 0.1, crouch: 0.3 }],
  ] },
  throwIn: { pre: 0.5, post: 0.75, keys: [
    [-0.5, { hand: [0.36, -0.3, -0.1], elbow: [0.8, -0.4, 0.4], axis: [0, 1, 0], off: [-0.25, 0.05, -0.65], offElbow: [-0.8, -0.5, 0.1], turn: -0.5, hip: -0.1, chest: -0.15, fwd: 0.05, side: 0, crouch: 0.35, width: 1.8, stepR: 0, stepL: 0, lift: 0, both: 0, heel: 0.3, mood: 0, look: 1, nod: 0, sway: [0, 0.03], hop: 0 }],
    [-0.23, { hand: [0.55, 0.12, 0.6], elbow: [0.9, 0.1, 0.3], off: [-0.2, 0.45, -0.78], turn: -1, hip: -0.2, chest: -0.35, fwd: -0.16, side: 0.12, crouch: 0.42, width: 3, stepL: 0, sway: [0, 0.08], mood: 1 }],
    [-0.09, { hand: [0.52, 0.38, 0.42], elbow: [0.9, 0.2, -0.1], off: [-0.45, 0.2, -0.6], turn: -0.5, hip: 0.05, chest: -0.15, fwd: 0, side: 0, crouch: 0.35, width: 3.8, sway: [0, -0.06] }],
    [0, { hand: [0.34, 0.76, -0.38], elbow: [0.9, 0, -0.3], off: [-0.5, -0.25, -0.1], offElbow: [-0.7, -0.2, 0.7], turn: -0.2, hip: 0.25, chest: 0.3, fwd: 0.2, side: -0.16, crouch: 0.3, sway: [0, -0.14] }],
    [0.07, { hand: [0.1, 0.35, -0.88], off: [-0.45, -0.35, 0.3], hip: 0.35, chest: 0.5, fwd: 0.4 }],
    [0.17, { hand: [-0.4, -0.35, -0.7], elbow: [0.7, 0.1, -0.7], off: [-0.45, -0.25, 0.55], turn: 0, hip: 0.4, chest: 0.65, fwd: 0.55, side: -0.05, crouch: 0.45, stepR: 0.35, width: 1.8 }],
    [0.35, { hand: [-0.5, -0.5, -0.35], hip: 0.3, chest: 0.5, fwd: 0.42, crouch: 0.42, stepR: 0.3, mood: 0 }],
    [0.75, { hand: [0.1, -0.6, -0.3], elbow: [0.6, -0.3, 0.6], off: [-0.2, -0.6, -0.3], hip: 0, chest: 0, fwd: 0.12, crouch: 0.2, stepR: 0, width: 1.6, sway: [0, 0] }],
  ] },
  // Flat out to the side: off one foot, long in the air, down on the chest and the hip, and up again over the knees
  dive: { pre: 0.5, post: 1.5, keys: [
    [-0.5, { hand: [0.3, -0.4, -0.5], elbow: [0.7, -0.4, 0.4], axis: [1, 0, 0], face: [0, 0, 0.9], off: [-0.3, -0.4, -0.5], offElbow: [-0.7, -0.4, 0.4], both: 0, turn: 0, hip: 0, chest: 0, fwd: 0.2, side: 0.05, crouch: 0.6, width: 2, stepR: 0, stepL: 0, lift: 0, sway: [0, 0], hop: 0, heel: 0.4, mood: 0, nod: 0, look: 1, tilt: 0 }],
    [-0.22, { hand: [0.7, -0.1, -0.4], off: [0.1, -0.2, -0.6], side: 0.55, crouch: 0.85, sway: [0.3, 0], lift: -0.1, hop: 0, heel: 1, mood: 1 }],
    [-0.08, { hand: [0.92, 0.1, -0.2], off: [0.4, 0.1, -0.6], side: 1.1, crouch: 0.3, sway: [0.62, 0], lift: -0.32, hop: 0.16, hip: -0.15, chest: 0.1 }],
    [0, { hand: [0.96, 0.12, -0.2], off: [0.5, 0.2, -0.6], side: 1.35, crouch: 0.2, sway: [0.8, 0], lift: -0.42, hop: 0.2, tilt: -0.3 }],
    [0.16, { hand: [0.94, 0.14, -0.25], off: [0.4, 0, -0.7], side: 1.5, sway: [0.92, 0], lift: -0.66, hop: 0.02, crouch: 0.2 }],
    [0.45, { hand: [0.85, 0.2, -0.35], off: [0.3, -0.3, -0.6], side: 1.45, sway: [0.95, 0], lift: -0.68, hop: 0, crouch: 0.2, tilt: -0.3 }],
    [0.85, { hand: [0.5, -0.4, -0.5], off: [0.1, -0.6, -0.5], hip: 0, chest: 0, side: 0.6, fwd: 0.5, sway: [0.5, 0], lift: -0.35, crouch: 0.9, tilt: 0, heel: 1 }],
    [1.5, { hand: [0.2, -0.4, -0.5], off: [-0.2, -0.4, -0.5], side: 0, fwd: 0.15, sway: [0, 0], lift: 0, crouch: 0.35, mood: 0, heel: 0.3 }],
  ] },
  diveOff: { pre: 0.5, post: 1.5, keys: [
    [-0.5, { hand: [0.3, -0.4, -0.5], elbow: [0.7, -0.4, 0.4], axis: [1, 0, 0], face: [0, 0, 0.9], off: [-0.3, -0.4, -0.5], offElbow: [-0.7, -0.4, 0.4], both: 0, turn: 0, hip: 0, chest: 0, fwd: 0.2, side: -0.05, crouch: 0.6, width: 2, stepR: 0, stepL: 0, lift: 0, sway: [0, 0], hop: 0, heel: 0.4, mood: 0, nod: 0, look: 1, tilt: 0 }],
    [-0.22, { hand: [-0.2, -0.2, -0.6], off: [-0.7, -0.1, -0.4], side: -0.55, chest: 0.2, crouch: 0.85, sway: [-0.3, 0], lift: -0.1, hop: 0, heel: 1, mood: 1 }],
    [-0.08, { hand: [-0.62, 0.3, -0.5], off: [-0.92, 0.1, -0.2], side: -1.1, chest: 0.3, hip: 0.15, crouch: 0.3, sway: [-0.62, 0], lift: -0.32, hop: 0.16 }],
    [0, { hand: [-0.78, 0.34, -0.42], off: [-0.96, 0.1, -0.2], side: -1.35, chest: 0.35, crouch: 0.2, sway: [-0.8, 0], lift: -0.42, hop: 0.2, tilt: 0.3 }],
    [0.16, { hand: [-0.76, 0.3, -0.45], off: [-0.94, 0.1, -0.25], side: -1.5, sway: [-0.92, 0], lift: -0.66, hop: 0.02, crouch: 0.2 }],
    [0.45, { hand: [-0.6, 0.1, -0.6], off: [-0.85, 0.2, -0.35], side: -1.45, chest: 0.2, sway: [-0.95, 0], lift: -0.68, hop: 0, crouch: 0.2, tilt: 0.3 }],
    [0.85, { hand: [-0.1, -0.6, -0.5], off: [-0.5, -0.4, -0.5], hip: 0, chest: 0, side: -0.6, fwd: 0.5, sway: [-0.5, 0], lift: -0.35, crouch: 0.9, tilt: 0, heel: 1 }],
    [1.5, { hand: [0.2, -0.4, -0.5], off: [-0.2, -0.4, -0.5], side: 0, fwd: 0.15, sway: [0, 0], lift: 0, crouch: 0.35, mood: 0, heel: 0.3 }],
  ] },
  keeperTake: { pre: 0.4, post: 0.9, keys: [
    [-0.4, { hand: [-0.2, -0.72, -0.5], elbow: [0.9, -0.2, 0.2], ...TOGETHER, face: [0, 0.3, -0.95], offElbow: [-0.9, -0.2, 0.2], turn: 0, hip: 0, chest: 0, fwd: 0.45, side: 0, crouch: 1, lift: -0.2, width: 2.6, heel: 0.7, mood: 0, look: 1, nod: -0.1, sway: [0, 0] }],
    [-0.12, { hand: [-0.2, -0.45, -0.72], both: 1, fwd: 0.4, crouch: 0.85, lift: -0.06 }],
    [0, { hand: [-0.2, -0.36, -0.72], both: 1, fwd: 0.36, crouch: 0.7, lift: 0, heel: 0.4 }],
    [0.13, { hand: [-0.22, -0.4, -0.42], both: 1, fwd: 0.4, crouch: 0.75, sway: [0, 0.06] }],
    [0.4, { hand: [-0.22, -0.3, -0.45], both: 1, fwd: 0.2, crouch: 0.4, sway: [0, 0.03], nod: 0 }],
    [0.9, { hand: [-0.2, -0.35, -0.5], both: 1, fwd: 0.12, crouch: 0.25, sway: [0, 0], width: 1.8 }],
  ] },
};

// ---------------------------------------------------------------- moods for the ground

const GROUND_MOODS = {
  fieldReady: { loop: 3.4, keys: [ // hands on the knees, weight on the toes
    [0, { ...STAND, crouch: 0.52, fwd: 0.78, width: 2.3, heel: 0.5, hand: [0.06, -0.93, 0.05], elbow: [0.8, 0, 0.4], off: [-0.06, -0.93, 0.05], offElbow: [-0.8, 0, 0.4], nod: -0.1, sway: [0.03, 0.12] }],
    [0.8, { crouch: 0.56, sway: [-0.03, 0.12], kneeR: 0, kneeL: 0 }],
    [1.3, { crouch: 0.5, sway: [0.04, 0.12], kneeL: 0.05 }],
    [1.6, { kneeL: 0 }],
    [2.4, { crouch: 0.56, sway: [-0.04, 0.12], kneeR: 0.05 }],
    [2.7, { kneeR: 0 }],
  ] },
  fieldLow: { loop: 2.8, keys: [ // hands out in front, ready to go either way
    [0, { ...STAND, crouch: 0.6, fwd: 0.5, width: 2.4, heel: 0.7, hand: [0.05, -0.62, -0.5], elbow: [0.8, -0.3, 0.4], off: [-0.05, -0.62, -0.5], offElbow: [-0.8, -0.3, 0.4], nod: -0.1, sway: [0.05, 0.06] }],
    [0.7, { crouch: 0.52, hand: [0.08, -0.56, -0.5], off: [-0.08, -0.56, -0.5] }],
    [1.4, { crouch: 0.6, sway: [-0.05, 0.06], hand: [0.05, -0.62, -0.5], off: [-0.05, -0.62, -0.5] }],
    [2.1, { crouch: 0.52, hand: [0.08, -0.56, -0.5], off: [-0.08, -0.56, -0.5] }],
  ] },
  keeper: { loop: 2.6, keys: [
    [0, { ...STAND, ...TOGETHER, crouch: 1, lift: -0.24, fwd: 0.5, width: 2.7, heel: 0.9, hand: [-0.22, -0.78, -0.5], elbow: [0.9, -0.1, 0.2], face: [0, 0.2, -0.95], offElbow: [-0.9, -0.1, 0.2], nod: -0.12, sway: [0.02, 0.08] }],
    [0.9, { hand: [-0.22, -0.74, -0.52], lift: -0.22, sway: [-0.02, 0.08] }],
    [1.7, { hand: [-0.22, -0.8, -0.48], lift: -0.25 }],
  ] },
  umpire: { loop: 5.2, keys: [
    [0, { ...STAND, fwd: 0.05, width: 1.35, hand: [-0.3, -0.66, 0.34], elbow: [0.85, 0, 0.6], off: [0.22, -0.7, 0.34], offElbow: [-0.85, 0, 0.6] }],
    [1.6, { nod: 0.02, sway: [0.015, 0] }],
    [1.9, { nod: 0.12 }],
    [2.2, { nod: 0.02 }],
    [3.6, { headTurn: 0.12, sway: [-0.015, 0], nod: 0.03 }],
  ] },
  signalFour: { loop: 0.92, keys: [
    [0, { ...STAND, hand: [0.72, 0.02, -0.56], elbow: [0.4, -0.85, 0.2], axis: [0.7, 0.1, -0.7], chest: -0.14, side: 0.03, off: [-0.12, -0.94, -0.06], nod: -0.05 }],
    [0.23, { hand: [0.2, 0.06, -0.86], chest: 0 }],
    [0.46, { hand: [-0.42, 0.02, -0.68], chest: 0.16, side: -0.03 }],
    [0.69, { hand: [0.2, -0.02, -0.86], chest: 0 }],
  ] },
  signalSix: { loop: 2.4, keys: [
    [0, { ...STAND, hand: [0.1, 0.98, -0.1], elbow: [0.9, 0, -0.3], axis: [0, 1, 0], off: [-0.1, 0.98, -0.1], offElbow: [-0.9, 0, -0.3], fwd: -0.04, crouch: 0, nod: -0.1 }],
    [1.2, { hand: [0.16, 0.97, -0.08], off: [-0.16, 0.97, -0.08], heel: 0.2 }],
  ] },
  signalOut: { loop: 2.2, keys: [
    [0, { ...STAND, hand: [0.1, 0.94, -0.3], elbow: [0.9, -0.1, -0.2], axis: [0, 1, -0.1], off: [-0.1, -0.95, -0.02], fwd: 0.02, crouch: 0, nod: 0.03 }],
    [1.1, { hand: [0.08, 0.95, -0.26], nod: 0.09 }],
  ] },
  partner: { loop: 3.6, keys: [ // backing up: leaning on the bat, one hand on the knee, ready to run
    [0, { ...STAND, turn: 0.35, chest: -0.2, fwd: 0.42, crouch: 0.34, width: 2.1, stepL: 0.12, stepR: -0.1, heel: 0.3, hand: [0.22, -0.66, -0.55], elbow: [0.8, -0.2, 0.5], axis: [0.06, -0.94, -0.3], face: [0.9, 0, -0.3], off: [-0.06, -0.86, -0.02], offElbow: [-0.85, 0, 0.4], nod: -0.08 }],
    [1.2, { sway: [0.02, -0.02], crouch: 0.38 }],
    [2.4, { sway: [-0.02, 0], crouch: 0.32, headTurn: 0.08 }],
  ] },
  stand: { loop: 5, keys: [ // waiting between two balls, or walking
    [0, { ...STAND, sway: [0.03, 0], side: 0.02, off: [0, -0.6, -0.08], offElbow: [-1, 0.05, 0.25], hand: [0.14, -0.92, -0.1] }],
    [1.6, { headTurn: 0.12, chest: 0.05 }],
    [2.5, { sway: [-0.03, 0], side: -0.02, off: [0, -0.6, -0.08] }],
    [4, { headTurn: -0.12, chest: -0.05 }],
  ] },
  run: { loop: 4, keys: [ // empty hands: the bowler's run-up and fielders after the ball
    [0, { ...STAND, fwd: 0.2, crouch: 0.16, width: 1.2, heel: 0.5, hand: [0.14, -0.34, -0.4], elbow: [0.45, -0.4, 0.8], off: [-0.14, -0.34, -0.4], offElbow: [-0.45, -0.4, 0.8] }],
    [2, { fwd: 0.22 }],
  ] },
  batRun: { loop: 4, keys: [ // the bat in one hand at the hip. The arms swing with the legs by themselves
    [0, { ...STAND, fwd: 0.2, crouch: 0.16, width: 1.2, heel: 0.5, hand: [0.3, -0.42, -0.3], elbow: [0.5, -0.3, 0.8], axis: [0.12, -0.22, -0.96], face: [0.95, 0, 0.1], off: [-0.16, -0.32, -0.44], offElbow: [-0.45, -0.4, 0.8] }],
    [2, { axis: [0.12, -0.16, -0.97] }],
  ] },
  bowler: { loop: 1.3, keys: [ // walking back, rubbing the ball on the leg
    [0, { ...STAND, fwd: 0.1, crouch: 0.08, hand: [0.02, -0.72, -0.24], elbow: [0.9, 0, 0.45], off: [-0.16, -0.9, -0.1], nod: 0.14, look: 0.5, chest: 0.05 }],
    [0.32, { hand: [0.04, -0.86, -0.18] }],
    [0.65, { hand: [0.02, -0.7, -0.24] }],
    [0.97, { hand: [0.04, -0.86, -0.18] }],
  ] },
  appeal: { loop: 1.1, keys: [ // howzat!
    [0, { ...STAND, crouch: 0.62, fwd: -0.1, width: 2.4, heel: 0.3, hand: [0.3, 0.88, -0.32], elbow: [0.9, -0.2, -0.1], axis: [0.1, 0.99, 0], off: [-0.3, 0.88, -0.32], offElbow: [-0.9, -0.2, -0.1], mood: 1, nod: -0.16, side: 0.05 }],
    [0.28, { crouch: 0.72, hand: [0.34, 0.82, -0.42], off: [-0.34, 0.82, -0.42], fwd: 0 }],
    [0.55, { crouch: 0.6, side: -0.05, hand: [0.3, 0.88, -0.32], off: [-0.3, 0.88, -0.32], fwd: -0.1 }],
    [0.83, { crouch: 0.72, hand: [0.34, 0.82, -0.42], off: [-0.34, 0.82, -0.42], fwd: 0 }],
  ] },
  cheerRun: { loop: 2, keys: [ // arms out like a plane, banking from side to side
    [0, { ...STAND, crouch: 0.2, fwd: 0.12, width: 1.4, heel: 0.6, hand: [0.94, -0.18, 0.12], elbow: [0.1, -0.9, 0.4], axis: [0.9, 0, 0], off: [-0.9, 0.36, 0.12], offElbow: [-0.1, -0.9, 0.4], side: 0.3, tilt: -0.12, mood: 1, nod: -0.14 }],
    [1, { hand: [0.9, 0.36, 0.12], off: [-0.94, -0.18, 0.12], side: -0.3, tilt: 0.12 }],
  ] },
};

// ---------------------------------------------------------------- the workout coach: slow, big and easy to copy

const HANG = { hand: [0.16, -0.94, -0.1], elbow: [0.6, 0, 0.8], axis: [0.2, -0.6, -0.77], off: [-0.16, -0.94, -0.1], offElbow: [-0.6, 0, 0.8] };
const UP = { hand: [0.16, 0.95, -0.1], elbow: [0.95, 0, -0.1], axis: [0.1, 0.99, 0], off: [-0.16, 0.95, -0.1], offElbow: [-0.95, 0, -0.1] };
const WIDE = { hand: [0.97, 0.06, -0.08], elbow: [0.1, -0.8, 0.6], axis: [0.95, 0.3, 0], off: [-0.97, 0.06, -0.08], offElbow: [-0.1, -0.8, 0.6] };
const ON_HIPS = { hand: [0.02, -0.6, -0.08], elbow: [1, 0.05, 0.25], axis: [0.5, -0.3, -0.8], off: [-0.02, -0.6, -0.08], offElbow: [-1, 0.05, 0.25] };

const COACH = {
  coachCircles: { loop: 2.8, keys: [ // up in front of the face, then out and down
    [0, { ...STAND, ...HANG, hand: [-0.12, -0.9, -0.28], off: [0.12, -0.9, -0.28], width: 1.9, crouch: 0.14, mood: 0 }],
    [0.6, { hand: [-0.12, 0.05, -0.72], elbow: [0.9, -0.5, 0], axis: [0, 0.8, -0.6], off: [0.12, 0.05, -0.72], offElbow: [-0.9, -0.5, 0], crouch: 0.08 }],
    [1.15, { ...UP, crouch: 0, heel: 0.6, fwd: -0.03, nod: -0.1 }],
    [1.8, { ...WIDE, hand: [0.97, 0.1, 0.05], off: [-0.97, 0.1, 0.05], heel: 0.1, nod: 0 }],
    [2.35, { hand: [0.55, -0.78, 0], off: [-0.55, -0.78, 0], axis: [0.5, -0.8, -0.3], crouch: 0.14, fwd: 0.03 }],
  ] },
  coachSteps: { loop: 2.4, keys: [ // out to one side with the arms wide, and back
    [0, { ...STAND, hand: [-0.12, -0.12, -0.56], elbow: [0.9, -0.4, 0.2], axis: [0, 0.9, -0.4], off: [0.12, -0.12, -0.56], offElbow: [-0.9, -0.4, 0.2], width: 1.1, crouch: 0.16 }],
    [0.42, { ...WIDE, sway: [0.26, 0], width: 3, crouch: 0.4, side: 0.04, tilt: 0.05 }],
    [0.72, { ...WIDE, sway: [0.26, 0], width: 3, crouch: 0.44 }],
    [1.2, { hand: [-0.12, -0.12, -0.56], elbow: [0.9, -0.4, 0.2], axis: [0, 0.9, -0.4], off: [0.12, -0.12, -0.56], offElbow: [-0.9, -0.4, 0.2], sway: [0, 0], width: 1.1, crouch: 0.16, side: 0, tilt: 0 }],
    [1.62, { ...WIDE, sway: [-0.26, 0], width: 3, crouch: 0.4, side: -0.04, tilt: -0.05 }],
    [1.92, { ...WIDE, sway: [-0.26, 0], width: 3, crouch: 0.44 }],
  ] },
  coachJacks: { loop: 1.2, keys: [
    [0, { ...STAND, ...HANG, width: 1, crouch: 0.3, heel: 0.4, hop: 0, mood: 1 }],
    [0.14, { hand: [0.62, -0.7, -0.05], off: [-0.62, -0.7, -0.05], axis: [0.6, -0.6, -0.4], crouch: 0, hop: 0.06, heel: 1, width: 1.6 }],
    [0.3, { ...WIDE, hand: [0.9, 0.4, -0.05], off: [-0.9, 0.4, -0.05], hop: 0.12, width: 3.1 }],
    [0.46, { ...UP, hop: 0, crouch: 0.2, width: 3.4, heel: 0.6 }],
    [0.6, { ...UP, crouch: 0.34, heel: 0.4, width: 3.4 }],
    [0.74, { hand: [0.62, 0.72, -0.05], off: [-0.62, 0.72, -0.05], axis: [0.5, 0.8, 0], crouch: 0, hop: 0.06, heel: 1, width: 2.8 }],
    [0.9, { ...WIDE, hand: [0.95, -0.1, -0.05], off: [-0.95, -0.1, -0.05], hop: 0.12, width: 1.4 }],
    [1.06, { hand: [0.4, -0.86, -0.08], off: [-0.4, -0.86, -0.08], axis: [0.3, -0.8, -0.5], hop: 0, crouch: 0.2, width: 1 }],
  ] },
  coachKnees: { loop: 1.6, keys: [ // both hands pull down to the knee that comes up
    [0, { ...STAND, ...UP, hand: [0.1, 0.72, -0.4], off: [-0.1, 0.72, -0.4], width: 1.3, crouch: 0.08, mood: 0 }],
    [0.34, { hand: [0.02, -0.42, -0.62], elbow: [0.9, -0.3, 0.3], axis: [0.1, 0.5, -0.86], off: [0.06, -0.42, -0.62], offElbow: [-0.9, -0.3, 0.3], kneeR: 0.4, sway: [-0.09, 0], fwd: 0.1, crouch: 0.02 }],
    [0.48, { hand: [0.02, -0.42, -0.62], off: [0.06, -0.42, -0.62], kneeR: 0.4 }],
    [0.8, { ...UP, hand: [0.1, 0.72, -0.4], off: [-0.1, 0.72, -0.4], kneeR: 0, kneeL: 0, sway: [0, 0], fwd: 0, crouch: 0.08 }],
    [1.14, { hand: [-0.06, -0.42, -0.62], elbow: [0.9, -0.3, 0.3], axis: [0.1, 0.5, -0.86], off: [-0.02, -0.42, -0.62], offElbow: [-0.9, -0.3, 0.3], kneeL: 0.4, sway: [0.09, 0], fwd: 0.1, crouch: 0.02 }],
    [1.28, { hand: [-0.06, -0.42, -0.62], off: [-0.02, -0.42, -0.62], kneeL: 0.4 }],
  ] },
  coachSquats: { loop: 3, keys: [ // sit back as if there were a chair, arms out in front
    [0, { ...STAND, ...HANG, width: 2.3, crouch: 0.02 }],
    [0.25, { crouch: 0.05 }],
    [1.15, { hand: [0, 0.06, -0.97], elbow: [0.6, -0.8, 0], axis: [0, 0.6, -0.8], off: [0, 0.06, -0.97], offElbow: [-0.6, -0.8, 0], crouch: 1, lift: -0.14, fwd: 0.5, sway: [0, 0.22], nod: -0.12 }],
    [1.6, { hand: [0, 0.06, -0.97], off: [0, 0.06, -0.97], crouch: 1, lift: -0.15, fwd: 0.5, sway: [0, 0.22] }],
    [2.5, { ...HANG, crouch: 0.02, lift: 0, fwd: 0, sway: [0, 0], nod: 0 }],
  ] },
  coachLunges: { loop: 4.4, keys: [
    [0, { ...STAND, ...ON_HIPS, width: 1.4, crouch: 0.04 }],
    [0.3, { stepR: 0, crouch: 0.04 }],
    [1, { stepR: 0.62, stepL: -0.12, crouch: 0.95, lift: -0.06, sway: [0, -0.26], heel: 0.7, fwd: 0.04 }],
    [1.35, { stepR: 0.62, stepL: -0.12, crouch: 1, lift: -0.08, sway: [0, -0.26], heel: 0.7 }],
    [2, { stepR: 0, stepL: 0, crouch: 0.04, lift: 0, sway: [0, 0], heel: 0 }],
    [2.5, { stepR: 0, stepL: 0, crouch: 0.04 }],
    [3.2, { stepL: 0.62, stepR: -0.12, crouch: 0.95, lift: -0.06, sway: [0, -0.26], heel: 0.7 }],
    [3.55, { stepL: 0.62, stepR: -0.12, crouch: 1, lift: -0.08, sway: [0, -0.26], heel: 0.7 }],
    [4.2, { stepL: 0, stepR: 0, crouch: 0.04, lift: 0, sway: [0, 0], heel: 0 }],
  ] },
  coachTwists: { loop: 2.8, keys: [ // the feet stay, the arms swing round like a propeller
    [0, { ...STAND, ...WIDE, width: 2.3, crouch: 0.22 }],
    [0.55, { hand: [0.45, 0.02, -0.86], elbow: [0.4, -0.9, 0], axis: [0.4, 0.3, -0.86], off: [-0.45, 0.02, 0.82], offElbow: [0, -0.9, -0.3], hip: 0.22, chest: 0.72, crouch: 0.26 }],
    [0.75, { hand: [0.4, 0.02, -0.88], off: [-0.4, 0.02, 0.84], chest: 0.76 }],
    [1.4, { ...WIDE, hip: 0, chest: 0, crouch: 0.22 }],
    [1.95, { hand: [0.45, 0.02, 0.82], elbow: [0, -0.9, -0.3], axis: [0.4, 0.3, 0.86], off: [-0.45, 0.02, -0.86], offElbow: [-0.4, -0.9, 0], hip: -0.22, chest: -0.72, crouch: 0.26 }],
    [2.15, { hand: [0.4, 0.02, 0.84], off: [-0.4, 0.02, -0.88], chest: -0.76 }],
  ] },
  coachReach: { loop: 5, keys: [ // as tall as possible, first one hand higher, then the other
    [0, { ...STAND, ...UP, width: 1.6, heel: 0.3, nod: -0.14, fwd: -0.04, crouch: 0 }],
    [1.2, { hand: [0.02, 0.99, -0.05], off: [-0.24, 0.8, -0.16], side: -0.1, heel: 1, sway: [0.03, 0] }],
    [2.5, { hand: [0.16, 0.94, -0.1], off: [-0.16, 0.94, -0.1], side: 0, heel: 0.3, sway: [0, 0] }],
    [3.7, { hand: [0.24, 0.8, -0.16], off: [-0.02, 0.99, -0.05], side: 0.1, heel: 1, sway: [-0.03, 0] }],
  ] },
  coachSide: { loop: 7, keys: [ // one hand on the hip, the other one over the head
    [0, { ...STAND, ...UP, off: [-0.02, -0.6, -0.08], offElbow: [-1, 0.05, 0.25], width: 2.3, crouch: 0.06 }],
    [1, { hand: [-0.42, 0.84, -0.12], elbow: [0.7, 0.7, 0], axis: [-0.8, 0.6, 0], side: -0.42, sway: [0.09, 0], tilt: -0.1 }],
    [2.6, { hand: [-0.46, 0.82, -0.12], side: -0.46, sway: [0.09, 0], off: [-0.02, -0.6, -0.08], offElbow: [-1, 0.05, 0.25], tilt: -0.1 }],
    [3.5, { hand: [0.02, -0.6, -0.08], elbow: [1, 0.05, 0.25], axis: [0.5, -0.3, -0.8], off: [-0.16, 0.95, -0.1], offElbow: [-0.95, 0, -0.1], side: 0, sway: [0, 0], tilt: 0 }],
    [4.5, { off: [0.42, 0.84, -0.12], offElbow: [-0.7, 0.7, 0], side: 0.42, sway: [-0.09, 0], tilt: 0.1 }],
    [6.1, { off: [0.46, 0.82, -0.12], side: 0.46, sway: [-0.09, 0], hand: [0.02, -0.6, -0.08], elbow: [1, 0.05, 0.25], axis: [0.5, -0.3, -0.8], tilt: 0.1 }],
  ] },
  coachChest: { loop: 5, keys: [ // wide open, then a big hug
    [0, { ...STAND, ...WIDE, hand: [0.92, 0.1, 0.3], off: [-0.92, 0.1, 0.3], fwd: -0.08, nod: -0.12, width: 1.8 }],
    [1.4, { hand: [0.9, 0.12, 0.34], off: [-0.9, 0.12, 0.34], fwd: -0.1, nod: -0.14 }],
    [2.5, { hand: [-0.6, -0.12, -0.42], elbow: [0.6, -0.2, -0.8], axis: [-0.7, 0.6, 0.2], off: [0.6, -0.2, -0.34], offElbow: [-0.6, -0.2, -0.8], fwd: 0.16, nod: 0.16, crouch: 0.12 }],
    [3.8, { hand: [-0.62, -0.12, -0.4], off: [0.62, -0.2, -0.32], fwd: 0.18, nod: 0.18, crouch: 0.12 }],
  ] },
  coachLeg: { loop: 10, keys: [ // one leg straight behind with its heel down, both hands on the front knee
    [0, { ...STAND, ...ON_HIPS, width: 1.5 }],
    [0.9, { stepL: 0.42, stepR: -0.36, crouch: 0.86, sway: [0, -0.08], fwd: 0.3, hand: [-0.28, -0.8, -0.34], elbow: [0.9, 0, 0.3], axis: [0.2, -0.3, -0.9], off: [0.02, -0.8, -0.34], offElbow: [-0.9, 0, 0.3] }],
    [4.2, { stepL: 0.42, stepR: -0.36, crouch: 0.94, sway: [0, -0.1], fwd: 0.32, hand: [-0.28, -0.8, -0.32], off: [0.02, -0.8, -0.32] }],
    [5, { ...ON_HIPS, stepL: 0, stepR: 0, crouch: 0.05, sway: [0, 0], fwd: 0.02 }],
    [5.9, { stepR: 0.42, stepL: -0.36, crouch: 0.86, sway: [0, -0.08], fwd: 0.3, hand: [-0.02, -0.8, -0.34], elbow: [0.9, 0, 0.3], axis: [0.2, -0.3, -0.9], off: [0.28, -0.8, -0.34], offElbow: [-0.9, 0, 0.3] }],
    [9.2, { stepR: 0.42, stepL: -0.36, crouch: 0.94, sway: [0, -0.1], fwd: 0.32, hand: [-0.02, -0.8, -0.32], off: [0.28, -0.8, -0.32] }],
  ] },
  coachBreathe: { loop: 7, keys: [ // in: the arms float up. Out: they sink again
    [0, { ...STAND, ...HANG, width: 1.6, crouch: 0.12 }],
    [1.6, { ...WIDE, crouch: 0.05 }],
    [3, { ...UP, crouch: 0, heel: 0.4, fwd: -0.05, nod: -0.14 }],
    [3.5, { ...UP, crouch: 0, heel: 0.4, fwd: -0.05, nod: -0.14 }],
    [5, { ...WIDE, hand: [0.95, -0.05, -0.1], off: [-0.95, -0.05, -0.1], crouch: 0.05, heel: 0, fwd: 0, nod: 0 }],
    [6.5, { ...HANG, crouch: 0.14, fwd: 0.05, nod: 0.08 }],
  ] },
};

addMoves(STROKES);
addMoves(FIELDING);
addMoves(GROUND_MOODS);
addMoves(COACH);

Object.assign(MOODS, { field: ['fieldReady', 'fieldLow'] });
for (const name of ['keeper', 'umpire', 'signalFour', 'signalSix', 'signalOut', 'bowler', 'appeal', 'cheerRun', 'run', 'stand', ...Object.keys(COACH)]) MOODS[name] = [name];
Object.assign(BAT_MOODS, { partner: ['partner'], batRun: ['batRun'], run: ['batRun'] });
MOODS.partner = ['stand'];
MOODS.batRun = ['run'];
