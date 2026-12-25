// The game's menus, drawn over the moving arena. Each screen is made once and then only updated.
import { make, put, hide, list, css, icon, iconOf, art, hasArt } from './art.js';

const LOGO = `<div class="m-logo"><b>Air Sports</b><em><span>TV</span></em>${icon('shuttle')}</div>`;
const FOOT = '<div class="m-foot"><nav class="m-small" data-p="items"></nav><div class="m-go"><nav data-p="main"></nav><p class="m-hold" data-p="hold"></p></div></div>';
const STEPS = ['Scan with your phone\'s camera', 'Allow the camera', 'Stand the phone facing you'];
const SAFETY = 'Empty hands. Clear 2 metres around you.';

// The frame of each screen. data-p names the parts, which PARTS below keeps up to date. An unknown screen looks like 'help'.
const LAYOUT = {
  pair: `<div class="m-intro">${LOGO}<ol class="m-steps" data-p="steps"></ol><nav class="m-small" data-p="items"></nav><nav data-p="main"></nav></div>
    <div class="m-scan"><div class="m-qr" data-p="qr"></div><div class="m-code" data-p="code"></div><p class="m-text" data-p="text"></p></div>`,
  home: `<div class="m-head">${LOGO}<p class="m-chip" data-p="text"></p></div><nav class="m-cards" data-p="cards"></nav><div class="m-under"><nav class="m-small" data-p="items"></nav><p class="m-hint" data-p="hint"></p></div>`,
  setup: `<div class="m-hero" data-p="hero"></div><div class="m-head"><h1 data-p="title"></h1><p class="m-text" data-p="text"></p></div><div class="m-rows" data-p="rows"></div>${FOOT}`,
  how: `<div class="m-hero" data-p="hero"></div><div class="m-head"><h1 data-p="title"></h1></div><ol class="m-steps" data-p="steps"></ol>${FOOT}`,
  settings: `<div class="m-head"><h1 data-p="title"></h1><p class="m-text" data-p="text"></p></div><div class="m-rows" data-p="rows"></div>${FOOT}`,
  place: `<div class="m-head"><h1 data-p="title"></h1><p class="m-safe" data-p="safety"></p></div><div class="m-live"><div class="m-frame" data-p="picture"></div><div class="m-ring" data-p="progress"></div></div><div class="m-say"><p class="m-message" data-p="text"></p><p class="m-hint" data-p="hint"></p></div><nav class="m-small" data-p="items"></nav><nav data-p="main"></nav>`,
  learn: `<div class="m-live"><div class="m-frame" data-p="picture"></div></div><p class="m-message" data-p="text"></p><nav class="m-small" data-p="items"></nav>`,
  pause: `<div class="m-sheet"><h1 data-p="title"></h1><p class="m-text" data-p="text"></p><div class="m-score" data-p="score"></div><nav data-p="main"></nav><p class="m-hold" data-p="hold"></p><nav class="m-small" data-p="items"></nav></div>`,
  results: `<div class="m-head"><h1 data-p="title"></h1><p class="m-text" data-p="text"></p></div><div class="m-final"><div class="m-score" data-p="score"></div><p class="m-streak" data-p="streak"></p></div><dl class="m-stats" data-p="stats"></dl>${FOOT}`,
  help: `<div class="m-card"><div class="m-top"><div class="m-badge" data-p="icon"></div><h1 data-p="title"></h1></div><p class="m-text" data-p="text"></p><dl class="m-stats" data-p="stats"></dl><div class="m-ask"><nav class="m-small" data-p="items"></nav><nav data-p="main"></nav></div><p class="m-hold" data-p="hold"></p></div>`,
};
const RING = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="43"/><circle class="m-arc" cx="50" cy="50" r="43" pathLength="1"/></svg>';

const words = (key, spare) => (e, s) => { const t = s[key] ?? spare; hide(e, !t); put(e, t); };

function canvas(e, c) {
  hide(e, !c);
  if (c && e.firstChild !== c) e.replaceChildren(c);
}

function newButton() {
  const b = make('button', 'm-btn', null, '<span class="m-plate"><i class="m-fill"></i></span><span class="m-icon"></span><span class="m-words"><b></b><small></small></span>');
  b.type = 'button';
  return b;
}

function fillCard(b, q) {
  b.press = [q.id];
  put(b.querySelector('b'), q.label);
  put(b.querySelector('small'), q.sub);
}

function fillButton(b, q) {
  fillCard(b, q);
  b.classList.toggle('main', !!q.main);
  const picture = iconOf(q);
  if (b.picture !== picture) { b.picture = picture; b.querySelector('.m-icon').innerHTML = picture; }
}

