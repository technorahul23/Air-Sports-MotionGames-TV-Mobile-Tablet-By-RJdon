import { VERSION } from './config.js';
import { cleanCode } from './net.js';
import { $, show, arrowKeys, fullScreen } from './ui.js';
import { say } from './sound.js';
import { install, installButton } from './install.js';

// Each page is loaded only when chosen, so a phone that is just the camera doesn't wait for the 3D engine.
// Loading takes a moment, so a second press is ignored: two copies of a page would spoil every result.
let starting = false;
const once = (open) => async (...given) => {
  if (starting) return;
  starting = true;
  try { await open(...given); } catch (e) { starting = false; throw e; }
};
const openPhone = once(async (code) => (await import('./phone.js')).startPhone(code));

function enterCode() {
  show(`
    <form class="card enter">
      <h2>Type the code on the TV</h2>
      <input id="letters" maxlength="4" size="4" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Four letter code">
      <button class="big blue">Connect</button>
    </form>`);
  const input = $('#letters');
  input.focus();
  input.addEventListener('input', () => { input.value = cleanCode(input.value); });
  $('form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (input.value.length === 4) openPhone(input.value);
    else input.focus();
  });
}

// Full screen and sound have to start inside a press.
function newAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  const audio = Audio ? new Audio() : null;
  if (audio) audio.resume();
  return audio;
}
const openGame = (source) => once(async () => {
  const audio = newAudio();
  say(' '); // iPhones only let a page speak later if it starts inside a press
  fullScreen();
  await (await import('./game/app.js')).startGame(audio, source);
});
const openCheck = once(async () => (await import('./tv.js')).startTv(newAudio()));

function launch() {
  $('#launch').hidden = false;
  installButton($('#install'));
  $('.version').textContent = `Version ${VERSION}`;
  $('#play').focus();
  $('#play').addEventListener('click', openGame('link'));
  $('#cast').addEventListener('click', openGame('camera'));
  $('#code').addEventListener('click', enterCode);
  $('#check').addEventListener('click', () => { fullScreen(); openCheck(); });
  $('#shots').addEventListener('click', () => { say(' '); openPhone(null); });
}

if (!window.STOPPED) {
  arrowKeys();
  install(); // keeps the game on this device for the next time
  addEventListener('hashchange', () => location.reload());
  const code = cleanCode(new URLSearchParams(location.hash.slice(1)).get('join'));
  if (code.length === 4) openPhone(code);
  else if (location.hash === '#check') openCheck();
  else launch();
}
