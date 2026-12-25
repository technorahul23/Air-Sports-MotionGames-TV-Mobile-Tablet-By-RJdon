// Everything drawn over a match: score, rally, shouts, prompts, timing, cricket panel.
// All elements and their animations are made once. A call with the same value as last time does nothing.
import { BONES } from '../body.js';
import { make, put, hide, css, icon } from './art.js';

const SIDE = `
  <p class="h-tag"></p>
  <div class="h-rally"><b></b><span>Rally</span></div>
  <div class="h-call"><b></b><span></span></div>
  <b class="h-count"></b>
  <div class="h-low">
    <div class="h-time"><b></b><div><i></i></div><span>Early</span><span>Late</span></div>
    <p class="h-prompt"></p>
    <canvas class="h-body" width="240" height="180" hidden></canvas>
  </div>`;
const BALLS = 10; // an over with a few wides still fits

const SLAM = [
  { opacity: 0, transform: 'translateX(-24%) scale(2.3)', easing: 'cubic-bezier(.2,.8,.3,1)' },
  { opacity: 1, transform: 'scale(.94)', offset: 0.11 },
  { opacity: 1, transform: 'scale(1)', offset: 0.18 },
  { opacity: 1, transform: 'scale(1.03)', offset: 0.82, easing: 'ease-in' },
  { opacity: 0, transform: 'translateX(16%) scale(1.08)' },
];
const POP = [{ transform: 'scale(1.7)' }, { transform: 'scale(.92)', offset: 0.55 }, { transform: 'scale(1)' }];
const COUNT = [{ opacity: 0, transform: 'scale(2.6)' }, { opacity: 1, transform: 'scale(1)', offset: 0.18 }, { opacity: 1, transform: 'scale(.94)', offset: 0.75 }, { opacity: 0, transform: 'scale(.6)' }];
const SHOW = [{ opacity: 0, transform: 'translateY(40%)' }, { opacity: 1, transform: 'none', offset: 0.1 }, { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: 'none' }];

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
// Long words get smaller letters. The style sheet turns the number of letters into a size.
function fit(e, text) {
  if (e.shown === text) return;
  put(e, text);
  e.style.setProperty('--n', text.length);
}

class Side {
  constructor(root, name) {
    this.el = make('div', `h-view ${name}`, root, SIDE);
    const [tag, rally, call, count, low] = this.el.children;
    const [time, prompt, body] = low.children;
    Object.assign(this, { tag, rally, call, count, time, prompt, body, marker: time.querySelector('i'), pen: body.getContext('2d') });
    this.slam = moves(call, SLAM, 1080);
    this.pop = moves(rally.firstChild, POP, 260);
    this.beat = moves(count, COUNT, 950);
    this.meter = moves(time, SHOW, 1000);
  }
}

export class Hud {
  constructor(root) {
    root.classList.add('hud');
    this.root = root;
    this.line = make('i', 'h-line', root); // between the two halves
    this.bar = make('div', 'h-bar', root, '<div><i></i><span></span><b></b></div><div><b></b><span></span><i></i></div>');
    this.teams = [...this.bar.children].map((e) => ({ e, name: e.querySelector('span'), points: e.querySelector('b'), pop: moves(e.querySelector('b'), POP, 320) }));
    for (const t of this.teams) t.e.querySelector('i').innerHTML = icon('shuttle');
    this.cards = make('div', 'h-cricket', root, `<div class="h-side"><span></span></div><div class="h-runs"><b></b></div><div class="h-over"><span>Overs</span><b></b></div><div class="h-balls">${'<i hidden></i>'.repeat(BALLS)}</div><div class="h-need"><b></b></div>`);
    const q = (s) => this.cards.querySelector(s);
    this.innings = { name: q('.h-side span'), runs: q('.h-runs b'), over: q('.h-over b'), balls: [...q('.h-balls').children], need: q('.h-need b'), pop: moves(q('.h-runs b'), POP, 320) };
    const [whole, left, right] = ['whole', 'left', 'right'].map((name) => new Side(root, name));
    this.all = [whole, left, right];
    this.sides = [[left], [right]];
    this.middle = { false: [whole], true: [left, right] }; // where something for everyone goes: once, or once in each half
    this.strip = make('div', 'h-burn', root, `<div>${icon('clock')}<b></b></div><div>${icon('flame')}<b></b><span>kcal est.</span></div><p></p>`);
    hide(this.strip, true);
    this.bars = make('div', 'h-replay', root, `<i></i><i></i><p>${icon('play')}<b>Replay</b></p>`);
    this.note = make('p', 'h-toast', make('div', 'hud h-above', root.parentNode)); // outside, because menus hide the rest
    this.rise = moves(this.note, SHOW, 3600);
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
    this.teams.forEach((t, i) => { fit(t.name, names[i] || ''); t.shown = null; });
    this.runs = null;
    this.rallies = -1;
    this.score(0, 0, 0, null);
    this.rally(0);
    this.prompt(null);
    this.count(null);
    this.body(null);
    this.replay(false);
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
    const text = note || this.goal;
    for (const s of this.all) {
      put(s.tag, text);
      hide(s.tag, !text);
      setClass(s.tag, note ? 'h-tag hot' : 'h-tag');
    }
  }

