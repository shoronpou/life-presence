// Regenerates docs/hero.gif from config.example.json (never from your own config) at a fixed moment,
// using the project's own renderer. Needs a Chromium-family browser (see src/render-set.mjs).
//   node scripts/make-docs.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import gifenc from 'gifenc';
import { REPO_ROOT, normalizeConfig } from '../src/config.mjs';
import { lifeParams, lifeState } from '../src/life.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;
const here = path.dirname(fileURLToPath(import.meta.url));
const example = path.join(REPO_ROOT, 'config.example.json');
const FIXED_NOW = Date.parse('2026-12-06T09:41:00-05:00');

const { config, errors } = normalizeConfig(JSON.parse(fs.readFileSync(example, 'utf8')));
if (errors.length) throw new Error(errors.join('; '));
const s = lifeState(FIXED_NOW, lifeParams(config));

const work = path.join(REPO_ROOT, 'out', 'docs');
fs.mkdirSync(work, { recursive: true });
const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'src', 'render-set.mjs'), '--version', String(s.pixel), '--only', s.hhmm, '--out', work, '--keep-frames'], {
  stdio: 'inherit',
  env: { ...process.env, LIFE_PRESENCE_CONFIG: example, LIFE_PRESENCE_HOME: path.join(work, 'home') },
});
if (r.status !== 0) throw new Error(`render-set exited with ${r.status}`);

const want = process.env.LIFE_PRESENCE_BROWSER;
const tries = want ? [/[\\/]|\.exe$/i.test(want) ? { executablePath: want } : { channel: want }] : [{}, { channel: 'chrome' }, { channel: 'msedge' }];
let browser, last;
for (const t of tries) { try { browser = await chromium.launch({ headless: true, ...t }); break; } catch (e) { last = e; } }
if (!browser) throw new Error(`no browser: ${last?.message}`);
const url = (f) => pathToFileURL(f).href;
const shots = [];
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 240 }, deviceScaleFactor: 2 });
  for (const phase of [0, 1]) {
    const q = new URLSearchParams({ large: url(path.join(work, `${s.hhmm}-${phase}.png`)), small: url(path.join(work, 'small.png')), details: s.progressText, timer: '31:07 elapsed' });
    await page.goto(`${url(path.join(here, 'card.html'))}?${q}`);
    await page.evaluate(() => window.ready);
    shots.push(await (await page.$('#card')).screenshot({ type: 'png' }));
  }
} finally { await browser.close(); }

const frames = shots.map((b) => PNG.sync.read(b));
const both = new Uint8Array(frames[0].data.length * 2);
both.set(frames[0].data, 0); both.set(frames[1].data, frames[0].data.length);
const palette = quantize(both, 128);
const enc = GIFEncoder();
for (const f of frames) enc.writeFrame(applyPalette(f.data, palette), f.width, f.height, { palette, delay: 500, repeat: 0 });
enc.finish();
const out = path.join(REPO_ROOT, 'docs', 'hero.gif');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, enc.bytes());
console.log(`wrote ${out} (${enc.bytes().length} bytes) for ${s.progressText} at ${s.label} ${s.zone}`);
