// Everything drawn over a match: score, rally, shot names, step arrows, prompts, timing, the cricket strip and the exercise card.
// All elements and their animations are made once. A call with the same value as last time does nothing.
// The middle of the screen belongs to the shuttle and the ball: words live at the edges. Only the 3-2-1 count and big titles go there.
import { BONES } from '../body.js';
import { make, put, hide, css, icon } from './art.js';

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M1 12L12.5 2.5v6H23v7H12.5v6z" fill="currentColor"/></svg>'; // points left, the style sheet turns it
const STEP = { left: 'Step left', right: 'Step right', forward: 'Step forward', back: 'Step back' };
const SIDE = `
  <div class="h-edge">
    <div class="h-rally"><b></b><span>Rally</span></div>
    <p class="h-ball" hidden></p>
    <div class="h-call"><b></b><span></span></div>
    <div class="h-time"><b></b><div><i></i></div><span>Early</span><span>Late</span></div>
  </div>
  <div class="h-step" hidden>${ARROW}<b></b></div>
  <div class="h-call big"><b></b><span></span></div>
  <div class="h-count"><b></b></div>
  <div class="h-low"><p class="h-prompt" hidden></p><div class="h-step" hidden>${ARROW}<b></b></div></div>
  <canvas class="h-body" width="240" height="180" hidden></canvas>`;
const BALLS = 10; // an over with a few wides still fits

// Words slide in from their own edge, stay long enough to read, and fade. Only transform and opacity move.
const slide = (from) => [
  { opacity: 0, transform: `translateX(${from * 14}%)`, easing: 'cubic-bezier(.1,.8,.2,1)' },
  { opacity: 1, transform: 'none', offset: 0.1 },
  { opacity: 1, transform: 'none', offset: 0.87 },
  { opacity: 0, transform: 'none' },
];
const TITLE = [
  { opacity: 0, transform: 'translateY(14%)', easing: 'cubic-bezier(.1,.8,.2,1)' },
  { opacity: 1, transform: 'none', offset: 0.09 },
  { opacity: 1, transform: 'none', offset: 0.91 },
  { opacity: 0, transform: 'none' },
];
const POP = [{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }];
const COUNT = [{ opacity: 0, transform: 'scale(1.25)' }, { opacity: 1, transform: 'scale(1)', offset: 0.14 }, { opacity: 1, transform: 'scale(1)', offset: 0.82 }, { opacity: 0, transform: 'scale(.96)' }];
const SHOW = [{ opacity: 0 }, { opacity: 1, offset: 0.05 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }];

// An animation that is made once and can be played again and again without measuring the page
function moves(e, frames, duration) {
  const a = e.animate(frames, { duration, easing: 'linear' });
  a.cancel();
  return a;
}
const play = (a) => { a.cancel(); a.play(); };

function setClass(e, name) {
  if (e.kind === name) return;
  e.kind = name;
  e.className = name;
}
// Words that are too long for one line of big letters are divided into two lines of about the same length, at a space or after a hyphen.
// The style sheet turns the letters of the longer line into a size and a width.
function fit(e, text, room) {
  const words = text ?? '';
  if (e.shown === words) return;
  put(e, words);
  const all = String(words), n = all.length;
  let most = n;
  if (n > room) for (let i = 1; i < n - 1; i++) if (all[i] === ' ' || all[i] === '-') most = Math.min(most, Math.max(all[i] === '-' ? i + 1 : i, n - i - 1));
  e.style.setProperty('--n', Math.max(3, most));
}

class Side {
  constructor(root, name) {
    this.el = make('div', `h-view ${name}`, root, SIDE);
    const [edge, stepEdge, title, count, low, body] = this.el.children, [rally, ball, call, time] = edge.children, [prompt, stepLow] = low.children;
    Object.assign(this, { rally, ball, call, title, count, time, prompt, body, steps: [stepEdge, stepLow], way: '', marker: time.querySelector('i'), pen: body.getContext('2d') });
    this.slide = moves(call, slide(name === 'right' ? 1 : -1), 1350);
    this.rise = moves(title, TITLE, 2400);
    this.pop = moves(rally.firstChild, POP, 220);
    this.beat = moves(count, COUNT, 950);
    this.meter = moves(time, SHOW, 1350);
  }
}

