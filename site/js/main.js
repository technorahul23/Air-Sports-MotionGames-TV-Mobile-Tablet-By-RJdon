import { VERSION } from './config.js';
import { cleanCode, myTv } from './net.js';
import { $, show, arrowKeys, fullScreen, isPhone, stepIn, toFirst } from './ui.js';
import { say } from './sound.js';
import { install, installButton } from './install.js';
import { store } from './game/store.js';

// Each page is loaded only when chosen, so a phone that is just the camera doesn't wait for the 3D engine.
// Loading takes a moment, so a second press is ignored: two copies of a page would spoil every result.
let starting = false;
const once = (open) => async (...given) => {
  if (starting) return;
  starting = true;
  try { await open(...given); } catch (e) { starting = false; throw e; }
};
const openPhone = once(async (code, options) => (await import('./phone.js')).startPhone(code, options));

function enterCode() {
  if (feed) { feed.close(); feed = null; } // this device is going to be the camera of another screen, so no phone may join it
  stepIn();
  show(`
    <form class="card enter">
      <h2>Join the TV</h2>
      <p>${isPhone() ? 'Open this phone\'s camera app and point it at the square code on the TV. Or type the four letters under it.' : 'Type the four letters that the other screen shows. This device becomes its camera.'}</p>
      <input id="letters" maxlength="4" size="4" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Four letter code">
      <button class="big blue">Connect</button>
      <button type="button" id="back" class="plain">Back</button>
    </form>`);
  $('#back').addEventListener('click', toFirst);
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
let feed = null; // the connection of the first page, which the game takes over
const openGame = (source) => once(async () => {
  const audio = newAudio();
  say(' '); // iPhones only let a page speak later if it starts inside a press
  fullScreen();
  if (source !== 'link' && feed) { feed.close(); feed = null; }
  if (feed) { feed.handlers = {}; feed.send({ t: 'screen', screen: { id: 'opening', title: 'One moment', text: 'The arena opens on the big screen', items: [] } }); }
  await (await import('./game/app.js')).startGame(audio, source, feed);
});
const openCheck = once(async () => (await import('./tv.js')).startTv(newAudio()));

function launch() {
  const phone = isPhone(), alone = store.settings.source === 'camera'; // alone: the last game used this device's own camera
  document.body.classList.toggle('handheld', phone);
  $('#launch').hidden = false;
  installButton($('#install'));
  $('.version').textContent = `Version ${VERSION}`;
  $('#play').addEventListener('click', openGame('link'));
  $('#cast').addEventListener('click', openGame('camera'));
  for (const id of ['#code', '#enter']) $(id).addEventListener('click', enterCode);
  $('#check').addEventListener('click', () => { if (!starting) stepIn(); fullScreen(); openCheck(); });
  $('#shots').addEventListener('click', () => { if (!starting) stepIn(); say(' '); openPhone(null); });
  if (phone) {
    $('#cast strong').textContent = 'Play on this phone';
    $('#cast span').textContent = 'It is the screen and the camera. Good for trying it out';
    $('#code').focus();
    return;
  }
  // People who play with this device's own camera don't need the pairing server
  const withPhone = async () => {
    const { openLobby } = await import('./lobby.js');
    if (starting || !$('#launch')) return;
    $('#launch').classList.add('with-code');
    feed = openLobby($('#scan'), {
      joined: (here) => { if (!$('#play')) return; $('#play strong').textContent = here ? 'Start' : 'Play'; $('#play span').textContent = here ? 'Your phone is connected' : 'Your phone is the camera'; if (here) $('#play').focus(); },
      go: openGame('link'),
    });
  };
  if (alone) {
    $('#launch nav').prepend($('#cast'));
    $('#cast').classList.add('blue');
    $('#play').classList.remove('blue');
    $('.more').insertAdjacentHTML('afterbegin', '<button id="usephone" class="plain">Use a phone as the camera</button>');
    $('#usephone').addEventListener('click', () => { $('#usephone').remove(); withPhone(); $('#play').focus(); });
  } else withPhone();
  $(alone ? '#cast' : '#play').focus();
}

if (!window.STOPPED) {
  arrowKeys();
  install(); // keeps the game on this device for the next time
  addEventListener('hashchange', () => location.reload());
  const code = cleanCode(new URLSearchParams(location.hash.slice(1)).get('join'));
  if (code.length === 4) openPhone(code, { patient: code === myTv.code });
  else if (location.hash === '#check') openCheck();
  else if (isPhone() && myTv.code.length === 4) openPhone(myTv.code, { patient: true }); // it knows its TV, so there is nothing to choose
  else launch();
}
