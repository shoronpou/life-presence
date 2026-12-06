// Where things live (data directory, config file) and how a config is validated.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, '..');

// Bump when the drawing changes: old renders are then ignored and Discord's image cache is not hit.
export const DESIGN = 'ink-1';

export const DEFAULTS = Object.freeze({
  applicationId: '',
  birthDate: '1995-01-01T00:00:00',
  birthTimezone: 'UTC',
  lifeExpectancyYears: 80,
  timezone: 'America/New_York',
  timer: 'hour', // "hour" | "birth" | "off"
  progressFormat: 'Progress {percent}%',
  tips: null, // null = built-in list
  tunnel: 'off', // "off" | "cloudflared"
  port: 47871,
  fallbackLargeImage: null,
  fallbackSmallImage: null,
});

// LIFE_PRESENCE_HOME > %APPDATA%\life-presence (Windows) > ~/.life-presence
export function dataDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.LIFE_PRESENCE_HOME) return path.resolve(env.LIFE_PRESENCE_HOME);
  if (platform === 'win32' && env.APPDATA) return path.join(env.APPDATA, 'life-presence');
  return path.join(home, '.life-presence');
}

export const renderRoot = (dir = dataDir()) => path.join(dir, 'renders', DESIGN);

// LIFE_PRESENCE_CONFIG > ./config.json > ./config.example.json
export function configPath(env = process.env, root = REPO_ROOT) {
  const candidates = [env.LIFE_PRESENCE_CONFIG, path.join(root, 'config.json'), path.join(root, 'config.example.json')];
  return candidates.find((c) => c && fs.existsSync(c));
}

export function isValidTimeZone(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

// Merge with defaults and check the values that would otherwise fail later and confusingly.
export function normalizeConfig(raw = {}) {
  const c = { ...DEFAULTS, ...raw };
  const errors = [];
  if (!(Number(c.lifeExpectancyYears) > 0)) errors.push('lifeExpectancyYears must be a positive number');
  if (!isValidTimeZone(c.timezone)) errors.push(`timezone "${c.timezone}" is not an IANA time zone`);
  if (!isValidTimeZone(c.birthTimezone)) errors.push(`birthTimezone "${c.birthTimezone}" is not an IANA time zone`);
  if (!['birth', 'hour', 'off'].includes(c.timer)) errors.push('timer must be "birth", "hour" or "off"');
  if (!['off', 'cloudflared'].includes(c.tunnel)) errors.push('tunnel must be "off" or "cloudflared"');
  if (!Number.isInteger(c.port) || c.port < 0 || c.port > 65535) errors.push('port must be an integer 0-65535');
  if (!String(c.progressFormat).includes('{percent}')) errors.push('progressFormat must contain {percent}');
  if (c.tips !== null && !(Array.isArray(c.tips) && c.tips.length && c.tips.every((t) => typeof t === 'string'))) errors.push('tips must be null or a non-empty array of strings');
  return { config: c, errors };
}

export function loadConfig(env = process.env, root = REPO_ROOT) {
  const file = configPath(env, root);
  let raw = {};
  const errors = [];
  if (file) {
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
    catch (e) { errors.push(`cannot read ${file}: ${e.message}`); }
  }
  const n = normalizeConfig(raw);
  return { config: n.config, file, usingExample: !!file && path.basename(file) === 'config.example.json', errors: [...errors, ...n.errors] };
}
