// Pairing and messages between the TV and the phone, over PeerJS.
import { DEV, VERSION } from './config.js';
import { median } from './check.js';
import { DOT, PING, PONG, POSE, packDot, packPing, packPose, unpack, isNewer, asBuffer } from './packets.js';

const PREFIX = 'airsportstv-';
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so a code never spells a word
const SILENCE = 3000; // ms without a message before the link counts as lost
const now = () => performance.now();
const pick = (n, from) => Array.from(crypto.getRandomValues(new Uint32Array(n)), (r) => from[r % from.length]).join('');

export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
export const joinUrl = (code) => `${location.origin}${location.pathname}${DEV.peerPort ? location.search : ''}#join=${code}`;

function loadPeer() {
  if (window.Peer) return Promise.resolve(window.Peer);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = new URL('../lib/peerjs/peerjs.min.js', import.meta.url).href;
    s.onload = () => resolve(window.Peer);
    s.onerror = () => reject(new Error('PeerJS did not load'));
    document.head.append(s);
  });
}

// On the real site PeerJS uses its own public servers. Tests use one on this computer.
const peerOptions = () => (DEV.peerPort
  ? { host: location.hostname, port: DEV.peerPort, path: '/', secure: false, config: { iceServers: [] } }
  : {});

export class Emitter {
  constructor() { this.handlers = {}; }
  on(name, fn) { (this.handlers[name] ??= []).push(fn); return this; }
  emit(name, ...args) { for (const fn of this.handlers[name] || []) fn(...args); }
}

// Shared by both ends: keeps one Peer registered with the pairing server.
class Link extends Emitter {
  constructor() { super(); this.state = 'starting'; this.events = null; this.pose = null; this.heard = 0; this.backoff = 1000; }

  setState(state, detail) {
    if (this.state === state && !detail) return;
    this.state = state;
    this.emit('state', state, detail);
  }

  async start() {
    try { this.Peer = await loadPeer(); } catch { this.emit('problem', 'server'); return; }
    this.register();
    this.timer = setInterval(() => this.tick(), 500);
  }

  // For good, when another camera is chosen
  close() {
    clearInterval(this.timer);
    this.handlers = {};
    this.drop();
    const { peer } = this;
    this.peer = null;
    if (peer) peer.destroy();
  }

  register() {
    const peer = new this.Peer(this.makeId(), peerOptions());
    this.peer = peer;
    const slow = setTimeout(() => { if (!peer.open) this.emit('problem', 'server'); }, 10000);
    peer.on('open', () => { clearTimeout(slow); this.backoff = 1000; this.emit('problem', null); this.registered(); });
    peer.on('error', (e) => {
      if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) this.emit('problem', 'server');
      this.peerError(e.type);
    });
    // Also fires when a code is already taken: PeerJS then destroys the peer, and we register a new code.
    peer.on('disconnected', () => {
      clearTimeout(slow);
      setTimeout(() => {
        if (this.peer !== peer) return;
        if (peer.destroyed) this.register();
        else if (peer.disconnected) peer.reconnect();
      }, this.backoff);
      this.backoff = Math.min(this.backoff * 2, 10000);
    });
  }

  peerError() {}

  attach(conn) {
    const old = this[conn.label];
    this[conn.label] = conn;
    if (old && old !== conn) old.close();
    conn.on('close', () => {
      if (this[conn.label] !== conn) return;
      this[conn.label] = null;
      this.closed(conn.label);
    });
    conn.on('data', (data) => {
      if (this[conn.label] !== conn) return;
      this.heard = now();
      const buffer = asBuffer(data);
      if (!buffer) { if (data && typeof data.t === 'string') this.message(data, conn); return; }
      const p = unpack(buffer);
      if (p) this.packet(p, conn);
    });
  }

  drop() {
    for (const label of ['events', 'pose']) {
      const conn = this[label];
      this[label] = null;
      if (conn) conn.close();
    }
  }

  send(message) { if (this.events && this.events.open) this.events.send(message); }
  get best() { return this.pose && this.pose.open ? this.pose : this.events && this.events.open ? this.events : null; }
}

export class TvLink extends Link {
  constructor() { super(); this.phone = null; this.session = 0; this.resetStats(); }

  resetStats() { this.pings = []; this.clocks = []; this.lastStart = [0, 0]; this.lags = []; this.phonePerf = null; this.seq = -1; this.got = 0; this.late = 0; this.path = null; this.slow = false; }

  makeId() { this.code = pick(4, LETTERS); return PREFIX + this.code; }

  registered() {
    this.emit('code', this.code);
    this.setState(this.state === 'starting' ? 'waiting' : this.state);
    this.peer.off('connection');
    this.peer.on('connection', (conn) => conn.on('open', () => this.welcome(conn)));
  }

