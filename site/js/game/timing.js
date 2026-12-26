// How late a person's swings are, for both sports, so that the timing ring can close that much earlier. Then someone who swings
// with the ring meets the shuttle or the ball on time, although the camera, the tracker and the TV all take their share.
// All in seconds of match time.
const MOST = 0.15;  // of someone's lag, this much closes the ring earlier: a slow screen, but not a habit
const USUAL = 0.07; // how late a swing exactly with the ring looks on a usual screen
const LATE = 0.1;   // more than that isn't the screen alone any more, but someone who needs longer or doesn't look at the ring
const CALM = 0.75;  // seconds from the rival's hit to the closing ring that are enough for everyone. After less, a late swing says nothing about the screen
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export class Timing {
  // wait: how long after it was made a swing is known here. lag: how long after the ring this person usually swings, screen delay included.
  // base: the part of the lag that the screen adds. Only this moves the ring, and only this is kept for the next match, where someone else may play
  constructor({ wait = 0.1, lag = USUAL } = {}) { this.wait = wait; this.lag = lag; this.base = clamp(lag, 0, MOST); this.heard = this.judged = this.calm = 0; }

  // A swing has arrived, this long after it was made. Practice swings teach it too
  hear(age) { this.wait += (this.heard++ < 3 ? 0.5 : 0.15) * (clamp(age, 0, 0.35) - this.wait); }

  // How long before the real moment the ring must close. flight: seconds the shuttle or ball takes. ready: a little more, to show the start of the stroke.
  // Someone who watches the ball and not the ring, or who needs longer, always swings later than the ring: the limit on base keeps the ring from running away from them
  lead(flight, ready = 0.03) { return Math.min(0.4 * flight, clamp(this.wait + this.base + ready, 0.06, 0.38)); }

  // How wrong a swing was, in seconds. late: its time after the ring closed, below 0 when it came before.
  // Whoever is usually later than LATE may be on time for once: from the closing ring to their own usual moment everything is right, or they would learn to wait
  error(late) { return late > this.lag ? late - this.lag : Math.min(0, late - Math.min(this.lag, Math.max(USUAL, 2 * LATE - this.lag))); }

  // Quick at first, then slowly. time: seconds from the rival's hit to the closing ring
  learn(late, time = CALM) {
    const n = this.judged++, first = n < 6, share = (k) => (k < 3 ? 0.5 : k < 6 ? 0.35 : 0.12);
    this.lag = clamp(this.lag + share(n) * clamp(late - this.lag, first ? -0.2 : -0.08, first ? 0.2 : 0.08), -0.05, 0.45);
    if (time >= CALM) this.base += share(this.calm++) * (clamp(late, 0, MOST) - this.base);
  }

  // What to remember for the next match with the same kind of camera. A habit is not in it, because the next one may be somebody else
  get saved() { return { wait: clamp(this.wait, 0, 0.35), lag: this.base }; }
}
