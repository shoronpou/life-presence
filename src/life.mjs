// Progress, elapsed time and wall clock, all computed from "now" on every call
// (so a laptop waking from sleep is never off).

export const BAR_PX = 832; // width of the underline and the word; the image "version" is the progress in these pixels
export const DAYS_PER_YEAR = 365.2425;

// Offset (ms) of a zone from UTC at an instant.
function offsetAt(ms, timeZone) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

// "2000-01-01", "2000-01-01T06:30" or "2000-01-01T06:30:00" read as wall-clock time in `timeZone`;
// a string that carries its own offset ("...Z", "...+09:00") is taken as is. Returns epoch ms.
export function parseBirth(text, timeZone = 'UTC') {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(String(text).trim());
  if (!m) throw new Error(`birthDate "${text}" is not YYYY-MM-DD[THH:mm[:ss]]`);
  const [, y, mo, d, h = '00', mi = '00', s = '00', off] = m;
  if (off) {
    const t = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${off.includes(':') || off === 'Z' ? off : off.slice(0, 3) + ':' + off.slice(3)}`);
    if (Number.isNaN(t)) throw new Error(`birthDate "${text}" is not a real date`);
    return t;
  }
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  if (Number.isNaN(wall) || new Date(wall).getUTCMonth() !== +mo - 1) throw new Error(`birthDate "${text}" is not a real date`);
  let t = wall - offsetAt(wall, timeZone);
  t = wall - offsetAt(t, timeZone); // second pass settles dates next to a DST change
  return t;
}

// Everything the math needs, derived once from a normalized config.
export function lifeParams(config) {
  return {
    birth: parseBirth(config.birthDate, config.birthTimezone),
    lifeMs: Number(config.lifeExpectancyYears) * DAYS_PER_YEAR * 864e5,
    timezone: config.timezone,
    progressFormat: config.progressFormat,
  };
}

export function clock(now, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });
  const parts = Object.fromEntries(fmt.formatToParts(new Date(now)).map((x) => [x.type, x.value]));
  const hh = parts.hour === '24' ? '00' : parts.hour;
  return { hhmm: hh + parts.minute, label: `${hh}:${parts.minute}`, zone: parts.timeZoneName };
}

// Percentage text, cut (never rounded) to 2 decimals: 41.769 -> "41.76", so the bar never claims more than has happened.
export function truncatePercent(p) {
  return (Math.floor(p * 1e4 + 1e-9) / 100).toFixed(2); // 1e-9 absorbs float error such as 0.29 * 1e4 = 2899.9999999999995
}

export function lifeState(now, params) {
  const lived = now - params.birth;
  const p = Math.min(Math.max(lived / params.lifeMs, 0), 1);
  const hours = Math.max(Math.floor(lived / 36e5), 0);
  return {
    p,
    pixel: Math.floor(p * BAR_PX),
    percentText: truncatePercent(p),
    progressText: params.progressFormat.replace('{percent}', truncatePercent(p)),
    hours,
    birthMs: params.birth,
    hourStart: params.birth + hours * 36e5, // a start that makes Discord's elapsed timer tick MM:SS
    ...clock(now, params.timezone),
  };
}