  // Once a phone has paired, only that phone gets in, until it has been gone long enough to show the QR code again.
  welcome(conn) {
    const { phone, session } = conn.metadata || {};
    const valid = ['events', 'pose'].includes(conn.label) && typeof phone === 'string' && Number.isFinite(session);
    const stranger = this.phone !== null && phone !== this.phone && this.state !== 'waiting';
    if (!valid || stranger || (phone === this.phone && session < this.session)) {
      if (conn.label === 'events') conn.send({ t: 'busy' });
      setTimeout(() => conn.close(), 500);
      return;
    }
    if (phone !== this.phone || session !== this.session) {
      this.drop();
      this.phone = phone;
      this.session = session;
      this.resetStats();
    }
    this.attach(conn);
  }

  closed(label) { if (label === 'events' && this.state === 'connected') this.lose(); }
  lose() { this.lostAt = now(); this.setState('lost'); }

  message(m, conn) {
    if (m.t === 'hello') {
      conn.send({ t: 'welcome', v: VERSION });
      this.phoneVersion = String(m.v).slice(0, 12);
      this.setState('connected');
      this.emit('hello');
    } else if (m.t === 'start') this.swing(m);
    else if (m.t === 'shot') this.emit('shot', { ...m, at: this.toLocal(m.at) });
    else if (m.t === 'view') this.emit('view', m.view);
    else if (m.t === 'cue') this.emit('cue', m);
    else if (m.t === 'move') this.emit('move', { ...m, at: this.toLocal(m.at) });
    else if (m.t === 'press') this.emit('press', String(m.id), m.value ?? undefined); // PeerJS turns a missing value into null
    else if (m.t === 'perf') this.phonePerf = m;
  }

  // The same "swing started" comes up to four times. Act on the first copy only.
  swing({ player, id, at }) {
    if (!(player === 0 || player === 1) || id <= this.lastStart[player]) return;
    this.lastStart[player] = id;
    this.emit('start', { player, id, at: this.toLocal(at) });
  }

  // The phone's clock, turned into this screen's clock. The quickest ping gives the best estimate.
  toLocal(phoneTime) {
    if (!this.clocks.length) return now();
    return phoneTime - this.clocks.reduce((a, b) => (b.ping < a.ping ? b : a)).offset;
  }

  packet(p, conn) {
    if (this.state !== 'connected' && this.events && this.events.open) this.setState('connected');
    if (p.type === PONG) {
      const ping = now() - p.time, offset = p.clock - (p.time + ping / 2);
      // Honest samples differ by at most half their pings. More means the phone's clock stopped while it slept.
      if (this.clocks.some((c) => Math.abs(c.offset - offset) > (c.ping + ping) / 2 + 5)) this.clocks = [];
      this.pings.push(ping);
      if (this.pings.length > 20) this.pings.shift();
      this.clocks.push({ ping, offset });
      if (this.clocks.length > 20) this.clocks.shift();
    } else if (p.type === DOT || p.type === POSE) {
      this.slow = conn === this.events;
      if (p.type === POSE) for (const s of p.starts) this.swing(s); // even from a late packet
      if (!isNewer(p.seq, this.seq)) { this.late++; return; }
      this.seq = p.seq;
      this.got++;
      if (p.type === DOT) this.emit('dot', p);
      else this.emit('pose', p.players, this.toLocal(p.time), p.bodies);
    }
  }

  get stats() {
    return {
      ping: Math.round(median(this.pings)),
      worst: Math.round(Math.max(0, ...this.pings)),
      late: this.got ? (100 * this.late) / (this.got + this.late) : 0,
      path: this.path,
      slow: this.slow,
      lag: Math.round(median(this.lags)),
    };
  }

  // How long after the camera frame its positions were drawn here
  drawn(cameraTime) {
    this.lags.push(now() - cameraTime);
    if (this.lags.length > 60) this.lags.shift();
  }

  tick() {
    const t = now();
    if (this.state === 'connected' && t - this.heard > SILENCE) this.lose();
    if (this.state === 'lost' && t - this.lostAt > 10000) this.setState('waiting', 'again');
    const conn = this.best;
    if (!conn) return;
    conn.send(packPing(PING, t));
    if ((this.beat = !this.beat)) {
      linkPath(conn.peerConnection).then((path) => {
        this.path = path || this.path;
        this.emit('stats', this.stats);
        this.send({ t: 'stat', ...this.stats });
      }).catch(() => {});
    }
  }
}

// 'direct', or 'relayed' when the data goes through a server on the internet.
async function linkPath(pc) {
  if (!pc) return null;
  const stats = await pc.getStats();
  let pair = null;
  stats.forEach((s) => { if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId); });
  if (!pair) stats.forEach((s) => { if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s; });
  if (!pair) return null;
  const relayed = [pair.localCandidateId, pair.remoteCandidateId].some((id) => (stats.get(id) || {}).candidateType === 'relay');
  return relayed ? 'relayed' : 'direct';
}

function phoneId() {
  const fresh = pick(16, 'abcdefghjkmnpqrstuvwxyz23456789');
  try {
    const saved = localStorage.getItem('phoneId') || fresh;
    localStorage.setItem('phoneId', saved);
    return saved;
  } catch { return fresh; }
}