function newCard(q) {
  const b = make('button', `m-tile ${typeof q.art === 'string' ? q.art : ''}`, null, '<span class="m-plate"><i class="m-rays"></i><i class="m-fill"></i><i class="m-shine"></i></span><span class="m-art"></span><span class="m-words"><b></b><small></small></span>');
  b.type = 'button';
  if (typeof q.art !== 'string' || hasArt(q.art)) b.querySelector('.m-art').append(typeof q.art === 'string' ? art(q.art) : q.art);
  return b;
}

const isSwitch = (row) => row.options.length === 2 && row.options[0].id === 'on' && row.options[1].id === 'off';

function fillRow(e, row) {
  put(e.firstChild, row.label);
  e.style.setProperty('--c', css(row.color) || '');
  const box = e.lastChild;
  if (isSwitch(row)) { // one button that flips
    const b = box.firstChild || make('button', 'm-switch', box, '<span class="m-plate"></span><i></i><b></b>'), on = row.value === 'on';
    b.type = 'button';
    b.press = [row.id, on ? 'off' : 'on'];
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', row.label);
    put(b.lastChild, row.options[on ? 0 : 1].label);
    return;
  }
  list(box, row.options, () => make('button', 'm-opt', null, `<span class="m-plate"></span><i>${icon('check')}</i><b></b>`), (b, o) => {
    b.type = 'button';
    b.press = [row.id, o.id];
    b.classList.toggle('on', o.id === row.value);
    b.classList.toggle('long', o.label.length > 12);
    b.setAttribute('aria-pressed', o.id === row.value);
    put(b.lastChild, o.label);
  });
}

const items = (choose, build, fill) => (e, s) => {
  const mine = (s.items || []).filter(choose);
  hide(e, !mine.length);
  list(e, mine, build, fill);
};

const PARTS = {
  title: words('title'), text: words('text'), hint: words('hint'), hold: words('hold'), safety: words('safety', SAFETY),
  cards: items((q) => q.big, newCard, fillCard),
  main: items((q) => q.main && !q.big, newButton, fillButton),
  items: items((q) => !q.main && !q.big, newButton, fillButton),
  steps(e, s) { list(e, (s.steps || STEPS).map((label, i) => ({ id: i, label })), (q) => make('li', '', null, `<b>${q.id + 1}</b><span></span>`), (li, q) => put(li.lastChild, q.label)); },
  qr(e, s) { canvas(e, s.qr); },
  picture(e, s) { canvas(e, s.picture); },
  hero(e, s) { const name = s.art || s.id; hide(e, !hasArt(name)); if (!e.hidden && e.name !== name) { e.name = name; e.className = `m-hero ${name}`; e.replaceChildren(art(name)); } },
  icon(e, s) { const picture = icon(s.art) || icon(!s.items?.length ? 'clock' : s.stats ? 'star' : 'warn'); // no buttons means please wait
    if (e.picture !== picture) { e.picture = picture; e.innerHTML = picture; } },
  code(e, s) { const code = s.code || '····'; list(e, [0, 1, 2, 3].map((id) => ({ id })), () => make('b'), (b, q) => put(b, code[q.id])); },
  rows(e, s) { hide(e, !s.rows?.length); list(e, s.rows || [], () => make('div', 'm-row', null, '<h2></h2><div class="m-opts"></div>'), fillRow); },
  progress(e, s) {
    if (!e.firstChild) e.innerHTML = `${RING}<b></b>${icon('check')}`;
    const p = s.ok ? Math.min(1, s.progress || 0) : 0;
    e.parentNode.classList.toggle('good', !!s.ok);
    e.classList.toggle('done', p === 1);
    e.querySelector('.m-arc').style.strokeDashoffset = 1 - p;
    put(e.querySelector('b'), s.ok ? Math.max(1, Math.ceil(3 - 3 * p)) : '3');
  },
  score(e, s) {
    hide(e, !s.score);
    if (!s.score) return;
    if (!e.firstChild) e.innerHTML = `<div><span></span><b></b>${icon('crown')}</div>`.repeat(2);
    const { a, b, names = [], colors = [], won } = s.score;
    [a, b].forEach((points, i) => {
      const side = e.children[i];
      side.style.setProperty('--c', css(colors[i]) || '');
      side.className = won === i ? 'won' : won === 1 - i ? 'lost' : '';
      put(side.firstChild, names[i]);
      side.children[1].className = String(points).length > 3 ? 'long' : '';
      put(side.children[1], points);
    });
  },
  streak(e, s) {
    hide(e, !s.streak);
    if (!e.firstChild) e.innerHTML = `${icon('flame')}<b></b><span>day streak</span>`;
    put(e.children[1], s.streak);
  },
  stats(e, s) {
    hide(e, !s.stats?.length);
    e.classList.toggle('many', s.stats?.length > 6);
    list(e, (s.stats || []).map((q) => ({ id: q.label, ...q })), () => make('div', '', null, '<dt></dt><dd></dd><i>New best</i>'), (d, q) => {
      put(d.firstChild, q.label);
      put(d.children[1], q.value);
      d.classList.toggle('best', !!q.best);
    });
  },
};

const WAYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

export class Menu {
  constructor(root, onPress) {
    this.root = root;
    this.screens = new Map();
    this.now = null;
    this.held = 0;
    root.classList.add('menu');
    root.hidden = true;
    this.wipes = ['a', 'b'].map((side, i) => make('i', `m-wipe ${side}`, root).animate(
      [{ opacity: 1, transform: 'translateX(-190%) skewX(-14deg)' }, { opacity: 1, transform: 'translateX(270%) skewX(-14deg)' }], { duration: 520, delay: i * 70, easing: 'cubic-bezier(.5,0,.3,1)' }));
    for (const w of this.wipes) w.cancel();
    this.ring = make('span', 'm-hand', null, `${RING}${icon('hand')}`);

    root.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.press) onPress(...b.press); });
    root.addEventListener('mousedown', (e) => { if (!e.target.closest('button')) e.preventDefault(); }); // a press beside the buttons mustn't lose the focus
    // A moving pointer takes the focus with it, so only one thing is ever lit
    root.addEventListener('pointermove', (e) => { const b = e.pointerType === 'mouse' && (e.movementX || e.movementY) && e.target.closest('button'); if (b && b !== document.activeElement) b.focus({ preventScroll: true }); });
    root.addEventListener('keydown', (e) => this.arrow(e));
  }

  get open() { return this.now !== null; }

  show(screen) {
    const fresh = !!screen && (!this.now || this.now.id !== screen.id);
    if (fresh || !screen) this.hold(0, 0);
    if (!screen) {
      if (this.now) this.now.el.hidden = true;
      this.now = null;
      this.root.hidden = true;
      return;
    }
    if (fresh) {
      if (this.now) this.now.el.hidden = true;
      this.now = this.screens.get(screen.id) || this.build(screen.id);
    }
    const { el, parts } = this.now;
    el.style.setProperty('--win', css(screen.score?.colors?.[screen.score.won]) || '');
    for (const [name, e] of parts) PARTS[name](e, screen);
    this.root.hidden = el.hidden = false;
    const main = (screen.items || []).find((q) => q.main);
    this.now.main = main ? [...el.querySelectorAll('button')].find((b) => b.press[0] === main.id && b.press.length === 1) : null;
    // On the QR screen nothing is lit at first: one more press of OK would choose the TV's own camera, which it doesn't have
    if (screen.id !== 'pair' && (fresh || document.activeElement === document.body)) (this.now.main || el.querySelector('button'))?.focus({ preventScroll: true });
    if (fresh) for (const w of this.wipes) w.play();
  }

  build(id) {
    const el = make('section', `m-screen m-${LAYOUT[id] ? id : 'help'}`, this.root, LAYOUT[id] || LAYOUT.help);
    el.hidden = true;
    const made = { id, el, main: null, parts: [...el.querySelectorAll('[data-p]')].map((e) => [e.dataset.p, e]) };
    this.screens.set(id, made);
    return made;
  }

  hold(player, progress) {
    const p = Math.round(progress * 60) / 60, main = this.now && this.now.main;
    if (!main || (p === this.held && this.ring.parentNode === main)) return;
    this.held = p;
    if (this.ring.parentNode !== main) main.append(this.ring);
    main.style.setProperty('--who', player === 1 ? 'var(--orange)' : 'var(--blue)');
    main.classList.toggle('held', p > 0);
    main.querySelector('.m-fill').style.transform = `scaleX(${p})`;
    this.ring.querySelector('.m-arc').style.strokeDashoffset = 1 - p;
  }

  // The buttons as lines, from top to bottom. Up and down go to the next line, left and right stay inside one.
  // The general arrowKeys() in ui.js would jump over a row that has fewer choices.
  arrow(e) {
    const way = WAYS[e.key];
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    const spots = [...this.now.el.querySelectorAll('button')].filter((b) => b.offsetParent).map((b) => {
      const r = b.getBoundingClientRect();
      return { b, x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height };
    }).sort((p, q) => p.y - q.y);
    const lines = [];
    for (const s of spots) {
      const line = lines[lines.length - 1];
      if (line && s.y - line[0].y < (s.h + line[0].h) * 0.4) line.push(s);
      else lines.push([s]);
    }
    const n = lines.findIndex((line) => line.some((s) => s.b === document.activeElement));
    if (n < 0) return;
    const line = lines[n].sort((p, q) => p.x - q.x), i = line.findIndex((s) => s.b === document.activeElement);
    const there = (way[0] ? [line[i + way[0]]] : lines[n + way[1]] || []).filter(Boolean);
    const next = there.find((s) => s.b.classList.contains('main')) || there.reduce((a, s) => (Math.abs(s.x - line[i].x) < Math.abs(a.x - line[i].x) ? s : a), there[0]);
    if (next) next.b.focus({ preventScroll: true });
  }
}
