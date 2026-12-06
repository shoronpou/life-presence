// Keeps "Playing <your app>" on your Discord profile, with your life as the progress bar.
//   node src/index.mjs           run the daemon (talks to the local Discord app over IPC; no user token)
//   node src/index.mjs preview   print what would be sent, once, without touching Discord
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DiscordIpcClient } from './discord-ipc.mjs';
import { dataDir, renderRoot as renderRootOf, loadConfig } from './config.mjs';
import { lifeParams, lifeState } from './life.mjs';
import { createImageServer } from './server.mjs';
import { createTunnel } from './tunnel.mjs';
import { buildActivity } from './activity.mjs';
import { TIPS, pickTip } from './tips.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const HOME = dataDir();
const RENDER_ROOT = renderRootOf(HOME);
const log = (m) => console.log(`${new Date().toISOString()} ${m}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function load() {
  const loaded = loadConfig();
  if (loaded.errors.length) { for (const e of loaded.errors) console.error(`config error: ${e}`); process.exit(2); }
  return loaded;
}
const state = (loaded, now = Date.now()) => lifeState(now, lifeParams(loaded.config));
const tipsOf = (config) => config.tips ?? TIPS;

// Finished render versions; the one closest to (and not past) the current progress is used,
// so the previous version keeps serving while a new one is being drawn.
function readyVersions() {
  try {
    return fs.readdirSync(RENDER_ROOT).filter((n) => /^v\d+$/.test(n) && fs.existsSync(path.join(RENDER_ROOT, n, 'complete.json')))
      .map((n) => Number(n.slice(1))).sort((a, b) => a - b);
  } catch { return []; }
}
let rendering = null;
function ensureVersion(pixel, mayRender = true) {
  const ready = readyVersions();
  if (mayRender && !ready.includes(pixel) && !rendering) {
    log(`rendering new version v${pixel}`);
    rendering = spawn(process.execPath, [path.join(here, 'render-set.mjs'), '--version', String(pixel)], { stdio: 'ignore', windowsHide: true });
    rendering.on('exit', (code) => { log(`render of v${pixel} finished (exit ${code})`); rendering = null; });
  }
  const usable = ready.filter((v) => v <= pixel);
  return usable.length ? usable.at(-1) : ready[0];
}

if (process.argv[2] === 'preview') {
  const loaded = load();
  console.error(`config: ${loaded.file ?? 'built-in defaults'}${loaded.usingExample ? ' (example; copy it to config.json to make it yours)' : ''}`);
  const s = state(loaded);
  const version = ensureVersion(s.pixel, false) ?? s.pixel;
  console.log(JSON.stringify(buildActivity(s, { config: loaded.config, tunnelUrl: loaded.config.tunnel === 'cloudflared' ? 'https://<your-tunnel>.trycloudflare.com' : null, version, tip: tipsOf(loaded.config)[0] }), null, 2));
  process.exit(0);
}

fs.mkdirSync(HOME, { recursive: true });
let loaded = load();
if (loaded.usingExample) log('using config.example.json (placeholder birth date). Copy it to config.json and edit it.');
const server = createImageServer({ renderRoot: RENDER_ROOT });
server.on('error', (e) => { log(`image server failed: ${e.message}`); process.exit(1); });
server.listen(loaded.config.port, '127.0.0.1', () => log(`serving images on http://127.0.0.1:${loaded.config.port}/`));
const tunnel = createTunnel({ port: loaded.config.port, log });

let client = null, appId = null, stopping = false, lastKey = '', lastImage = '';
async function stop(sig) {
  if (stopping) return; stopping = true;
  log(`${sig}: clearing presence and exiting`);
  await client?.clearActivity().catch(() => {});
  client?.close(); tunnel.stop(); rendering?.kill(); server.close(); process.exit(0);
}
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));

const startedAt = Date.now();
const tip = { text: pickTip(undefined, tipsOf(loaded.config)), at: Date.now() };
let cfgAt = Date.now();
while (!stopping) {
  if (Date.now() - tip.at >= 15_000) { tip.text = pickTip(tip.text, tipsOf(loaded.config)); tip.at = Date.now(); }
  if (Date.now() - cfgAt > 30_000) { // config edits are picked up without a restart
    cfgAt = Date.now();
    const next = loadConfig();
    if (next.errors.length) log(`config error, keeping the previous settings: ${next.errors.join('; ')}`); else loaded = next;
  }
  const { config } = loaded;
  tunnel.sync(config.tunnel === 'cloudflared');
  const s = state(loaded);
  const version = ensureVersion(s.pixel);
  if (version !== undefined) await tunnel.check(version);
  if (!config.applicationId) {
    if (lastKey !== 'noapp') log('applicationId is empty in the config. Create a Discord application and paste its Application ID (see README).');
    lastKey = 'noapp'; await sleep(5000); continue;
  }
  // A fresh tunnel needs about a minute before its URL resolves; sending the fallback image meanwhile would flash a stale one.
  if (config.tunnel === 'cloudflared' && !tunnel.ok && Date.now() - startedAt < 120_000) { await sleep(3000); continue; }
  if (appId !== config.applicationId) { client?.close(); client = new DiscordIpcClient(config.applicationId); appId = config.applicationId; lastKey = ''; }
  const activity = buildActivity(s, { config, tunnelUrl: tunnel.ok ? tunnel.url : null, version, tip: tip.text });
  const key = JSON.stringify(activity);
  // Send only on change (each minute, a new tip, a new image source). If Discord was closed, retry every 5 seconds.
  if (key !== lastKey || !client.ready) {
    try {
      const r = await client.setActivity(activity);
      if (activity.assets?.large_image !== lastImage) log(`${activity.details} / ${activity.assets?.large_image ?? 'no image'} -> ${(r?.data ?? r)?.assets?.large_image ?? '?'}`);
      lastImage = activity.assets?.large_image; lastKey = key;
    } catch (e) {
      client.close();
      if (lastKey !== 'err') log(`cannot reach Discord: ${e.message}`);
      lastKey = 'err';
    }
  }
  const toMinute = 60_000 - (Date.now() % 60_000) + 200;
  await sleep(Math.min(toMinute, 5000));
}
