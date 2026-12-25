// Short made-up sounds and the browser's own voice.
export function tone(audio, freq, delay = 0, length = 0.4, volume = 0.4) {
  const t = audio.currentTime + 0.02 + delay, o = audio.createOscillator(), g = audio.createGain();
  o.type = 'triangle';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + length + 0.05);
}

export function crack(audio, delay = 0) {
  const noise = audio.createBuffer(1, audio.sampleRate * 0.12, audio.sampleRate), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 6;
  const s = audio.createBufferSource(), f = audio.createBiquadFilter();
  s.buffer = noise;
  f.type = 'bandpass';
  f.frequency.value = 2400;
  s.connect(f).connect(audio.destination);
  s.start(audio.currentTime + 0.02 + delay);
}

export function say(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

export function cue(audio, kind, words) {
  if (audio && kind === 'go') tone(audio, 880, 0, 0.18);
  if (audio && kind === 'ready') { tone(audio, 523); tone(audio, 784, 0.15); }
  if (audio && kind === 'done') [523, 659, 784, 1047].forEach((f, i) => tone(audio, f, i * 0.12));
  if (words) say(words);
}