export class Hud {
  constructor(root) {
    root.classList.add('hud');
    this.root = root;
    this.line = make('i', 'h-line', root); // between the two halves
    this.bar = make('div', 'h-bar', root, '<div><i></i><span></span><em><b></b></em></div><div><em><b></b></em><span></span><i></i></div><p class="h-tag" hidden></p>');
    this.tab = this.bar.lastChild;
    this.teams = [...this.bar.children].slice(0, 2).map((e) => ({ e, name: e.querySelector('span'), points: e.querySelector('b'), pop: moves(e.querySelector('b'), POP, 260) }));
    for (const t of this.teams) t.e.querySelector('i').innerHTML = icon('shuttle');
    this.cards = make('div', 'h-cricket', root, `<div class="h-side"><span></span></div><div class="h-runs"><b></b></div><div class="h-over"><span>Overs</span><b></b></div><div class="h-balls">${'<i hidden></i>'.repeat(BALLS)}</div><p class="h-need"></p>`);
    const q = (s) => this.cards.querySelector(s);
    this.innings = { name: q('.h-side span'), runs: q('.h-runs b'), over: q('.h-over b'), balls: [...q('.h-balls').children], need: q('.h-need'), pop: moves(q('.h-runs b'), POP, 260) };
    const [whole, left, right] = ['whole', 'left', 'right'].map((name) => new Side(root, name));
    this.all = [whole, left, right];
    this.sides = [[left], [right]];
    this.middle = { false: [whole], true: [left, right] }; // where something for everyone goes: once, or once in each half
    this.strip = make('div', 'h-burn', root, `<div>${icon('clock')}<b></b></div><div>${icon('flame')}<b></b><span>kcal est.</span></div><p></p>`);
    hide(this.strip, true);
    this.lesson = make('div', 'h-coach', root, '<div class="h-exercise"><b></b><p><b></b><span>seconds</span></p></div><div class="h-reps"><b></b><span></span></div><div class="h-last"><p class="h-tip"></p></div>');
    const [exercise, reps, last] = this.lesson.children, tip = last.firstChild;
    this.card = { name: exercise.firstChild, seconds: exercise.lastChild.firstChild, count: reps.firstChild, goal: reps.lastChild, tip, pop: moves(reps.firstChild, POP, 260), shown: null };
    hide(this.lesson, true);
    this.bars = make('div', 'h-replay', root, `<i></i><i></i><p>${icon('play')}<b>Replay</b></p>`);
    this.note = make('p', 'h-toast', make('div', 'hud h-above', root.parentNode)); // outside, because menus hide the rest
    this.come = moves(this.note, slide(1), 3600);
    this.panel = make('pre', 'h-perf', root);
    hide(this.panel, true);
    this.setup({});
  }

  setup({ sport = 'badminton', split = false, names = ['', ''], colors = ['#2aa8ff', '#ff8a1f'], to = 11, workout = false }) {
    this.split = !!split;
    this.goal = to ? `First to ${to}` : '';
    this.root.classList.toggle('split', this.split);
    this.root.classList.toggle('cricket', sport === 'cricket');
    this.root.classList.toggle('workout', !!workout);
    hide(this.strip, !workout);
    this.root.style.setProperty('--a', css(colors[0]));
    this.root.style.setProperty('--b', css(colors[1]));
    this.tones = [css(colors[0]), css(colors[1])];
    this.teams.forEach((t, i) => { put(t.name, names[i] || ''); t.shown = null; });
    this.runs = null;
    this.rallies = -1;
    this.score(0, 0, 0, null);
    this.rally(0);
    this.prompt(null);
    this.step(null);
    this.tag('');
    this.coach(null);
    this.count(null);
    this.body(null);
    this.replay(false);
    for (const s of this.all) { s.slide.cancel(); s.rise.cancel(); s.meter.cancel(); } // nothing left over from the last match
  }

