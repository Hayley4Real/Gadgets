const { formatStopwatch, countdownSeconds, flipGroups, setClockDigit, compactClock } = require('../renderer/clock');

const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;

function pad(n) {
  return String(n).padStart(2, '0');
}

function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function isDayKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function shiftDay(day, delta) {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + delta).getTime());
}

function startOfNextLocalDay(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

function splitLocalDays(start, end) {
  const slices = [];
  let cursor = start;
  while (cursor < end) {
    const sliceEnd = Math.min(end, startOfNextLocalDay(cursor));
    if (sliceEnd > cursor) slices.push({ day: dayKey(cursor), start: cursor, end: sliceEnd });
    if (sliceEnd <= cursor) break;
    cursor = sliceEnd;
  }
  return slices;
}

function weekDays(day) {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const mondayOffset = (date.getDay() + 6) % 7;
  const monday = new Date(y, m - 1, d - mondayOffset);
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    days.push(dayKey(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i).getTime()));
  }
  return days;
}

function formatHM(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nudgeTarget(targetMs, group, delta) {
  const total = Math.max(0, Math.round(Number(targetMs) / 1000));
  let h = Math.floor(total / 3600);
  let m = Math.floor((total % 3600) / 60);
  let s = total % 60;
  const step = (n, max) => Math.min(max, Math.max(0, n + delta));
  if (group === 'h') h = step(h, 99);
  else if (group === 'm') m = step(m, 59);
  else if (group === 's') s = step(s, 59);
  else return clampTarget(targetMs);
  return (h * 3600 + m * 60 + s) * 1000;
}

function clampTarget(ms) {
  const n = Math.round(Number(ms) || 0);
  return Math.min(MAX_SECONDS * 1000, Math.max(0, n));
}

function formatLoose(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function formatBlock(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return m ? `${h}h ${m}m` : `${h}h`;
  if (m) return s ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

function toRfc3339(ms) {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function timeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function headingFor(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

function weekdayShort(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
}

module.exports = {
  MAX_SECONDS,
  pad,
  dayKey,
  isDayKey,
  shiftDay,
  splitLocalDays,
  weekDays,
  formatHM,
  formatStopwatch,
  countdownSeconds,
  flipGroups,
  setClockDigit,
  compactClock,
  nudgeTarget,
  clampTarget,
  formatLoose,
  formatBlock,
  toRfc3339,
  timeZone,
  headingFor,
  weekdayShort,
};
