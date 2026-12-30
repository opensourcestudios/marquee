// The shop cat's voice: a little rolled chirp, a small high mew, then a soft purr that breathes in and out. Never quite the same twice.
const rnd = (a, b) => a + Math.random() * (b - a); let last = -1;

function voice(ac, to, t, d, pitch, mouth, vol, roll) { // pitch and mouth: [when 0..1, Hz] points. roll: seconds of rrr at the start
  const o = ac.createOscillator(), o2 = ac.createOscillator(), g2 = ac.createGain(), v = ac.createOscillator(), vg = ac.createGain(), e = ac.createGain(), r = ac.createGain(), air = ac.createBiquadFilter();
  o.type = 'sawtooth'; o2.type = 'sine'; g2.gain.value = 0.55; for (const q of [o, o2]) { q.frequency.setValueAtTime(pitch[0][1], t); for (const [k, f] of pitch.slice(1)) q.frequency.exponentialRampToValueAtTime(f, t + d * k); v.connect(vg).connect(q.frequency); }
  v.frequency.value = 6.5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(pitch[0][1] * 0.014, t + d); air.type = 'lowpass'; air.frequency.value = 4200;
  for (const [mul, q, g] of [[1, 5, 0.9], [2.1, 7, 0.3]]) { const b = ac.createBiquadFilter(), a = ac.createGain(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(mouth[0][1] * mul, t); for (const [k, f] of mouth.slice(1)) b.frequency.exponentialRampToValueAtTime(f * mul, t + d * k); a.gain.value = g; o.connect(b).connect(a).connect(air); }
  o2.connect(g2).connect(air); air.connect(r).connect(e).connect(to); r.gain.setValueAtTime(1, t); for (let x = 0; x < roll; x += 0.036) { r.gain.setValueAtTime(1, t + x); r.gain.linearRampToValueAtTime(0.22, t + x + 0.02); r.gain.linearRampToValueAtTime(1, t + x + 0.034); }
  e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.05, d * 0.25)); e.gain.setValueAtTime(vol, t + d * 0.55); e.gain.exponentialRampToValueAtTime(0.0001, t + d); for (const q of [o, o2, v]) { q.start(t); q.stop(t + d + 0.02); }
}
function purring(ac, to, t, d) { // each throb is a soft puff; breathing out is a touch slower and lower than breathing in
  const n = Math.ceil(ac.sampleRate * d), b = ac.createBuffer(1, n, ac.sampleRate), x = b.getChannelData(0); let ph = 0, lp = 0, amp = 1, body = 0;
  for (let i = 0; i < n; i++) { const s = i / ac.sampleRate, c = (s % 1.5) / 1.5, inn = c < 0.46, k = inn ? c / 0.46 : (c - 0.5) / 0.5, br = k < 0 ? 0 : Math.sin(Math.PI * Math.min(1, k)) ** 0.6; ph += (inn ? 27 : 23.5) / ac.sampleRate; if (ph >= 1) { ph -= 1; amp = rnd(0.8, 1.1); } const p = Math.exp(-ph * 5.5) * Math.min(1, ph * 14); lp += ((Math.random() * 2 - 1) - lp) * (inn ? 0.085 : 0.06); body += (inn ? 172 : 150) / ac.sampleRate; x[i] = (lp * 1.5 + Math.sin(body * 6.2832) * 0.34) * p * amp * br; }
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.value = 1100; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.55, t + 0.35); g.gain.setValueAtTime(0.55, t + d - 0.9); g.gain.linearRampToValueAtTime(0, t + d); s.connect(f).connect(g).connect(to); s.start(t);
}
const SAY = [
  (ac, to, t, k) => voice(ac, to, t, 0.34, [[0, 520 * k], [0.55, 700 * k], [1, 1010 * k]], [[0, 800], [0.6, 1300], [1, 2000]], 0.17, 0.2), // mrrp?
  (ac, to, t, k) => voice(ac, to, t, 0.52, [[0, 760 * k], [0.3, 1060 * k], [1, 800 * k]], [[0, 900], [0.35, 2100], [1, 1150]], 0.15, 0), // mew
  (ac, to, t, k) => { voice(ac, to, t, 0.2, [[0, 560 * k], [1, 780 * k]], [[0, 850], [1, 1500]], 0.13, 0.12); voice(ac, to, t + 0.24, 0.42, [[0, 800 * k], [0.35, 1120 * k], [1, 880 * k]], [[0, 1000], [0.4, 2200], [1, 1300]], 0.15, 0); }]; // mrr-mew
export function petCat(ac, to, one) { const t = ac.currentTime + 0.02; let i = one ?? Math.floor(Math.random() * SAY.length); if (one === undefined && i === last) i = (i + 1) % SAY.length; last = i; SAY[i](ac, to, t, rnd(0.95, 1.07)); purring(ac, to, t + 0.25, 3.3); if (Math.random() < 0.4) SAY[0](ac, to, t + rnd(1.8, 2.3), rnd(1.05, 1.15)); }
