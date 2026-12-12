// Synthesised sound: no files. A thump, a low rumble that grows as the worm nears, and the breach.
let ctx = null, master = null, rumbleGain = null, noiseBuf = null;
let muted = false;

function noiseBuffer(c) {
  const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
  return b;
}

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
  noiseBuf = noiseBuffer(ctx);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
  rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
  src.connect(lp).connect(rumbleGain).connect(master);
  src.start();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05);
}

export function thump(q = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.2);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.4);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = q > 0.35 ? 900 : 600; bp.Q.value = 1.2;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
  n.connect(bp).connect(ng).connect(master);
  n.start(t, Math.random()); n.stop(t + 0.1);
}

export function rumble(level) {
  if (!ctx) return;
  rumbleGain.gain.setTargetAtTime(Math.min(1.4, level), ctx.currentTime, 0.15);
}

export function roar() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(200, t); lp.frequency.exponentialRampToValueAtTime(1400, t + 0.6); lp.frequency.exponentialRampToValueAtTime(180, t + 4.5);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1.6, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 5);
  n.connect(lp).connect(g).connect(master);
  n.start(t); n.stop(t + 5.2);
  const o = ctx.createOscillator(), og = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(30, t + 2);
  og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(1, t + 0.05); og.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
  o.connect(og).connect(master); o.start(t); o.stop(t + 2.3);
}

// the worm's own beat: deeper and softer than the thumper, far away under the sand
export function drum() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(70, t);
  o.frequency.exponentialRampToValueAtTime(32, t + 0.3);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(1, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + 0.55);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(0.6, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  n.connect(lp).connect(ng).connect(master);
  n.start(t, Math.random()); n.stop(t + 0.4);
}
