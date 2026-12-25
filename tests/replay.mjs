// Runs a saved recording through the current swing detector: node replay.mjs path/to/shot-test-....json
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Pipeline } from '../site/js/pipeline.js';
import { readBody } from '../site/js/body.js';
import { EARLY } from '../site/js/shottest.js';

export function replay({ about, frames, marks }) {
  const pipe = new Pipeline({ count: about.count, hands: about.hands, sport: about.sport });
  const shots = [], starts = [];
  for (const [t, aspect, ...people] of frames) {
    const poses = people.map((f) => Array.from({ length: 33 }, (_, i) => ({ x: f[i * 4], y: f[i * 4 + 1], z: f[i * 4 + 2], visibility: f[i * 4 + 3] })));
    if (!pipe.ready && poses.length >= about.count) pipe.begin(poses.map((p) => readBody(p, aspect)), t);
    if (pipe.ready) for (const e of pipe.frame(t, poses, aspect).events) (e.kind === 'shot' ? shots : starts).push(e);
  }
  const table = {}, extra = {}, mine = shots.filter((s) => s.player === 0);
  const beeps = marks.filter((q) => q.kind === 'go');
  for (const [i, m] of beeps.entries()) {
    const back = marks.find((q) => q.kind === 'back' && q.t > m.t && !(beeps[i + 1] && q.t > beeps[i + 1].t)); // the page was hidden: this beep was asked again
    const end = back ? back.t : Infinity;
    const row = (table[m.want || 'no swings'] ??= []);
    if (m.want) {
      const hit = mine.find((s) => s.at >= m.t - EARLY && s.at <= Math.min(m.t + 2200, end));
      const next = beeps[i + 1] && beeps[i + 1].want === m.want ? beeps[i + 1].t - EARLY : m.t + 4450;
      if (hit || !back) row.push(hit ? hit.type : 'missed');
      extra[m.want] = (extra[m.want] || 0) + mine.filter((s) => s !== hit && s.at >= m.t - EARLY && s.at < Math.min(next, end)).length;
    }
    else row.push(...shots.filter((s) => s.at >= m.t && s.at <= Math.min(m.t + 15000, end)).map((s) => s.type));
  }
  return { shots, starts, table, extra };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(readFileSync(process.argv[2], 'utf8'));
  const { shots, table, extra } = replay(data);
  console.log(`${data.frames.length} frames, ${(data.frames.length / (data.frames[data.frames.length - 1][0] / 1000)).toFixed(0)} FPS, ${shots.length} shots`);
  for (const [want, got] of Object.entries(table)) console.log(`${want}: ${got.join(', ') || 'none'}${extra[want] ? `, plus ${extra[want]} extra` : ''}`);
  if (!Object.keys(table).length) console.log(shots.map((s) => `${(s.at / 1000).toFixed(1)}s P${s.player + 1} ${s.type} (speed ${s.speed.toFixed(1)})`).join('\n'));
}
