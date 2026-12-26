// The first page of a TV or laptop: the QR code is there at once, so a phone can join before anything has been pressed.
// The connection it makes is handed over to the game, so nothing has to be done twice.
import { DEV } from './config.js';
import { joinUrl } from './net.js';
import { HELP } from './ui.js';
import { LinkFeed } from './game/feed.js';
import { qrcode } from '../lib/qrcode/qrcode.js';

// A phone can only open the page behind the QR code, and its camera, when this page itself came from an https address
export const qrWorks = () => !!DEV.peerPort || (location.protocol === 'https:' && !DEV.local);
export const NEEDS_HTTPS = 'To use a phone, open the game at its https address, on this screen and on the phone. Then type this code there';

export function drawQr(canvas, url) {
  const code = qrcode(0, 'M');
  code.addData(url);
  code.make();
  const n = code.getModuleCount(), cell = 8, edge = 4, g = canvas.getContext('2d');
  canvas.width = canvas.height = (n + edge * 2) * cell;
  canvas.dataset.url = url;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (code.isDark(r, c)) g.fillRect((c + edge) * cell, (r + edge) * cell, cell, cell);
}

// root: the empty box for the code. joined(yes): a phone is there, or has gone. go(): the phone wants to begin without a press on this screen.
// Returns the live connection.
export function openLobby(root, { joined, go }) {
  root.innerHTML = '<h2></h2><div class="f-qr"><canvas></canvas><b class="f-tick" hidden><svg viewBox="0 0 24 24"><path d="M4 13l5 5L20 6" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></b></div><p class="f-code"></p><p class="f-note"></p>';
  root.hidden = false;
  const [title, box, letters, note] = root.children, [canvas, tick] = box.children, feed = new LinkFeed();
  let problem = null;
  const paint = () => {
    const here = feed.state === 'connected', qr = qrWorks() && !!feed.code;
    root.classList.toggle('ready', here);
    title.textContent = here ? 'Phone connected' : 'Scan with your phone';
    if (qr && canvas.dataset.url !== joinUrl(feed.code)) drawQr(canvas, joinUrl(feed.code));
    canvas.hidden = here || !qr;
    tick.hidden = !here;
    box.hidden = !here && !qrWorks();
    letters.textContent = here ? '' : feed.code || '····';
    letters.hidden = here;
    note.textContent = here ? 'Press OK here to begin' : problem ? HELP[problem].join('. ') : qrWorks() ? 'It becomes the camera and the remote. Next time it joins by itself' : NEEDS_HTTPS;
    joined(here);
  };
  feed.on('code', paint);
  feed.on('problem', (p) => { problem = p; paint(); });
  feed.on('state', paint);
  feed.on('hello', () => feed.send({ t: 'screen', screen: { id: 'lobby', title: 'Connected', text: 'Stand the phone facing you, straight under the TV. Then press OK once on the TV or the laptop: that turns on the sound and the full screen.', items: [{ id: 'go', label: 'Begin without sound' }] } }));
  feed.on('press', (id) => { if (id === 'go') go(); });
  paint();
  feed.start();
  return feed;
}
