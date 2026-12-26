// Small helpers shared by the TV and phone pages.
export const $ = (selector, root = document) => root.querySelector(selector);

export function show(html) {
  $('#app').innerHTML = html;
  return $('#app');
}

// A phone or tablet in somebody's hand. Not a TV: those say Android too, but have no touch screen and never say Mobile
export function isPhone() {
  const { userAgent: agent, maxTouchPoints: touch } = navigator;
  return touch > 0 && (/Android.*Mobile|iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touch > 1)); // an iPad calls itself a Mac
}

// Remote control: arrow keys jump to the nearest button that way, OK presses it. A mouse pointer just works.
export function arrowKeys() {
  const ways = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
  addEventListener('keydown', (e) => {
    const way = ways[e.key];
    if (!way || e.target.tagName === 'INPUT') return;
    const buttons = [...document.querySelectorAll('button:not([disabled])')].filter((b) => b.offsetParent);
    if (!buttons.length) return;
    e.preventDefault();
    const here = document.activeElement;
    if (!buttons.includes(here)) { buttons[0].focus(); return; }
    const a = here.getBoundingClientRect();
    let best = null, bestScore = Infinity;
    for (const b of buttons) {
      const r = b.getBoundingClientRect();
      const dx = r.x + r.width / 2 - a.x - a.width / 2, dy = r.y + r.height / 2 - a.y - a.height / 2;
      const along = dx * way[0] + dy * way[1];
      if (b === here || along <= 1) continue;
      const score = along + 3 * Math.abs(dx * way[1] + dy * way[0]);
      if (score < bestScore) { best = b; bestScore = score; }
    }
    if (best) best.focus();
  });
}

// A page that takes the place of the first one gets a step of its own in the browser's history. So the Back button of the phone or the
// remote leads to the first page again, and not out of the site. toFirst() is the same for a button on the page
export function stepIn() {
  history.pushState({ inside: true }, '');
  addEventListener('popstate', () => location.reload());
}
export function toFirst() {
  if (history.state?.inside) history.back(); else if (location.hash) location.hash = ''; else location.reload(); // main.js reloads the page when the address changes
}

// Browsers allow this only right after a press.
export async function fullScreen() {
  const el = document.documentElement;
  try {
    await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen());
  } catch { /* some TV browsers refuse, and the page works without it */ }
}

// Returns whether the screen is being kept awake. Asks again whenever the page comes back.
let lock = null;
export async function keepAwake() {
  if (!navigator.wakeLock) return false;
  try { lock = await navigator.wakeLock.request('screen'); return true; } catch { return false; }
}
document.addEventListener('visibilitychange', () => {
  if (lock && !document.hidden) navigator.wakeLock.request('screen').then((l) => { lock = l; }, () => {});
});

// Plain-English help. Each entry is a title, then what to do.
export const HELP = {
  https: ['This page needs https', 'The camera only works when the address starts with https://. Check the address and open it again.'],
  blocked: ['The camera is blocked', 'Tap the icon to the left of the web address, open Permissions, turn on Camera, then try again.'],
  systemCamera: ['The camera is turned off for this browser', 'On Windows, open Settings, Privacy & security, Camera, and turn on "Let desktop apps access your camera". On a phone, open Settings, Apps, this browser, Permissions, and allow Camera. Then try again.'],
  busyCamera: ['The camera is busy', 'Another app is using it. Close other camera or video call apps, then try again.'],
  tracker: ['Body tracking could not start', 'Check the internet, then reload this page.'],
  noCamera: ['No camera found', 'This browser can\'t see a camera. If you opened this inside another app, open it in Chrome instead (Safari on iPhone).'],
  nocode: ['No TV is showing that code', 'Open the game on the TV first. Then check the four letters under the square code.'],
  busy: ['The TV is paired with another phone', 'Close the game on the other phone, wait 10 seconds, then try again.'],
  laptop: ['Laptop as the camera', 'Put it straight under the TV, at chest height, 2 to 2.5 metres from you. Plug in the charger, and choose "Best performance" in the Windows power settings. Put a lamp in front of you, not behind you. In the Windows camera settings, turn background effects and automatic framing off. Turn on Game mode on the TV.'],
  timeout: ['Can\'t reach the TV', 'Put the phone and TV on the same Wi-Fi, not a guest network, and turn off any VPN. Then try again.'],
  server: ['Can\'t reach the pairing service', 'Check that this device is online. It keeps trying by itself.'],
};
