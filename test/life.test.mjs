import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBirth, lifeParams, lifeState, clock, truncatePercent, BAR_PX, DAYS_PER_YEAR } from '../src/life.mjs';

const cfg = (over = {}) => ({ birthDate: '2000-01-01T00:00:00', birthTimezone: 'UTC', lifeExpectancyYears: 80, timezone: 'America/New_York', progressFormat: 'Progress {percent}%', ...over });
const params = (over) => lifeParams(cfg(over));
const YEAR_MS = DAYS_PER_YEAR * 864e5;

test('progress is 0 at birth and before birth', () => {
  const p = params();
  assert.equal(lifeState(p.birth, p).p, 0);
  assert.equal(lifeState(p.birth, p).progressText, 'Progress 0.00%');
  assert.equal(lifeState(p.birth - 5 * YEAR_MS, p).p, 0);
  assert.equal(lifeState(p.birth - 5 * YEAR_MS, p).hours, 0);
});

test('progress is half at half the life expectancy and clamps to 100% afterwards', () => {
  const p = params();
  const half = lifeState(p.birth + 40 * YEAR_MS, p);
  assert.equal(half.p, 0.5);
  assert.equal(half.progressText, 'Progress 50.00%');
  assert.equal(half.pixel, BAR_PX / 2);
  const over = lifeState(p.birth + 95 * YEAR_MS, p);
  assert.equal(over.p, 1);
  assert.equal(over.progressText, 'Progress 100.00%');
  assert.equal(over.pixel, BAR_PX);
});

test('the percentage is truncated to 2 decimals, never rounded up', () => {
  assert.equal(truncatePercent(0.417699), '41.76'); // rounding would give 41.77
  assert.equal(truncatePercent(0.4177), '41.77');
  assert.equal(truncatePercent(0.999999), '99.99');
  assert.equal(truncatePercent(0.29), '29.00'); // 0.29 * 1e4 is 2899.9999999999995 in floating point
  assert.equal(truncatePercent(0.07), '7.00');
  const p = params({ lifeExpectancyYears: 100 });
  const s = lifeState(p.birth + 0.417699 * p.lifeMs, p);
  assert.equal(s.progressText, 'Progress 41.76%');
});

test('progressFormat is applied', () => {
  const p = params({ progressFormat: '{percent}% done' });
  assert.equal(lifeState(p.birth + 0.1 * p.lifeMs, p).progressText, '10.00% done');
});

test('whole hours lived and the elapsed-timer start', () => {
  const p = params();
  const s = lifeState(p.birth + 25.5 * 36e5, p);
  assert.equal(s.hours, 25);
  assert.equal(s.hourStart, p.birth + 25 * 36e5);
  assert.equal(s.birthMs, p.birth);
});

test('the image version (pixel) advances with progress', () => {
  const p = params({ lifeExpectancyYears: 100 });
  const px = (frac) => lifeState(p.birth + frac * p.lifeMs, p).pixel;
  assert.equal(px(0.25), 208);
  assert.ok(px(0.2501) >= px(0.25));
});

test('birth date: wall-clock time in a zone, with and without DST', () => {
  assert.equal(new Date(parseBirth('2000-01-01', 'UTC')).toISOString(), '2000-01-01T00:00:00.000Z');
  assert.equal(new Date(parseBirth('2000-01-01T00:00', 'Asia/Tokyo')).toISOString(), '1999-12-31T15:00:00.000Z');
  assert.equal(new Date(parseBirth('2000-01-01T12:00', 'America/New_York')).toISOString(), '2000-01-01T17:00:00.000Z'); // EST, UTC-5
  assert.equal(new Date(parseBirth('2000-07-01T12:00', 'America/New_York')).toISOString(), '2000-07-01T16:00:00.000Z'); // EDT, UTC-4
  assert.equal(new Date(parseBirth('2000-07-01T12:00:00+09:00', 'America/New_York')).toISOString(), '2000-07-01T03:00:00.000Z'); // explicit offset wins
  assert.equal(new Date(parseBirth('2000-07-01T12:00:00Z', 'Asia/Tokyo')).toISOString(), '2000-07-01T12:00:00.000Z');
});

test('birth date: bad input is rejected', () => {
  assert.throws(() => parseBirth('01/02/2000'), /birthDate/);
  assert.throws(() => parseBirth('2001-02-30'), /real date/);
  assert.throws(() => parseBirth('yesterday'), /birthDate/);
});

test('clock follows New York across the spring DST change (2026-03-08)', () => {
  const at = (iso) => clock(Date.parse(iso), 'America/New_York');
  assert.deepEqual(at('2026-03-08T06:59:00Z'), { hhmm: '0159', label: '01:59', zone: 'EST' });
  assert.deepEqual(at('2026-03-08T07:00:00Z'), { hhmm: '0300', label: '03:00', zone: 'EDT' });
});

test('clock follows New York across the autumn DST change (2026-11-01)', () => {
  const at = (iso) => clock(Date.parse(iso), 'America/New_York');
  assert.deepEqual(at('2026-11-01T05:30:00Z'), { hhmm: '0130', label: '01:30', zone: 'EDT' }); // first 01:30
  assert.deepEqual(at('2026-11-01T06:30:00Z'), { hhmm: '0130', label: '01:30', zone: 'EST' }); // the repeated 01:30
});

test('clock at midnight is 00:00, never 24:00; zones without DST stay fixed', () => {
  assert.equal(clock(Date.parse('2026-06-15T04:00:00Z'), 'America/New_York').hhmm, '0000');
  assert.equal(clock(Date.parse('2026-01-15T15:00:00Z'), 'Asia/Tokyo').hhmm, '0000');
  assert.equal(clock(Date.parse('2026-07-15T15:00:00Z'), 'Asia/Tokyo').hhmm, '0000');
  assert.equal(clock(Date.parse('2026-12-31T23:59:59Z'), 'UTC').label, '23:59');
});

test('lifeState carries the clock of the configured zone', () => {
  const p = params({ timezone: 'Asia/Tokyo' });
  const s = lifeState(Date.parse('2026-12-06T00:00:00Z'), p);
  assert.equal(s.label, '09:00');
});
