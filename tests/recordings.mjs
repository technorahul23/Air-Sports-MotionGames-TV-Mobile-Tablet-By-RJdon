// Replays recordings of the real tracker (tests/recordings) through the swing detector. Run: node recordings.mjs [--list]
// "expect" is every shot in order. One with a "?" may be read or not: it is too close to call, or the arm falling right after a swing.
// Known mistakes are stored in the file as "mayMiss" and "mayAdd", so nothing can get worse unnoticed.
// studio-*: the 3D figure on a made-up clock (studio.mjs). person-*: a real player. The others: the 3D figure, live.
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { replay } from './replay.mjs';

const dir = new URL('./recordings/', import.meta.url), list = process.argv.includes('--list');
const NEAR = 250; // ms. A wind-up half a second earlier must not stand in for its shot

// When each expected shot happened: written down in the file ("at", null = not known), or known from when the figure was asked to swing
function moments(data, shots) {
  if (data.at) return data.at;
  if (data.did) return data.did.filter((d) => d.want).map((d) => d.at);
  return data.asked.map((a) => a.at - data.asked[0].at + shots[0].at); // that clock began at another moment
}

let bad = 0, total = 0, read = 0, added = 0, unclear = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json.gz'))) {
  const data = JSON.parse(gunzipSync(readFileSync(new URL(file, dir)))), { shots } = replay(data);
  const all = data.expect.split(' ').filter(Boolean), at = moments(data, shots), open = [...shots];
  let missed = 0;
  if (at.length !== all.length) throw new Error(`${file}: ${all.length} shots but ${at.length} moments`);
  // The clear ones choose first, so that an unclear one never takes their place
  for (const want of [false, true]) all.forEach((w, i) => {
    if (w.endsWith('?') !== want || at[i] === null) return;
    const k = open.findIndex((s) => `${s.player}${s.type}` === w.replace('?', '') && Math.abs(s.at - at[i]) < NEAR);
    if (k >= 0) { open.splice(k, 1); if (!want) read++; } else if (want) unclear++; else missed++;
    if (k < 0 && list) console.log(`  ${file}: no ${w} at ${(at[i] / 1000).toFixed(1)} s`);
  });
  const lost = all.filter((w, i) => at[i] === null).length; // never read, so nobody knows when it was
  missed += lost;
  total += all.filter((w) => !w.endsWith('?')).length;
  added += open.length;
  if (list && open.length) console.log(`  ${file}: extra ${open.map((s) => `${s.player}${s.type} at ${(s.at / 1000).toFixed(1)} s`).join(', ')}`);
  if (missed > (data.mayMiss || 0) || open.length > (data.mayAdd || 0)) { bad++; console.log(`  ${file}: ${missed} missed, ${open.length} extra. Run with --list`); }
}
console.log(`${bad ? 'FAIL' : 'PASS'} recordings (${read} of ${total} shots read, ${added} extra, ${unclear} unclear ones not read)`);
if (bad || !total) process.exitCode = 1;