  rally(n) {
    if (n === this.rallies) return;
    const up = n > this.rallies;
    this.rallies = n;
    for (const s of this.middle[this.split]) {
      if (n > 2) put(s.rally.firstChild, n);
      setClass(s.rally, `h-rally${n > 2 ? ' on' : ''} heat${Math.min(4, Math.floor(n / 5))}`);
      if (up && n > 2) play(s.pop);
    }
  }

  prompt(text, side = null) {
    for (const s of text || side !== null ? this.at(side) : this.all) { // nothing for nobody: clear them all
      if (s.prompt.shown === (text || '')) continue;
      put(s.prompt, text);
      hide(s.prompt, !text);
    }
  }

  call(text, { side = null, kind = 'info', sub = '', team = side } = {}) {
    for (const s of this.at(side)) {
      fit(s.call.firstChild, text);
      put(s.call.lastChild, sub);
      hide(s.call.lastChild, !sub);
      setClass(s.call, `h-call ${kind} ${team === 1 ? 'b' : 'a'}`);
      play(s.slam);
    }
  }

  count(n) {
    if (n === this.counted) return;
    this.counted = n;
    if (n === null) { for (const s of this.all) s.beat.cancel(); return; }
    for (const s of this.middle[this.split]) {
      put(s.count, n > 0 ? n : 'GO!');
      setClass(s.count, n > 0 ? 'h-count' : 'h-count go');
      play(s.beat);
    }
  }

  timing(error, grade, side = null) {
    for (const s of this.at(side)) {
      s.marker.style.transform = `translateX(${Math.max(-1, Math.min(1, error)) * 21}em) skewX(9deg)`;
      put(s.time.firstChild, grade);
      setClass(s.time, `h-time ${grade}`);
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
    hide(c.need.parentNode, !text);
  }

  toast(text) {
    put(this.note, text);
    if (text) play(this.rise);
    else this.rise.cancel();
  }

  perf(text) {
    put(this.panel, text);
    hide(this.panel, !text);
  }

  replay(on) { this.root.classList.toggle('replay', !!on); }

  show(on) { this.root.hidden = !on; }

  at(side) { return side === null ? this.middle[this.split] : this.sides[side]; }

  // The player as the camera sees them, mirrored. points: 13 of { x, y, ok }, as in body.js.
  body(points, side = null) {
    for (const s of points || side !== null ? this.at(side) : this.all) {
      hide(s.body, !points);
      if (!points) continue;
      const g = s.pen;
      g.clearRect(0, 0, 240, 180);
      g.lineCap = 'round';
      for (let layer = 0; layer < 2; layer++) {
        g.strokeStyle = g.fillStyle = layer ? '#ffffff' : side === 1 ? '#ff8a1f' : '#2aa8ff';
        g.lineWidth = layer ? 4 : 12;
        g.beginPath();
        for (let i = 0; i < BONES.length; i++) {
          const a = points[BONES[i][0]], b = points[BONES[i][1]];
          if (!a.ok || !b.ok) continue;
          g.moveTo(120 - a.x * 180, 90 + a.y * 180);
          g.lineTo(120 - b.x * 180, 90 + b.y * 180);
        }
        g.stroke();
        if (!points[0].ok) continue;
        g.beginPath();
        g.arc(120 - points[0].x * 180, 88 + points[0].y * 180, layer ? 6 : 11, 0, 7);
        g.fill();
      }
    }
  }
}