  score(a, b, serving, note) {
    for (let i = 0; i < 2; i++) {
      const t = this.teams[i], points = i ? b : a;
      if (t.shown !== points) {
        if (t.shown !== null) play(t.pop);
        t.shown = points;
        put(t.points, points);
      }
      setClass(t.e, serving === i ? 'serving' : '');
    }
    const text = note || (a + b < 3 ? this.goal : ''); // how long the match is matters only at the start
    put(this.tab, text);
    hide(this.tab, !text);
    setClass(this.tab, note ? 'h-tag hot' : 'h-tag');
  }

  rally(n) {
    if (n === this.rallies) return;
    const up = n > this.rallies;
    this.rallies = n;
    for (const s of this.middle[this.split]) {
      if (n > 2) put(s.rally.firstChild, n);
      setClass(s.rally, `h-rally${n > 2 ? ' on' : ''}${n > 9 ? ' long' : ''}`);
      if (up && n > 2) play(s.pop);
    }
  }

  prompt(text, side = null) {
    for (const s of text || side !== null ? this.at(side) : this.all) { // nothing for nobody: clear them all
      if (s.prompt.shown === (text || '')) continue;
      put(s.prompt, text);
      hide(s.prompt, !text);
      setClass(s.prompt, /^RUN\b/.test(text) ? 'h-prompt go' : /^(STAY|STOP|WAIT)\b/.test(text) ? 'h-prompt stay' : 'h-prompt');
    }
  }

  // Where to step, for as long as it's needed: 'left', 'right', 'forward' (to the net), 'back', or null
  step(way, side = null) {
    for (const s of way || side !== null ? this.at(side) : this.all) {
      if (s.way === (way || '')) continue;
      s.way = way || '';
      const low = way === 'forward'; // the mark for a step back lies on the floor at the bottom, so its words stay away from there
      s.steps.forEach((e, i) => {
        const on = !!way && low === (i === 1);
        if (on) { setClass(e, `h-step ${way}`); put(e.lastChild, STEP[way]); }
        hide(e, !on);
      });
    }
  }

  // The kind of ball that is coming
  tag(text) {
    for (const s of text ? this.middle[this.split] : this.all) { put(s.ball, text || ''); hide(s.ball, !text); }
  }

  // A few words at the edge. big: a title across the lower part, under the winner's face, only for when nothing is in the air.
  call(text, { side = null, kind = 'info', sub = '', team = side, big = false } = {}) {
    for (const s of this.at(side)) {
      const e = big ? s.title : s.call;
      fit(e.firstChild, text, big ? 99 : this.split ? 6 : 11);
      put(e.lastChild, sub);
      hide(e.lastChild, !sub);
      setClass(e, `h-call${big ? ' big' : ''} ${kind} ${team === 1 ? 'b' : 'a'}`);
      play(big ? s.rise : s.slide);
      if (big) { s.slide.cancel(); s.meter.cancel(); }
    }
  }

  count(n) {
    if (n === this.counted) return;
    this.counted = n;
    if (n === null) { for (const s of this.all) s.beat.cancel(); return; }
    for (const s of this.middle[this.split]) {
      put(s.count.firstChild, n > 0 ? n : 'GO');
      setClass(s.count, n > 0 ? 'h-count' : 'h-count go');
      s.rise.cancel(); // a title would stand behind the number
      play(s.beat);
    }
  }

  // error: -1 (far too early) to 1 (far too late). grade: the word over the bar
  timing(error, grade, side = null) {
    const e = Math.max(-1, Math.min(1, error)) || 0, word = String(grade).toLowerCase(), kind = /perfect/.test(word) ? 'perfect' : /good/.test(word) ? 'good' : /early/.test(word) ? 'early' : /late/.test(word) ? 'late' : 'miss';
    for (const s of this.at(side)) {
      s.marker.style.transform = `translateX(calc(var(--half) * ${e.toFixed(3)}))`; // the style sheet knows how wide the bar is
      put(s.time.firstChild, grade);
      setClass(s.time, `h-time ${kind}`);
      play(s.meter);
    }
  }

  // time: seconds, or words that are shown as they are
  burn({ time, kcal, note }) {
    const [clock, flame, words] = this.strip.children;
    const s = Math.floor(time);
    if (s !== this.second || s !== s) {
      this.second = s;
      put(clock.lastChild, s === s ? `${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60}` : time);
    }
    put(flame.children[1], Math.round(kcal));
    put(words, note);
    hide(words, !note);
  }

