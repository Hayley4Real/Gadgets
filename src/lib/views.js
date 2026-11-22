const {
  dayKey, weekDays, headingFor, weekdayShort, formatLoose, formatStopwatch, flipGroups, formatHM, formatDayTarget,
} = require('./time');
const { openSession, elapsed } = require('./model');
const { dayView } = require('./aggregate');
const { dayBounds } = require('./meetings');

function timerView(state, now, live = {}) {
  const open = openSession(state);
  let session = null;
  if (open) {
    const elapsedMs = elapsed(open, now);
    session = {
      status: open.status,
      mode: open.mode,
      tagId: open.tagId,
      elapsedMs,
      remainingMs: open.mode === 'down' ? Math.max(0, (open.targetMs || 0) - elapsedMs) : null,
      targetMs: open.targetMs,
    };
  }
  const mode = open ? open.mode : state.settings.mode;
  const done = !open && mode === 'down' && live.countdownDone ? live.countdownDone : null;
  const displayMs = done
    ? 0
    : session
      ? (mode === 'down' ? session.remainingMs : session.elapsedMs)
      : (mode === 'down' ? state.settings.targetMs : 0);
  return {
    sentAt: now,
    mode,
    showSeconds: state.settings.showSeconds,
    targetMs: state.settings.targetMs,
    activeTagId: state.settings.activeTagId,
    tags: state.tags.map((tag) => ({ id: tag.id, name: tag.name })),
    session,
    locked: Boolean(open),
    countdownEditable: !open && mode === 'down' && !done,
    done: Boolean(done),
    doneTag: done ? done.name || '' : '',
    face: mode === 'down'
      ? { kind: 'flip', groups: flipGroups(displayMs, state.settings.showSeconds) }
      : { kind: 'plain', text: formatStopwatch(displayMs) },
  };
}

function statusLine(state, live = {}) {
  if (live.syncing) return 'Syncing…';
  const status = state.settings.syncStatus || {};
  const target = state.settings.syncTarget;
  if (status.error && status.target === target) return status.error;
  if (target === 'off') return 'Saved on this Mac.';
  if (target === 'google') {
    if (live.googleConnecting) return 'Waiting for the browser…';
    if (!state.settings.google.tokens?.refreshToken) return 'Add a Desktop client, then connect.';
    if (status.at && status.target === 'google') return `Calendar updated ${formatHM(status.at)}.`;
    return 'Connected. Blocks sync when they end.';
  }
  if (!state.settings.grok.apiKey) return 'Add your xAI API key.';
  if (status.at && status.target === 'grok') return `Grok updated ${formatHM(status.at)}.`;
  return 'Key saved. The day syncs when a block ends.';
}

function withPercents(rows, totalMs) {
  return rows.map((row) => ({
    tagId: row.tagId,
    name: row.name,
    hue: row.hue,
    totalMs: row.totalMs,
    totalLabel: row.totalLabel || formatLoose(row.totalMs),
    percent: totalMs ? Math.round((row.totalMs / totalMs) * 100) : 0,
  }));
}

function combineShare(days) {
  const map = new Map();
  for (const day of days) {
    for (const tag of day.tags) {
      const existing = map.get(tag.tagId);
      if (existing) existing.totalMs += tag.totalMs;
      else map.set(tag.tagId, { tagId: tag.tagId, name: tag.name, hue: tag.hue, totalMs: tag.totalMs });
    }
  }
  const rows = [...map.values()].sort((a, b) => b.totalMs - a.totalMs || a.name.localeCompare(b.name));
  const totalMs = rows.reduce((sum, row) => sum + row.totalMs, 0);
  return {
    totalMs,
    totalLabel: totalMs ? formatLoose(totalMs) : '0m',
    tags: withPercents(rows, totalMs),
  };
}

function clipInterval(start, end, bounds) {
  const from = Math.max(start, bounds.start);
  const to = Math.min(end, bounds.end);
  if (!(to > from)) return null;
  return { start: from, end: to };
}

function hourMarks(start, end) {
  const marks = [];
  const span = end - start || 1;
  const cursor = new Date(start);
  while (cursor.getTime() <= end + 500 && marks.length < 30) {
    const at = cursor.getTime();
    const hour = cursor.getHours();
    const label = at === end && hour === 0 && at !== start ? '24' : String(hour);
    marks.push({ label, left: ((at - start) / span) * 100 });
    cursor.setHours(cursor.getHours() + 1);
  }
  return marks;
}

function place(start, end, window) {
  const span = window.end - window.start || 1;
  const left = ((Math.max(start, window.start) - window.start) / span) * 100;
  const right = ((Math.min(end, window.end) - window.start) / span) * 100;
  return { left, width: Math.max(0, right - left) };
}

