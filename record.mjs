// Deterministic recorder for Thumper: virtual clock, seeded randomness, scripted clicks, ffmpeg.
// usage: node record.mjs <fps> <out.mp4>        SNAP=2,5,8 node record.mjs 30 snapdir  -> PNG stills
// env: W,H (viewport, default 960x540 at 2x = 1920x1080), BEAT (s between taps), MISS (tap index to fumble)
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const FPS = Number(process.argv[2] || 60);
const OUT = process.argv[3] || 'thumper.mp4';
const SNAP = process.env.SNAP ? process.env.SNAP.split(',').map(Number) : null;
const W = Number(process.env.W || 960), H = Number(process.env.H || 540), SCALE = 2, PORT = 5204;
const BEAT = Number(process.env.BEAT || 0.75); // level 1 is 80 BPM
const MISS = process.env.MISS ? Number(process.env.MISS) : -1;

// ---- script (seconds) ----
const PLANT_AT = 2.2;               // click on the sand
const PLANT_XY = [0.5, 0.62];       // fraction of the viewport
const TAPS_FROM = 3.5;
const TAIL = 7.5;                   // keep filming after the breach starts
const MAX = Number(process.env.DURATION || 30);

const server = await createServer({ configFile: 'vite.config.js', server: { port: PORT, hmr: false, watch: null }, cacheDir: 'node_modules/.vite-thumper-rec', logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
let loads = 0;
page.on('load', () => { loads++; });
page.on('pageerror', (e) => console.error('[pageerror]', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.error('[console]', m.text()); });
await page.addInitScript(() => {
  let now = 0, id = 0; const cbs = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = (cb) => { cbs.set(++id, cb); return id; };
  window.cancelAnimationFrame = (i) => cbs.delete(i);
  window.__tick = (ms) => { now += ms; const list = [...cbs.values()]; cbs.clear(); list.forEach((cb) => cb(now)); };
  let s = 12345;
  Math.random = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
});
await page.goto(`http://localhost:${PORT}/?video`);
await page.waitForFunction(() => window.__game);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(600);
for (let i = 0; i < 10; i++) { await page.evaluate(() => window.__tick(16)); await page.waitForTimeout(20); }
await page.evaluate(() => { window.__game.time = 0; });

let ff = null;
if (!SNAP) ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-movflags', '+faststart', OUT], { stdio: ['pipe', 'inherit', 'inherit'] });
else mkdirSync(OUT, { recursive: true });

const dt = 1000 / FPS;
const total = Math.round((SNAP ? Math.max(...SNAP) + 0.05 : MAX) * FPS);
let nextTap = TAPS_FROM, tapN = 0, breachAt = null, planted = false;
const t0 = Date.now();
for (let f = 0; f < total; f++) {
  const t = f / FPS;
  const phase = await page.evaluate(() => window.__game.phase);
  if (!planted && t >= PLANT_AT) {
    planted = true;
    await page.mouse.click(W * PLANT_XY[0], H * PLANT_XY[1]);
  }
  if ((phase === 'calling' || phase === 'listen') && t >= nextTap) {
    const jitter = tapN === MISS ? BEAT * 0.45 : 0;
    await page.mouse.click(W * 0.5 + 40, H * 0.75);
    tapN++;
    nextTap += BEAT + (tapN === MISS ? jitter : 0);
  }
  if (phase === 'breach' && breachAt === null) { breachAt = t; console.log(`breach at ${t.toFixed(2)}s after ${tapN} taps`); }
  if (!SNAP && breachAt !== null && t > breachAt + TAIL) break;
  await page.evaluate((ms) => window.__tick(ms), f === 0 ? 0 : dt);
  const snapHere = SNAP && SNAP.some((s) => Math.round(s * FPS) === f);
  if (SNAP && !snapHere) continue;
  const png = await page.screenshot({ type: 'png' });
  if (snapHere) writeFileSync(`${OUT}/t${t.toFixed(2)}.png`, png);
  else if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
  if (f % 120 === 0) console.log(`frame ${f}/${total} phase=${phase} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
if (ff) { ff.stdin.end(); await new Promise((r) => ff.on('close', r)); }
if (loads !== 1) { console.error(`PAGE RELOADED ${loads - 1} time(s)`); process.exitCode = 1; }
await browser.close(); await server.close();
console.log('done', OUT);
