// Bangkok has no daylight saving: its clock is UTC+7 all year, so a shift by a fixed offset gives its wall-clock day.
export const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

const bangkokClock = (when) => new Date(when.getTime() + BANGKOK_OFFSET_MS);

// The Bangkok day a moment falls on, as 2026-12-26.
export const bangkokDay = (when) => bangkokClock(when).toISOString().slice(0, 10);

// The Bangkok day and the time of day (HHMMSS), for names of files a run writes.
export function bangkokParts(when = new Date()) {
  const clock = bangkokClock(when);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: bangkokDay(when),
    time: `${pad(clock.getUTCHours())}${pad(clock.getUTCMinutes())}${pad(clock.getUTCSeconds())}`,
  };
}
