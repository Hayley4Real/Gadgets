const {
  dayKey, weekDays, headingFor, weekdayShort, formatLoose, formatStopwatch, flipGroups, formatHM,
} = require('./time');
const { openSession, elapsed } = require('./model');
const { dayView } = require('./aggregate');

function timerView(state, now) {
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
  const displayMs = session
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
    countdownEditable: !open && mode === 'down',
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

module.exports = { timerView, dashboardView, statusLine };
