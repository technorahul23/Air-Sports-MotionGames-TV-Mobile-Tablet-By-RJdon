// The phone as a remote: the TV's current screen as big thumb buttons. It gets the same screen object, without the pictures.
import { make, put, list, css, iconOf, art, hasArt } from './art.js';

const FRAME = `
  <div class="r-head"><h1></h1><p></p></div><div class="r-bar"><i></i></div>
  <ul class="f-lights r-lights"></ul><div class="r-score"></div><dl class="r-stats"></dl><div class="r-rows"></div>
  <nav class="r-cards"></nav><p class="r-hint"></p><nav class="r-items"></nav><nav class="r-main"></nav>`;
// While a match runs the phone only films. One button, so nothing can be hit by accident.
const PLAY = { id: 'play', title: 'Game on', text: 'Eyes on the big screen', items: [{ id: 'pause', label: 'Pause', main: true }] };

const button = (name, html) => () => { const b = make('button', name, null, html); b.type = 'button'; return b; };

function fill(b, q) {
  b.press = [q.id];
  put(b.querySelector('b'), q.label);
  put(b.querySelector('small'), q.sub);
  const picture = iconOf(q), box = b.querySelector('i');
  if (box && box.picture !== picture) { box.picture = picture; box.innerHTML = picture; }
}

const newButton = button('r-btn', '<i></i><span><b></b><small></small></span>');
function newCard(q) {
  const b = button(`r-card ${typeof q.art === 'string' ? q.art : ''}`, '<span><b></b><small></small></span>')();
  if (hasArt(q.art)) b.append(art(q.art));
  return b;
}

function fillRow(e, row) {
  put(e.firstChild, row.label);
  e.style.setProperty('--c', css(row.color) || '');
  list(e.lastChild, row.options, button('r-opt', '<b></b>'), (b, o) => {
    b.press = [row.id, o.id];
    b.setAttribute('aria-pressed', o.id === row.value);
    put(b.firstChild, o.label);
  });
}

function show(e, things, build, fillOne) {
  e.hidden = !things.length;
  list(e, things, build, fillOne);
}

const phones = new WeakMap(); // each page element, and where its presses go

export function remote(el, screen, onPress) {
  if (!phones.has(el)) {
    el.classList.add('remote');
    el.innerHTML = FRAME;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || !b.press) return;
      if (navigator.vibrate) navigator.vibrate(12);
      phones.get(el)(...b.press);
    });
  }
  phones.set(el, onPress);
  const s = !screen ? PLAY : screen.id === 'play' ? { ...PLAY, ...screen } : screen, items = s.items || [];
  const [head, bar, lights, score, stats, rows, cards, hint, small, main] = el.children;
  el.classList.toggle('r-playing', s.id === 'play');
  head.classList.toggle('r-large', s.id === 'place');
  bar.hidden = s.progress === undefined;
  bar.firstChild.style.transform = `scaleX(${s.ok ? s.progress : 0})`;
  put(head.children[0], s.title);
  put(head.children[1], s.text);
  head.children[1].hidden = !s.text;
  head.hidden = !s.title && !s.text;
  show(lights, s.lights || [], () => make('li', '', null, '<i></i><b></b><span></span>'), (li, q) => { li.className = q.state; put(li.children[1], { camera: 'Camera', light: 'Light', place: 'Place' }[q.id] || q.id); put(li.lastChild, q.text); });
  const words = [s.answer, s.hint].filter(Boolean).join('. ').replace(/([!?.])\./g, '$1');
  put(hint, words);
  hint.hidden = !words;
  const { a, b, names = [], colors = [], won } = s.score || {};
  show(score, s.score ? [a, b].map((points, id) => ({ id, points })) : [], () => make('div', '', null, '<span></span><b></b>'), (e, q) => {
    e.style.setProperty('--c', css(colors[q.id]) || '');
    e.className = won === 1 - q.id ? 'lost' : '';
    put(e.firstChild, names[q.id]);
    put(e.lastChild, q.points);
  });
  show(stats, (s.stats || []).map((q) => ({ id: q.label, ...q })), () => make('div', '', null, '<dt></dt><dd></dd>'), (e, q) => {
    put(e.firstChild, q.label);
    put(e.lastChild, q.value);
    e.className = q.best ? 'best' : '';
  });
  show(rows, s.rows || [], () => make('div', 'r-row', null, '<h2></h2><div></div>'), fillRow);
  show(cards, items.filter((q) => q.big), newCard, fill);
  show(small, items.filter((q) => !q.big && !q.main), newButton, fill);
  show(main, items.filter((q) => !q.big && q.main), newButton, fill);
}
