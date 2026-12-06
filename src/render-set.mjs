// Pre-renders one day of the large image: 1440 two-frame GIFs (00:00 to 23:59), one per minute.
//   node src/render-set.mjs [--version N] [--only HHMM,HHMM] [--out DIR] [--keep-frames]
// --keep-frames also writes the two source frames as HHMM-0.png and HHMM-1.png (used by scripts/make-docs.mjs).
// Output: <data dir>/renders/<design>/v<progress in pixels>/HHMM.gif, plus small.png and still.png.
// Needs a Chromium-family browser: Playwright's own, or Chrome/Edge already installed
// (set LIFE_PRESENCE_BROWSER to "chrome", "msedge" or a path to an executable to force one).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import gifenc from 'gifenc';
import { dataDir, renderRoot, loadConfig } from './config.mjs';
import { lifeParams, lifeState, BAR_PX } from './life.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };

const loaded = loadConfig();
if (loaded.errors.length) { console.error(loaded.errors.join('\n')); process.exit(2); }
const version = Number(opt('--version') ?? lifeState(Date.now(), lifeParams(loaded.config)).pixel);
const only = opt('--only')?.split(',');
const outDir = opt('--out') ?? path.join(renderRoot(dataDir()), `v${version}`);
fs.mkdirSync(outDir, { recursive: true });

// Never draw the same version twice at once. The lock holds the PID of the renderer; an empty file means released.
const lock = path.join(outDir, 'rendering.lock');
const alive = (pid) => { if (!(pid > 0)) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
if (!only && fs.existsSync(lock) && alive(Number(fs.readFileSync(lock, 'utf8')))) { console.log('another render is running'); process.exit(0); }
if (!only) fs.writeFileSync(lock, String(process.pid));

const minutes = only ?? Array.from({ length: 1440 }, (_, i) => String(Math.floor(i / 60)).padStart(2, '0') + String(i % 60).padStart(2, '0'));

// Two frames, one shared palette (so the blink does not flicker), 500 ms each, looping.
function toGif(pngs) {
  const enc = GIFEncoder();
  const frames = pngs.map((b) => PNG.sync.read(b));
  const both = new Uint8Array(frames[0].data.length * 2);
  both.set(frames[0].data, 0); both.set(frames[1].data, frames[0].data.length);
  const palette = quantize(both, 64);
  for (const f of frames) enc.writeFrame(applyPalette(f.data, palette), f.width, f.height, { palette, delay: 500, repeat: 0 });
  enc.finish();
  return Buffer.from(enc.bytes());
}

async function launch() {
  const want = process.env.LIFE_PRESENCE_BROWSER;
  const tries = want
    ? [/[\\/]|\.exe$/i.test(want) ? { executablePath: want } : { channel: want }]
    : [{}, { channel: 'chrome' }, { channel: 'msedge' }];
  let last;
  for (const t of tries) {
    try { return await chromium.launch({ headless: true, ...t }); } catch (e) { last = e; }
  }
  throw new Error(`no browser found. Run "npx playwright-core install chromium", or install Chrome/Edge, or set LIFE_PRESENCE_BROWSER.\n${last?.message ?? ''}`);
}

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
  await page.goto(pathToFileURL(path.join(here, 'life.html')).href);
  if (!(await page.evaluate(() => window.ready))) throw new Error('Schibsted Grotesk did not load');
  const p = version / BAR_PX;
  let done = 0, skipped = 0;
  const t0 = Date.now();
  for (const hhmm of minutes) {
    const file = path.join(outDir, `${hhmm}.gif`);
    if (!only && fs.existsSync(file)) { skipped++; continue; }
    await page.evaluate(([p, hm]) => window.draw(p, hm), [p, `${hhmm.slice(0, 2)}:${hhmm.slice(2)}`]);
    const shots = [];
    for (const f of [0, 1]) { await page.evaluate((f) => window.setPhase(f), f); shots.push(await page.screenshot({ type: 'png' })); }
    if (args.includes('--keep-frames')) shots.forEach((b, i) => fs.writeFileSync(path.join(outDir, `${hhmm}-${i}.png`), b));
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, toGif(shots));
    fs.renameSync(tmp, file);
    if (++done % 120 === 0) console.log(`${done}/${minutes.length - skipped} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  // The same drawing without the clock (handy as a Developer Portal art asset).
  const still = path.join(outDir, 'still.png');
  if (!fs.existsSync(still)) {
    await page.evaluate((p) => { window.draw(p, ''); window.setPhase(0); }, p);
    fs.writeFileSync(still, await page.screenshot({ type: 'png' }));
  }
  // The small image: a paper-coloured bar on black. Discord crops it to a circle.
  const small = path.join(outDir, 'small.png');
  if (!fs.existsSync(small)) {
    await page.goto(pathToFileURL(path.join(here, 'small.html')).href);
    fs.writeFileSync(small, await page.screenshot({ type: 'png' }));
  }
  fs.writeFileSync(path.join(outDir, 'complete.json'), JSON.stringify({ version, p, count: fs.readdirSync(outDir).filter((n) => n.endsWith('.gif')).length, at: new Date().toISOString() }));
  console.log(`done version=${version} rendered=${done} skipped=${skipped} dir=${outDir}`);
} finally {
  await browser.close();
  if (!only) fs.writeFileSync(lock, ''); // release
}