  // An exercise: { name, seconds, count (null when it can't be counted), goal, tip, note }. note: what is missing, said instead of the tip. null when it's over.
  coach(card) {
    const on = !!card, c = this.card;
    if (on === this.lesson.hidden) { hide(this.lesson, !on); this.root.classList.toggle('coached', on); c.shown = null; }
    if (!on) return;
    const { name = '', seconds, count = null, goal, tip = '', note = '' } = card, reps = count === null ? '–' : Math.floor(count);
    if (c.name.shown !== name) { fit(c.name, name, 8); c.shown = null; }
    put(c.seconds, Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : '');
    if (c.shown !== reps) {
      if (c.shown !== null && reps > c.shown) play(c.pop);
      c.shown = reps;
      put(c.count, reps);
      setClass(c.count.parentNode, count === null ? 'h-reps none' : reps > 99 ? 'h-reps long' : 'h-reps');
    }
    const aim = goal === undefined || goal === null || goal === '' ? '' : Number.isFinite(goal) ? `of ${goal}` : goal;
    put(c.goal, aim);
    hide(c.goal, !aim);
    hide(c.count.parentNode, count === null && !aim); // a rest has nothing to count
    const words = note || tip;
    put(c.tip, words);
    hide(c.tip, !words);
    setClass(c.tip, note ? 'h-tip hot' : 'h-tip');
  }

  cricket({ runs = 0, wickets = 0, over = '0.0', balls = [], need, target, name }) {
    const c = this.innings, total = `${runs}/${wickets}`;
    if (this.runs !== total) {
      if (this.runs !== null) play(c.pop);
      this.runs = total;
      put(c.runs, total);
    }
    put(c.name, name);
    put(c.over, over);
    const from = Math.max(0, balls.length - BALLS), room = Math.max(6, balls.length);
    c.balls.forEach((dot, i) => {
      const ball = balls[from + i];
      hide(dot, i >= room);
      put(dot, ball === undefined || ball === 0 || ball === '0' || ball === '.' ? '' : ball);
      setClass(dot, ball === undefined ? '' : /^w$/i.test(ball) ? 'out' : ball >= 6 ? 'six' : ball >= 4 ? 'four' : ball > 0 ? 'run' : isNaN(ball) && ball !== '.' ? 'extra' : 'none');
    });
    const text = need || (target ? `Target ${target}` : '');
    put(c.need, text);
    hide(c.need, !text);
  }

  toast(text) {
    put(this.note, text);
    if (text) play(this.come);
    else this.come.cancel();
  }

  perf(text) {
    put(this.panel, text);
    hide(this.panel, !text);
  }

  replay(on) { this.root.classList.toggle('replay', !!on); }

  show(on) { this.root.hidden = !on; }

  at(side) { return side === null || !this.split ? this.middle[this.split] : this.sides[side]; }

  // The player as the camera sees them, mirrored. points: 13 of { x, y, ok }, as in body.js.
  body(points, side = null) {
    if (this.seen !== !!points) { this.seen = !!points; this.root.classList.toggle('seen', this.seen); } // the speed numbers make room
    for (const s of points || side !== null ? this.at(side) : this.all) {
      hide(s.body, !points);
      if (!points) continue;
      const g = s.pen;
      g.clearRect(0, 0, 240, 180);
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = 7;
      g.strokeStyle = g.fillStyle = this.tones[side === 1 ? 1 : 0];
      g.beginPath();
      for (let i = 0; i < BONES.length; i++) {
        const a = points[BONES[i][0]], b = points[BONES[i][1]];
        if (!a.ok || !b.ok) continue;
        g.moveTo(120 - a.x * 135, 90 + a.y * 135);
        g.lineTo(120 - b.x * 135, 90 + b.y * 135);
      }
      g.stroke();
      if (!points[0].ok) continue;
      g.beginPath();
      g.arc(120 - points[0].x * 135, 88 + points[0].y * 135, 8, 0, 7);
      g.fill();
    }
  }
}
