import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dataDir, configPath, loadConfig, normalizeConfig, DEFAULTS } from '../src/config.mjs';
import { buildActivity } from '../src/activity.mjs';
import { lifeParams, lifeState } from '../src/life.mjs';
import { pickTip, TIPS } from '../src/tips.mjs';

test('data directory: env override, %APPDATA% on Windows, ~/.life-presence elsewhere', () => {
  assert.equal(dataDir({ LIFE_PRESENCE_HOME: path.resolve('x') }, 'linux', '/home/u'), path.resolve('x'));
  assert.equal(dataDir({ APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, 'win32', 'C:\\Users\\u'), path.join('C:\\Users\\u\\AppData\\Roaming', 'life-presence'));
  assert.equal(dataDir({}, 'linux', '/home/u'), path.join('/home/u', '.life-presence'));
  assert.equal(dataDir({}, 'win32', '/home/u'), path.join('/home/u', '.life-presence')); // no APPDATA
});

test('config lookup: env, then config.json, then config.example.json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'life-presence-cfg-'));
  fs.writeFileSync(path.join(dir, 'config.example.json'), JSON.stringify({ lifeExpectancyYears: 70 }));
  assert.equal(path.basename(configPath({}, dir)), 'config.example.json');
  assert.equal(loadConfig({}, dir).usingExample, true);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ lifeExpectancyYears: 90 }));
  assert.equal(loadConfig({}, dir).config.lifeExpectancyYears, 90);
  const custom = path.join(dir, 'custom.json');
  fs.writeFileSync(custom, '\uFEFF' + JSON.stringify({ lifeExpectancyYears: 60 }));
  const l = loadConfig({ LIFE_PRESENCE_CONFIG: custom }, dir);
  assert.equal(l.config.lifeExpectancyYears, 60); // also tolerates a BOM (PowerShell writes one)
  assert.deepEqual(l.errors, []);
});

test('the shipped example config is valid and neutral', () => {
  const raw = JSON.parse(fs.readFileSync(new URL('../config.example.json', import.meta.url), 'utf8'));
  const { config, errors } = normalizeConfig(raw);
  assert.deepEqual(errors, []);
  assert.equal(config.applicationId, '');
  assert.equal(config.tunnel, 'off');
  assert.deepEqual(Object.keys(raw).sort(), Object.keys(DEFAULTS).sort());
});

test('invalid values are reported', () => {
  const { errors } = normalizeConfig({ lifeExpectancyYears: 0, timezone: 'Mars/Base', timer: 'x', tunnel: 'ngrok', port: 'a', progressFormat: 'none', tips: [] });
  assert.equal(errors.length, 7);
});

test('activity: no image sources means no assets; tunnel gives per-minute URLs', () => {
  const { config } = normalizeConfig({ timer: 'birth' });
  const p = lifeParams(config);
  const s = lifeState(Date.parse('2026-12-06T14:41:00Z'), p);
  const bare = buildActivity(s, { config, version: 100, tip: 'TIP: x' });
  assert.equal(bare.assets, undefined);
  assert.equal(bare.timestamps.start, p.birth);
  const live = buildActivity(s, { config, tunnelUrl: 'https://t.example', version: 100, tip: 'TIP: x' });
  assert.equal(live.assets.large_image, `https://t.example/v100/${s.hhmm}.gif`);
  assert.equal(live.assets.small_image, 'https://t.example/v100/small.png');
  assert.equal(live.assets.small_text, 'TIP: x');
  assert.equal(live.assets.large_text, `${s.label} ${s.zone}`);
  const noTimer = buildActivity(s, { config: { ...config, timer: 'off' }, version: 1, tip: 't' });
  assert.equal(noTimer.timestamps, undefined);
});

test('tips: always a different one from the previous', () => {
  for (let i = 0; i < 50; i++) assert.notEqual(pickTip(TIPS[0]), TIPS[0]);
  assert.equal(pickTip('a', ['a']), 'a');
});