// States: connecting, connected, retrying (quietly), paused (needs a tap), failed (with a reason).
export class PhoneLink extends Link {
  constructor(code) {
    super();
    this.code = code;
    this.phone = phoneId();
    this.session = 0;
    this.seq = 0;
    this.slow = false;
    this.repeats = [];
    this.paired = false;
    this.state = 'connecting';
    this.tries = 0;
    this.tryAt = now();
  }

  makeId() { return PREFIX + 'phone-' + pick(12, 'abcdefghjkmnpqrstuvwxyz23456789'); }
  registered() { if (!this.events && ['connecting', 'retrying'].includes(this.state)) this.connect(); }

  peerError(type) {
    if (type !== 'peer-unavailable' || this.state === 'connected') return;
    if (this.paired) this.tryAt = Math.min(this.tryAt, now() - 6000); // try again in 2 seconds
    else this.fail('nocode');
  }

  fail(reason) { this.drop(); this.setState('failed', reason); }

  connect() {
    this.tryAt = now();
    this.tries++;
    if (!this.peer || !this.peer.open) return; // registered() connects as soon as it can
    this.drop();
    this.session = Math.max(Date.now(), this.session + 1);
    this.slow = false;
    const events = this.open('events', { reliable: true });
    if (!events) return;
    events.on('open', () => {
      events.send({ t: 'hello', v: VERSION });
      setTimeout(() => {
        if (this.events === events && !(this.pose && this.pose.open)) { this.slow = true; this.emit('slow', true); }
      }, 3000);
    });
    this.openPose();
  }

  open(label, options) {
    const metadata = { phone: this.phone, session: this.session };
    const conn = this.peer.connect(PREFIX + this.code, { label, metadata, ...options });
    if (conn) this.attach(conn);
    return conn;
  }

  openPose() {
    const pose = this.open('pose', { reliable: false, serialization: 'raw' });
    if (pose) pose.on('open', () => { if (this.pose === pose && this.slow) { this.slow = false; this.emit('slow', false); } });
  }

  closed(label) {
    if (this.state !== 'connected') return;
    if (label === 'events') this.retry();
    else { // positions carry on over the reliable link while the fast one is reopened
      this.slow = true;
      this.emit('slow', true);
      setTimeout(() => { if (this.state === 'connected' && !this.pose && this.peer.open) this.openPose(); }, 5000);
    }
  }

  // A hidden tab waits for a tap, so an old tab never fights a new one for the TV.
  retry() { if (document.hidden) { this.pause(); return; } this.lostAt = now(); this.tries = 0; this.setState('retrying'); this.connect(); }

  message(m) {
    if (m.t === 'welcome') {
      this.repeats = []; // swings made while apart are old news
      this.paired = true;
      this.tries = 0;
      this.tvVersion = m.v;
      this.setState('connected');
    }
    else if (m.t === 'busy') this.fail('busy');
    else if (m.t === 'stat') this.emit('stats', m);
    else if (m.t === 'report') this.emit('report', String(m.text));
    else if (m.t === 'screen') this.emit('screen', m.screen);
    else if (m.t === 'ask') this.emit('ask', m);
  }

  packet(p, conn) { if (p.type === PING && conn.open) conn.send(packPing(PONG, p.time, now())); }

  tick() {
    const t = now();
    if (this.state === 'connected' && t - this.heard > SILENCE) this.retry();
    else if (this.state === 'retrying' && t - this.lostAt > 20000) this.pause();
    else if (['connecting', 'retrying'].includes(this.state) && t - this.tryAt > 8000) {
      if (this.state === 'connecting' && this.tries >= 3) this.fail('timeout');
      else this.connect();
    }
  }

  pause() { this.setState('paused'); }

  // After a tap: carry on if the link survived, otherwise connect again.
  resume() {
    this.tries = 0;
    if (this.events && this.events.open && now() - this.heard < 1500) { this.setState('connected'); return; }
    this.setState('connecting');
    this.connect();
  }

  // Sends on the fast connection. Never lets old positions queue up.
  sendQuick(pack) {
    if (this.state !== 'connected') return false;
    const conn = this.pose && this.pose.open ? this.pose : this.slow ? this.events : null;
    if (!conn || !conn.open || conn.dataChannel.bufferedAmount > 8192) return false;
    this.seq = (this.seq + 1) & 0xffff;
    conn.send(pack(this.seq));
    return true;
  }

  sendDot(x, y, down) { return this.sendQuick((seq) => packDot(seq, now(), x, y, down)); }

  // time is when the camera frame reached this page
  sendPose(time, players, bodies) {
    const starts = this.repeats.map((r) => r.start);
    if (this.sendQuick((seq) => packPose(seq, time, players, starts, bodies))) this.repeats = this.repeats.filter((r) => --r.left > 0);
  }

  // Swings go on the reliable connection at once, and "started" again in the next three position packets.
  sendSwing(e) {
    if (e.kind === 'start') {
      this.send({ t: 'start', player: e.player, id: e.id, at: e.at });
      this.repeats.push({ start: { player: e.player, id: e.id, at: e.at }, left: 3 });
    } else this.send({ t: 'shot', player: e.player, id: e.id, type: e.type, power: e.power, dir: e.dir, lift: e.lift, at: e.at });
  }
}