function timelineFor(day, blocks, meetings, tags) {
  const bounds = dayBounds(day);
  const byId = new Map((tags || []).map((tag) => [tag.tagId, tag]));
  const bars = [];
  for (const block of blocks || []) {
    const slice = clipInterval(block.start, block.end, bounds);
    if (!slice) continue;
    const tag = byId.get(block.tagId);
    bars.push({
      key: block.key,
      name: tag ? tag.name : 'untagged',
      hue: tag ? tag.hue : 'slate',
      label: block.open && block.end === slice.end ? `${formatHM(slice.start)}–now` : `${formatHM(slice.start)}–${formatHM(slice.end)}`,
      startLabel: formatHM(slice.start),
      endLabel: block.open && block.end === slice.end ? 'now' : formatHM(slice.end),
      start: slice.start,
      end: slice.end,
    });
  }
  const shown = [];
  for (const meeting of meetings || []) {
    if (!meeting || typeof meeting.start !== 'number' || typeof meeting.end !== 'number') continue;
    const slice = clipInterval(meeting.start, meeting.end, bounds);
    if (!slice) continue;
    shown.push({
      title: String(meeting.title || 'Busy'),
      label: `${formatHM(slice.start)}–${formatHM(slice.end)}`,
      start: slice.start,
      end: slice.end,
    });
  }
  if (!bars.length && !shown.length) return null;
  const points = [...bars, ...shown].flatMap((item) => [item.start, item.end]);
  const earliest = new Date(Math.min(...points));
  earliest.setMinutes(0, 0, 0);
  const latest = new Date(Math.max(...points));
  if (latest.getMinutes() || latest.getSeconds() || latest.getMilliseconds()) latest.setHours(latest.getHours() + 1, 0, 0, 0);
  const windowStart = earliest.getTime();
  let windowEnd = latest.getTime();
  if (windowEnd <= windowStart) windowEnd = windowStart + 60 * 60 * 1000;
  const window = { start: windowStart, end: windowEnd };
  return {
    hours: hourMarks(windowStart, windowEnd),
    bars: bars.map((bar) => ({
      key: bar.key,
      name: bar.name,
      hue: bar.hue,
      label: bar.label,
      startLabel: bar.startLabel,
      endLabel: bar.endLabel,
      ...place(bar.start, bar.end, window),
    })),
    meetings: shown.map((mark) => ({ title: mark.title, label: mark.label, ...place(mark.start, mark.end, window) })),
  };
}

function dashboardView(state, day, now, live = {}) {
  const today = dayKey(now);
  const selected = day || today;
  const days = weekDays(selected).map((key) => dayView(state, key, now));
  const detail = days.find((item) => item.day === selected) || dayView(state, selected, now);
  const week = days.map((view) => ({
    day: view.day,
    totalMs: view.totalMs,
    totalLabel: view.totalMs ? formatLoose(view.totalMs) : '',
    weekday: weekdayShort(view.day),
    selected: view.day === selected,
    today: view.day === today,
  }));
  const peakMs = week.reduce((max, item) => Math.max(max, item.totalMs), 0);
  const dayTargetMs = state.settings.dayTargetMs ?? (6 * 60 * 60 * 1000);
  const scaleMs = Math.max(peakMs, dayTargetMs, 1);
  const meetingItems = live.meetingsDay === selected && Array.isArray(live.meetings) ? live.meetings : [];
  return {
    sentAt: now,
    today,
    heading: headingFor(selected),
    day: detail.day,
    totalMs: detail.totalMs,
    totalLabel: detail.totalMs ? detail.totalLabel : 'Nothing yet',
    tags: detail.tags,
    dayShare: {
      totalMs: detail.totalMs,
      totalLabel: detail.totalMs ? detail.totalLabel : '0m',
      tags: withPercents(detail.tags, detail.totalMs),
    },
    weekShare: combineShare(days),
    peakMs,
    dayTargetMs,
    dayTargetLabel: formatDayTarget(dayTargetMs),
    scaleMs,
    timeline: timelineFor(selected, detail.blocks, meetingItems, detail.tags),
    meetingsError: live.meetingsDay === selected ? (live.meetingsError || null) : null,
    week,
    sync: {
      target: state.settings.syncTarget,
      statusLine: statusLine(state, live),
      error: state.settings.syncStatus?.target === state.settings.syncTarget
        ? (state.settings.syncStatus.error || null)
        : null,
      syncing: Boolean(live.syncing),
      dataPath: live.dataPath || '',
      google: {
        clientId: state.settings.google.clientId || '',
        secretSet: Boolean(state.settings.google.clientSecret),
        connected: Boolean(state.settings.google.tokens?.refreshToken),
        calendarId: state.settings.google.calendarId || 'primary',
        connecting: Boolean(live.googleConnecting),
      },
      grok: {
        apiKeySet: Boolean(state.settings.grok.apiKey),
        managementKeySet: Boolean(state.settings.grok.managementKey),
        collectionId: state.settings.grok.collectionId || '',
      },
    },
  };
}

module.exports = { timerView, dashboardView, statusLine, timelineFor };
