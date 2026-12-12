// Game state and rules, independent of rendering. Time only advances through update(dt),
// so a recorder with a virtual clock gets the same run every time.
import * as THREE from 'three';
import { baseHeight, TRAIL } from './terrain.js';
import { WORM, samplePath } from './worm.js';

export const ZONE = { x0: -12, x1: 12, z0: -24, z1: -5 };
const TRAIL_STEP = 1.0;
export const METERS = 4; // one scene unit, in metres, for the distance readout

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// tempo the worm asks for at each level, in beats per minute
export const levelBpm = (level) => 80 + 15 * (level - 1);
const COUNT_IN = 4;       // beats the worm drums before you take over
const WINDOW = 10;        // BPM either side of the target that still counts as on the beat
const BEST_KEY = 'thumper.best';
const loadBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };

export function createGame() {
  const listeners = new Set();
  const g = {
    time: 0,
    round: 0,
    phase: 'idle', // idle → listen → calling → (swell → breach → done) | lost
    level: 1,
    best: loadBest(),
    interest: 1,     // drops with bad beats and silence; at zero the worm leaves
    callStart: 0,
    lostShown: false,
    phaseTime: 0,
    thumper: new THREE.Vector3(0, -100, 0),
    plantTime: -10,
    taps: [], // { t, q }
    lastTapTime: -10,
    energy: 0,
    confusion: 0,
    offBeatAt: -10,
    head: new THREE.Vector2(),
    heading: 0,
    headY: 0,
    trail: [],
    sinceTrail: 0,
    thumpAges: [99, 99, 99, 99],
    swell: 0,
    craters: [{ x: 0, z: 0, r: 1, d: 0 }, { x: 0, z: 0, r: 1, d: 0 }],
    path: null,
    breachDir: new THREE.Vector2(0, 1),
    marks: {},
    result: null,
    rand: mulberry32(7),
    events: [], // one-shot effects for the scene: { type, ... }
    shake: 0,
  };

  let snap = null;
  function emit() { snap = null; listeners.forEach((l) => l()); }
  g.subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
  g.snapshot = () => {
    if (!snap) {
      snap = {
        phase: g.phase,
        level: g.level,
        target: levelBpm(g.level),
        best: g.best,
        beats: g.taps.length,
        bpm: currentBpm(),
        lastQ: g.taps.slice(-8).map((t) => t.q),
        distance: Math.round(g.head.distanceTo(new THREE.Vector2(g.thumper.x, g.thumper.z)) * METERS),
        offBeat: g.time - g.offBeatAt < 1.4,
        drift: g.drift,
        interest: g.interest,
        countBeat: g.countBeat,
        lostShown: g.lostShown,
        result: g.result,
      };
    }
    return snap;
  };
  let uiClock = 0;
  const interval = () => 60 / levelBpm(g.level);
  g.drift = 0; // -1 too slow, +1 too fast, 0 on tempo
  g.countBeat = 0;
  // average tempo of the last few taps
  function currentBpm() {
    const t = g.taps;
    if (t.length < 2) return null;
    const ivs = [];
    for (let i = Math.max(1, t.length - 4); i < t.length; i++) {
      const iv = t[i].t - t[i - 1].t;
      if (iv < 2.5 * interval()) ivs.push(iv);
    }
    if (!ivs.length) return null;
    return Math.round(60 / (ivs.reduce((a, b) => a + b, 0) / ivs.length));
  }

  function setPhase(p) { g.phase = p; g.phaseTime = 0; emit(); }

  // after a win, the next level; after a loss, back to the start
  g.reset = () => {
    if (g.phase === 'done') g.level++;
    else g.level = 1;
    g.round++;
    g.rand = mulberry32(7 + g.round * 101);
    g.taps = []; g.energy = 0; g.confusion = 0; g.result = null; g.swell = 0;
    g.interest = 1; g.drift = 0; g.lostShown = false; g.countBeat = 0;
    g.thumper.set(0, -100, 0);
    g.trail = []; g.path = null;
    g.events.push({ type: 'reset' });
    setPhase('idle');
  };

  g.plant = (x, z) => {
    if (g.phase !== 'idle') return false;
    x = clamp(x, ZONE.x0, ZONE.x1); z = clamp(z, ZONE.z0, ZONE.z1);
    g.thumper.set(x, baseHeight(x, z), z);
    g.plantTime = g.time;
    // the worm waits out on the horizon
    const side = g.rand() < 0.5 ? -1 : 1;
    g.head.set(x + side * (14 + g.rand() * 14), z - 48 - g.rand() * 6);
    g.heading = Math.atan2(z - g.head.y, x - g.head.x) - side * 0.5;
    g.trail = [];
    g.sinceTrail = 0;
    for (let i = 0; i < TRAIL; i++) g.trail.push(new THREE.Vector2(g.head.x, g.head.y));
    g.thumpAges = [99, 99, 99, 99];
    g.craters.forEach((c) => (c.d = 0));
    g.events.push({ type: 'plant', x, z });
    g.interest = 1; g.drift = 0; g.countBeat = 0; g.lostShown = false;
    setPhase('listen');
    return true;
  };

  g.tap = () => {
    // taps during the count-in already count: playing along is the point
    if (g.phase !== 'calling' && g.phase !== 'listen') return;
    const t = g.time;
    const prev = g.taps;
    // a double tap is one beat
    if (prev.length && t - prev[prev.length - 1].t < 0.15) return;
    const target = interval();
    let q = 0.7;
    if (!prev.length || t - prev[prev.length - 1].t > 2.5 * target) {
      // the first beat, or the first after a long pause, has nothing to compare with
      q = 0.6;
      g.drift = 0;
    } else {
      // judge the tempo over the last few beats, so one shaky tap is forgiven
      const ivs = [t - prev[prev.length - 1].t];
      for (let i = prev.length - 1; i > 0 && ivs.length < 3; i--) {
        const iv = prev[i].t - prev[i - 1].t;
        if (iv > 2.5 * target) break;
        ivs.push(iv);
      }
      const bpm = 60 / (ivs.reduce((a, b) => a + b, 0) / ivs.length);
      const diff = Math.abs(bpm - levelBpm(g.level));
      // within 5 BPM is perfect, up to 10 still counts, beyond that it is off
      q = diff <= WINDOW / 2 ? 1 : diff <= WINDOW ? 1 - 0.6 * (diff - WINDOW / 2) / (WINDOW / 2) : 0;
      g.drift = diff <= WINDOW / 2 ? 0 : bpm > levelBpm(g.level) ? 1 : -1;
    }
    g.taps.push({ t, q });
    if (q >= 0.35) {
      g.energy = Math.min(1, g.energy + 0.1 + 0.3 * q);
      g.interest = Math.min(1, g.interest + 0.12);
    } else {
      g.energy *= 0.45;
      g.confusion = 1;
      g.offBeatAt = t;
      // mistakes while it is still drumming the tempo are forgiven
      if (g.phase === 'calling') g.interest -= 0.25;
    }
    g.thumpAges.pop(); g.thumpAges.unshift(0);
    g.events.push({ type: 'thump', q });
    emit();
  };

  function buildBreachPath() {
    const T = g.thumper;
    // arc towards the camera, a little to one side, so the mouth faces the viewer at the top
    const toCam = new THREE.Vector2(-T.x * 0.4, 26 - T.z).normalize();
    const turn = (T.x > 0 ? 1 : -1) * 0.35;
    const d = toCam.clone().rotateAround(new THREE.Vector2(), turn);
    g.breachDir.copy(d);
    const P = (up, fwd) => new THREE.Vector3(T.x + d.x * fwd, T.y + up, T.z + d.y * fwd);
    const curve = new THREE.CatmullRomCurve3([
      P(-60, -0.5), P(-30, 0), P(-6, 0), P(5, 0.4), P(12, 2.2), P(15.5, 5.5),
      P(13, 9.5), P(6, 13), P(-3, 15.5), P(-20, 18), P(-48, 20), P(-80, 21),
    ], false, 'centripetal');
    const path = samplePath(curve);
    // where the path crosses the ground on the way up and on the way down, and its peak
    let sUp = 0, sDown = 0, sPeak = 0, peakY = -1e9;
    for (let i = 1; i <= path.n; i++) {
      const s = (i / path.n) * path.len;
      const p = path.pts[i], q = path.pts[i - 1];
      const gp = baseHeight(p.x, p.z), gq = baseHeight(q.x, q.z);
      if (!sUp && q.y < gq && p.y >= gp) sUp = s;
      if (sUp && !sDown && s > sUp + 10 && q.y >= gq && p.y < gp) sDown = s;
      if (p.y > peakY) { peakY = p.y; sPeak = s; }
    }
    g.path = path;
    g.marks = { sUp, sDown, sPeak, exit: path.pts[Math.round((sDown / path.len) * path.n)] };
  }

  // head arc length during the breach, by time since it began
  const RISE = 1.45, HANG = 1.5, DIVE = 2.6;
  g.breachHead = (t) => {
    const { sUp, sPeak, sDown } = g.marks;
    const a = sUp - 0.5, b = sPeak - 1.5, c = sPeak + 3.5, e = sDown + WORM.L + 3;
    if (t < RISE) { const u = t / RISE; return a + (b - a) * (1 - Math.pow(1 - u, 3)); }
    if (t < RISE + HANG) return b + (c - b) * ((t - RISE) / HANG);
    const u = Math.min((t - RISE - HANG) / DIVE, 1);
    const vb = ((c - b) / HANG) * DIVE; // keep the speed continuous
    return c + vb * u + (e - c - vb) * u * u;
  };
  g.isRoaming = () => g.phase === 'listen' || g.phase === 'calling' || g.phase === 'lost';
  g.mouthOpen = (t) => smooth((t - 0.55) / 1.1) * (1 - 0.92 * smooth((t - RISE - HANG - 0.1) / 0.9));
  g.breachLength = RISE + HANG + DIVE;

  g.update = (dt) => {
    g.time += dt;
    g.phaseTime += dt;
    g.shake = Math.max(0, g.shake - dt * 1.6);
    for (let i = 0; i < 4; i++) g.thumpAges[i] += dt;
    for (const c of g.craters) if (g.phase === 'idle' || g.phase === 'listen' || g.phase === 'calling') c.d = Math.max(0, c.d - dt * 0.4);

    if (g.phase === 'listen') {
      // the worm drums the tempo from under the horizon
      const beat = Math.floor(g.phaseTime / interval());
      if (beat >= 1 && beat > g.countBeat) {
        g.countBeat = beat;
        if (beat <= COUNT_IN) g.events.push({ type: 'pulse', x: g.head.x, z: g.head.y, n: beat });
        emit();
      }
      if (g.phaseTime >= (COUNT_IN + 0.6) * interval()) {
        g.callStart = g.time;
        setPhase('calling');
      }
    } else if (g.phase === 'lost') {
      // it turns away and sinks off towards the horizon
      const away = Math.atan2(g.head.y - g.thumper.z, g.head.x - g.thumper.x);
      let diff = Math.atan2(Math.sin(away - g.heading), Math.cos(away - g.heading));
      g.heading += clamp(diff, -1.6 * dt, 1.6 * dt);
      g.energy = Math.max(0.35, g.energy - dt * 0.2);
      const step = 7 * dt;
      g.head.x += Math.cos(g.heading) * step;
      g.head.y += Math.sin(g.heading) * step;
      g.sinceTrail += step;
      if (g.sinceTrail >= TRAIL_STEP) { g.sinceTrail = 0; g.trail.pop(); g.trail.unshift(new THREE.Vector2(g.head.x, g.head.y)); }
      g.trail[0].copy(g.head);
      if (!g.lostShown && g.phaseTime > 1.8) { g.lostShown = true; emit(); }
    }
    if (g.phase === 'calling') {
      g.energy = Math.max(0, g.energy - dt * 0.3);
      // silence bores it, once you have started
      const last = g.taps.length ? g.taps[g.taps.length - 1].t : Infinity;
      if (g.time - last > 2.2 * interval()) g.interest -= dt * 0.45;
      if (g.interest <= 0) {
        g.interest = 0;
        g.result = { won: false, level: g.level, best: g.best };
        g.events.push({ type: 'lost' });
        setPhase('lost');
        return;
      }
      g.confusion = Math.max(0, g.confusion - dt * 0.7);
      const tx = g.thumper.x, tz = g.thumper.z;
      const dist = Math.hypot(tx - g.head.x, tz - g.head.y);
      const want = Math.atan2(tz - g.head.y, tx - g.head.x);
      let diff = want - g.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const turnRate = dist < 14 ? 2.6 : 0.8;
      g.heading += clamp(diff, -turnRate * dt, turnRate * dt);
      g.heading += Math.sin(g.time * 1.3 + g.round) * (0.35 + 2.2 * g.confusion) * dt;
      const speed = g.energy * 11 * (1 - 0.6 * g.confusion);
      const step = speed * dt;
      g.head.x += Math.cos(g.heading) * step;
      g.head.y += Math.sin(g.heading) * step;
      g.sinceTrail += step;
      if (g.sinceTrail >= TRAIL_STEP) {
        g.sinceTrail = 0;
        g.trail.pop();
        g.trail.unshift(new THREE.Vector2(g.head.x, g.head.y));
      }
      g.trail[0].copy(g.head);
      if (dist < 2.2) {
        g.swellStart = g.time;
        setPhase('swell');
        g.events.push({ type: 'swell' });
      }
      uiClock += dt;
      if (uiClock > 0.1) { uiClock = 0; emit(); }
    } else if (g.phase === 'swell') {
      g.swell = smooth(g.phaseTime / 0.9);
      g.shake = Math.max(g.shake, 0.25 * g.swell);
      if (g.phaseTime >= 0.95) {
        buildBreachPath();
        g.craters[0] = { x: g.thumper.x, z: g.thumper.z, r: WORM.R * 1.9, d: 0 };
        const ex = g.marks.exit;
        g.craters[1] = { x: ex.x, z: ex.z, r: WORM.R * 1.9, d: 0 };
        g.events.push({ type: 'breach' });
        g.shake = 1;
        const ivs = [];
        for (let i = 1; i < g.taps.length; i++) { const iv = g.taps[i].t - g.taps[i - 1].t; if (iv < 2.5 * interval()) ivs.push(iv); }
        const newBest = g.level > g.best;
        if (newBest) { g.best = g.level; try { localStorage.setItem(BEST_KEY, String(g.best)); } catch { /* private mode */ } }
        g.result = {
          won: true,
          level: g.level,
          target: levelBpm(g.level),
          bpm: ivs.length ? Math.round(60 / (ivs.reduce((a, b) => a + b, 0) / ivs.length)) : levelBpm(g.level),
          beats: g.taps.length,
          seconds: g.time - g.callStart,
          best: g.best,
          newBest,
        };
        setPhase('breach');
      }
    } else if (g.phase === 'breach') {
      const t = g.phaseTime;
      g.swell = Math.max(0, 1 - t / 0.35);
      g.craters[0].d = Math.min(1.1, g.craters[0].d + dt * 3);
      const h = g.breachHead(t);
      if (h > g.marks.sDown - WORM.R) {
        if (!g.dived) { g.dived = true; g.shake = 0.85; g.events.push({ type: 'dive' }); }
        g.craters[1].d = Math.min(1.0, g.craters[1].d + dt * 3);
      }
      if (t > g.breachLength + 0.2) { g.dived = false; setPhase('done'); }
    } else if (g.phase === 'done') {
      for (const c of g.craters) c.d = Math.max(0.35, c.d - dt * 0.15);
    }
  };

  return g;
}
