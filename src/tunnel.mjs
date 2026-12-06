// Optional Cloudflare Quick Tunnel (free, no account; the URL changes on every start).
// Discord only loads images from public URLs, so this is what lets it fetch the clock image from your machine.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export function findCloudflared(env = process.env) {
  const candidates = [
    env.CLOUDFLARED,
    path.join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
    'C:/Program Files (x86)/cloudflared/cloudflared.exe',
    'C:/Program Files/cloudflared/cloudflared.exe',
  ];
  return candidates.find((c) => c && fs.existsSync(c)) ?? 'cloudflared'; // otherwise rely on PATH
}

export function createTunnel({ port, log }) {
  const t = { proc: null, url: null, ok: false };
  let checkedAt = 0, fails = 0;
  const reset = () => { t.proc = null; t.url = null; t.ok = false; };

  // Open (want = true) or close (want = false) the tunnel.
  t.sync = (want) => {
    if (!want && t.proc) { log('closing tunnel'); t.proc.kill(); reset(); }
    if (!want || t.proc) return;
    log('opening tunnel');
    const p = spawn(findCloudflared(), ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { windowsHide: true });
    t.proc = p;
    const onData = (d) => { const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(d)); if (m && !t.url) { t.url = m[0]; log(`tunnel ${t.url}`); } };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    p.on('error', (e) => log(`cannot start cloudflared: ${e.message}`));
    p.on('exit', (code) => { log(`tunnel exited (${code})`); if (t.proc === p) reset(); });
  };

  // A Quick Tunnel can stay alive while no longer reachable. Probe it from outside every 5 minutes;
  // after 3 failures in a row, kill it so that sync() opens a fresh one.
  t.check = async (version) => {
    if (!t.url) return;
    if (t.ok && Date.now() - checkedAt < 300_000) return;
    checkedAt = Date.now();
    let ok = false;
    try { ok = (await fetch(`${t.url}/v${version}/small.png`, { method: 'HEAD', signal: AbortSignal.timeout(15_000) })).ok; } catch { /* DNS not ready yet, or down */ }
    if (ok) { if (!t.ok) log('tunnel reachable'); t.ok = true; fails = 0; return; }
    if (!t.ok) return; // just opened; DNS needs a moment
    if (++fails >= 3) { log('tunnel unreachable 3 times, reopening'); fails = 0; t.proc?.kill(); }
    else checkedAt = Date.now() - 240_000; // retry in one minute
  };

  t.stop = () => { t.proc?.kill(); };
  return t;
}
