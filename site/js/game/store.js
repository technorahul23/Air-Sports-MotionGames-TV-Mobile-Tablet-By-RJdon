// What this device remembers: settings, personal bests and the streak. Nothing here ever leaves it.
const NAME = 'airsports';
const FIRST = {
  settings: {
    sport: 'badminton', mode: 'solo', levels: ['easy', 'easy'], hands: ['right', 'right'], minutes: 10, warm: 'on', cool: 'on',
    music: 'on', voice: 'on', graphics: 'auto', skeleton: 'off', perf: 'off',
    source: '', sharp: 'off', // source: where the picture came from last time, 'link' or 'camera'. sharp: a short, fixed exposure, only when somebody wants it
  },
  // taught: the sports whose lesson or card has been shown, and 'nets' once the practice balls before a cricket match have been played.
  // For mouse and keys it's 'badminton keys' and so on: whoever tried the game with a mouse hasn't been shown how to swing.
  // lags: how late swings are, for each kind of camera, see timing.js
  best: {}, days: [], taught: [], lags: {}, minutes: 0, kcal: 0,
};
const today = () => { const d = new Date(); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000); }; // a number that goes up by one each day

function read() {
  let old = {};
  try { old = JSON.parse(localStorage.getItem(NAME)) || {}; } catch { /* first visit, or a private window */ }
  return { ...FIRST, ...old, settings: { ...FIRST.settings, ...old.settings }, best: { ...old.best }, days: Array.isArray(old.days) ? old.days : [], taught: Array.isArray(old.taught) ? old.taught : [], lags: { ...old.lags } };
}

export const store = {
  ...read(),
  save() {
    const { settings, best, days, taught, lags, minutes, kcal } = this;
    try { localStorage.setItem(NAME, JSON.stringify({ settings, best, days, taught, lags, minutes, kcal })); } catch { /* private window: play on without */ }
  },
  // True when this beats the old record. The very first game sets records without calling them new bests.
  record(name, value) {
    const old = this.best[name];
    if (!(value > (old || 0))) return false;
    this.best[name] = value;
    this.save();
    return old !== undefined;
  },
  // Counts today. Returns how many days in a row there has been a game.
  played(minutes, kcal) {
    const day = today();
    if (!this.days.includes(day)) this.days = [...this.days, day].slice(-400);
    this.minutes += minutes;
    this.kcal += kcal;
    this.save();
    return this.streak;
  },
  get streak() {
    const day = today();
    let n = 0, at = this.days.includes(day) ? day : day - 1;
    while (this.days.includes(at)) { n++; at--; }
    return n;
  },
};
