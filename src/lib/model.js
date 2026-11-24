const crypto = require('crypto');
const { clampTarget, clampDayTarget, nudgeTarget, dayKey, isDayKey } = require('./time');

const HUES = ['sage', 'wheat', 'clay', 'slate', 'dusk', 'sand'];
const MAX_TAG = 40;

class GlenError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GlenError';
  }
}

function id() {
  return crypto.randomUUID();
}

function hueFor(name) {
  let h = 2166136261;
  for (const ch of name.toLowerCase()) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return HUES[(h >>> 0) % HUES.length];
}

function cleanName(raw) {
  return String(raw || '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, MAX_TAG);
}

function initialState() {
  return {
    version: 1,
    tags: [],
    sessions: [],
    dayBounds: {},
    syncRecords: {},
    grokDays: {},
    settings: {
      mode: 'up',
      showSeconds: true,
      targetMs: 25 * 60 * 1000,
      dayTargetMs: 6 * 60 * 60 * 1000,
      activeTagId: null,
      syncTarget: 'off',
      google: { clientId: '', clientSecret: '', calendarId: 'primary', tokens: null },
      grok: { apiKey: '', managementKey: '', collectionId: '' },
      syncStatus: { target: 'off', at: null, error: null },
      window: { timer: null, dashboard: null },
    },
  };
}

function asString(value) {
  return typeof value === 'string' ? value : '';
}

function cleanTokens(tokens) {
  if (!tokens || typeof tokens !== 'object') return null;
  if (typeof tokens.refreshToken !== 'string' || !tokens.refreshToken) return null;
  if (typeof tokens.accessToken !== 'string') return null;
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiry: Number(tokens.expiry) || 0,
  };
}

function cleanTag(tag) {
  const name = cleanName(tag.name);
  if (!name || typeof tag.id !== 'string') return null;
  return { id: tag.id, name, hue: HUES.includes(tag.hue) ? tag.hue : hueFor(name) };
}

function cleanSession(session) {
  if (!session || typeof session.id !== 'string') return null;
  if (typeof session.tagId !== 'string') return null;
  if (session.mode !== 'up' && session.mode !== 'down') return null;
  if (!['running', 'paused', 'done'].includes(session.status)) return null;
  if (!Array.isArray(session.segments) || session.segments.length === 0) return null;
  const segments = [];
  for (const segment of session.segments) {
    if (!segment || typeof segment.id !== 'string' || typeof segment.start !== 'number') return null;
    if (segment.end != null && typeof segment.end !== 'number') return null;
    segments.push({ id: segment.id, start: segment.start, end: segment.end ?? null });
  }
  const open = segments.filter((segment) => segment.end == null);
  if (session.status === 'running') {
    if (open.length !== 1 || segments[segments.length - 1].end != null) return null;
  } else if (open.length !== 0) return null;
  return {
    id: session.id,
    tagId: session.tagId,
    mode: session.mode,
    status: session.status,
    targetMs: session.mode === 'down' ? clampTarget(session.targetMs) : null,
    segments,
  };
}

function point(value) {
  if (!value || typeof value.x !== 'number' || typeof value.y !== 'number') return null;
  return { x: value.x, y: value.y };
}

function bounds(value) {
  if (!value || typeof value.x !== 'number' || typeof value.y !== 'number') return null;
  return {
    x: value.x,
    y: value.y,
    width: typeof value.width === 'number' ? value.width : 1180,
    height: typeof value.height === 'number' ? value.height : 860,
  };
}

function normalize(raw) {
  const base = initialState();
  if (!raw || typeof raw !== 'object') return base;
  const tags = [];
  const seen = new Set();
  if (Array.isArray(raw.tags)) {
    for (const tag of raw.tags) {
      const clean = cleanTag(tag);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      tags.push(clean);
    }
  }
  const tagIds = new Set(tags.map((tag) => tag.id));
  const sessions = [];
  if (Array.isArray(raw.sessions)) {
    for (const session of raw.sessions) {
      const clean = cleanSession(session);
      if (!clean || !tagIds.has(clean.tagId)) continue;
      sessions.push(clean);
    }
  }
  let running = 0;
  const settled = sessions.filter((session) => {
    if (session.status === 'done') return true;
    running += 1;
    return running === 1;
  });
  const incoming = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const google = incoming.google && typeof incoming.google === 'object' ? incoming.google : {};
  const grok = incoming.grok && typeof incoming.grok === 'object' ? incoming.grok : {};
  const syncStatus = incoming.syncStatus && typeof incoming.syncStatus === 'object' ? incoming.syncStatus : {};
  const windowBounds = incoming.window && typeof incoming.window === 'object' ? incoming.window : {};
  const syncTarget = ['off', 'google', 'grok'].includes(incoming.syncTarget) ? incoming.syncTarget : 'off';
  const syncRecords = {};
  if (raw.syncRecords && typeof raw.syncRecords === 'object') {
    for (const [key, record] of Object.entries(raw.syncRecords)) {
      if (!record || typeof record.googleEventId !== 'string' || !record.googleEventId) continue;
      if (typeof record.day !== 'string') continue;
      syncRecords[key] = { googleEventId: record.googleEventId, day: record.day };
    }
  }
  const grokDays = {};
  if (raw.grokDays && typeof raw.grokDays === 'object') {
    for (const [day, record] of Object.entries(raw.grokDays)) {
      if (!record || typeof record !== 'object') continue;
      grokDays[day] = {
        fileId: asString(record.fileId),
        collectionFileId: asString(record.collectionFileId),
        hash: asString(record.hash),
        syncedAt: Number(record.syncedAt) || null,
        error: asString(record.error),
      };
    }
  }
  return {
    version: 1,
    tags,
    sessions: settled,
    dayBounds: cleanDayBounds(raw.dayBounds, raw.awake),
    syncRecords,
    grokDays,
    settings: {
      mode: incoming.mode === 'down' ? 'down' : 'up',
      showSeconds: incoming.showSeconds !== false,
      targetMs: clampTarget(incoming.targetMs == null ? base.settings.targetMs : incoming.targetMs),
      dayTargetMs: incoming.dayTargetMs == null ? base.settings.dayTargetMs : clampDayTarget(incoming.dayTargetMs),
      activeTagId: tagIds.has(incoming.activeTagId) ? incoming.activeTagId : null,
      syncTarget,
      google: {
        clientId: asString(google.clientId).trim(),
        clientSecret: asString(google.clientSecret).trim(),
        calendarId: asString(google.calendarId).trim() || 'primary',
        tokens: cleanTokens(google.tokens),
      },
      grok: {
        apiKey: asString(grok.apiKey).trim(),
        managementKey: asString(grok.managementKey).trim(),
        collectionId: asString(grok.collectionId).trim(),
      },
      syncStatus: {
        target: ['off', 'google', 'grok'].includes(syncStatus.target) ? syncStatus.target : syncTarget,
        at: Number(syncStatus.at) || null,
        error: asString(syncStatus.error),
      },
      window: { timer: point(windowBounds.timer), dashboard: bounds(windowBounds.dashboard) },
    },
  };
}

function openSession(state) {
  return state.sessions.find((session) => session.status === 'running' || session.status === 'paused') || null;
}

function elapsed(session, now) {
  return session.segments.reduce((sum, segment) => {
    const end = segment.end == null ? now : segment.end;
    return sum + Math.max(0, end - segment.start);
  }, 0);
}

function replaceSession(state, session) {
  return { ...state, sessions: state.sessions.map((item) => (item.id === session.id ? session : item)) };
}

function closeOpenSegment(session, at) {
  const segments = session.segments.map((segment, index) => {
    if (index === session.segments.length - 1 && segment.end == null) return { ...segment, end: at };
    return segment;
  });
  return { ...session, segments };
}

function end(state, now) {
  const session = openSession(state);
  if (!session) return state;
  let closed = session;
  if (session.status === 'running') {
    let at = now;
    if (session.mode === 'down') {
      const closedMs = session.segments.slice(0, -1).reduce((sum, segment) => {
        return sum + Math.max(0, (segment.end ?? now) - segment.start);
      }, 0);
      const open = session.segments[session.segments.length - 1];
      const remain = Math.max(0, (session.targetMs || 0) - closedMs);
      at = Math.min(now, open.start + remain);
    }
    closed = closeOpenSegment(session, at);
  }
  const ms = elapsed(closed, closed.segments[closed.segments.length - 1].end ?? now);
  const sessions = state.sessions.filter((item) => item.id !== session.id);
  if (ms >= 1000) sessions.push({ ...closed, status: 'done' });
  return { ...state, sessions };
}

function start(state, now) {
  if (openSession(state)) throw new GlenError('Already timing.');
  const tagId = state.settings.activeTagId;
  if (!tagId || !state.tags.some((tag) => tag.id === tagId)) throw new GlenError('Name a tag first.');
  const mode = state.settings.mode;
  if (mode === 'down' && state.settings.targetMs < 1000) throw new GlenError('Set a countdown first.');
  const session = {
    id: id(),
    tagId,
    mode,
    status: 'running',
    targetMs: mode === 'down' ? state.settings.targetMs : null,
    segments: [{ id: id(), start: now, end: null }],
  };
  return { ...state, sessions: [...state.sessions, session] };
}

function pause(state, now) {
  const session = openSession(state);
  if (!session || session.status !== 'running') return state;
  return replaceSession(state, { ...closeOpenSegment(session, now), status: 'paused' });
}

function resume(state, now) {
  const session = openSession(state);
  if (!session || session.status !== 'paused') return state;
  return replaceSession(state, {
    ...session,
    status: 'running',
    segments: [...session.segments, { id: id(), start: now, end: null }],
  });
}

function dropStretch(state, from, until) {
  const session = openSession(state);
  if (!session || session.status !== 'running' || session.mode !== 'up') return state;
  if (typeof from !== 'number' || typeof until !== 'number' || !(until > from)) return state;
  const segments = [];
  let changed = false;
  for (const segment of session.segments) {
    const end = segment.end == null ? Infinity : segment.end;
    if (end <= from || segment.start >= until) {
      segments.push(segment);
      continue;
    }
    changed = true;
    if (segment.start < from) segments.push({ ...segment, end: from });
    if (end > until) {
      segments.push(segment.end == null ? { id: id(), start: until, end: null } : { id: id(), start: until, end: segment.end });
    }
  }
  if (!changed || !segments.some((segment) => segment.end == null)) return state;
  return replaceSession(state, { ...session, segments });
}

function locateSegment(state, segmentId) {
  for (const session of state.sessions) {
    const segment = session.segments.find((item) => item.id === segmentId);
    if (segment) return { session, segment };
  }
  return null;
}

function statusFor(session, segments) {
  if (!segments.some((segment) => segment.end == null)) return session.status === 'paused' ? 'paused' : 'done';
  if (segments[segments.length - 1].end == null) return session.status === 'paused' ? 'paused' : 'running';
  return 'done';
}

function putSession(state, session, segments, now) {
  const sessions = state.sessions.filter((item) => item.id !== session.id);
  if (!segments.length) return { ...state, sessions };
  const status = statusFor(session, segments);
  const next = { ...session, segments, status };
  if (status === 'done' && elapsed(next, now) < 1000) return { ...state, sessions };
  sessions.push(next);
  return { ...state, sessions };
}

function deleteBlock(state, segmentId, now) {
  const found = locateSegment(state, segmentId);
  if (!found) throw new GlenError('That block is gone.');
  const segments = found.session.segments.filter((segment) => segment.id !== segmentId);
  return putSession(state, found.session, segments, now);
}

function retagBlock(state, segmentId, rawName) {
  const name = cleanName(rawName);
  if (!name) throw new GlenError('Name a tag first.');
  const found = locateSegment(state, segmentId);
  if (!found) throw new GlenError('That block is gone.');
  let tags = state.tags;
  let tag = tags.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!tag) {
    tag = { id: id(), name, hue: hueFor(name) };
    tags = [...tags, tag];
  }
  if (found.session.tagId === tag.id && tags === state.tags) return state;
  const segment = found.segment;
  const rest = found.session.segments.filter((item) => item.id !== segmentId);
  if (!rest.length) {
    const sessions = state.sessions.map((session) => (
      session.id === found.session.id ? { ...session, tagId: tag.id } : session
    ));
    const activeTagId = segment.end == null ? tag.id : state.settings.activeTagId;
    return { ...state, tags, sessions, settings: { ...state.settings, activeTagId } };
  }
  let sessions = state.sessions.filter((session) => session.id !== found.session.id);
  const restStatus = statusFor(found.session, rest);
  const restSession = { ...found.session, segments: rest, status: restStatus };
  if (!(restStatus === 'done' && elapsed(restSession, rest[rest.length - 1].end || 0) < 1000)) sessions.push(restSession);
  const open = segment.end == null;
  sessions.push({
    id: id(),
    tagId: tag.id,
    mode: found.session.mode,
    status: open ? 'running' : 'done',
    targetMs: found.session.mode === 'down' ? found.session.targetMs : null,
    segments: [segment],
  });
  const activeTagId = open ? tag.id : state.settings.activeTagId;
  return { ...state, tags, sessions, settings: { ...state.settings, activeTagId } };
}

function fillGap(state, start, end, rawName, now) {
  const name = cleanName(rawName);
  if (!name) throw new GlenError('Name a tag first.');
  if (typeof start !== 'number' || typeof end !== 'number' || !(end > start)) {
    throw new GlenError('End has to be after the start.');
  }
  if (end - start < 1000) throw new GlenError('That stretch is too short.');
  if (start > now + 60000 || end > now + 60000) throw new GlenError('That time has not happened yet.');
  let tags = state.tags;
  let tag = tags.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!tag) {
    tag = { id: id(), name, hue: hueFor(name) };
    tags = [...tags, tag];
  }
  const session = {
    id: id(),
    tagId: tag.id,
    mode: 'up',
    status: 'done',
    targetMs: null,
    segments: [{ id: id(), start, end }],
  };
  return { ...state, tags, sessions: [...state.sessions, session] };
}

function setDayBounds(state, day, start, end) {
  if (!isDayKey(day)) throw new GlenError('Unknown day.');
  const dayBounds = { ...(state.dayBounds || {}) };
  if (start == null && end == null) {
    if (!(day in dayBounds)) return state;
    delete dayBounds[day];
    return { ...state, dayBounds };
  }
  if (typeof start !== 'number' || typeof end !== 'number' || dayKey(start) !== day || dayKey(end) !== day) {
    throw new GlenError('Use a time like 07:30.');
  }
  if (end <= start) throw new GlenError('End has to be after the start.');
  const prev = dayBounds[day];
  if (prev && prev.start === start && prev.end === end) return state;
  dayBounds[day] = { start, end };
  return { ...state, dayBounds };
}

function cleanDayBounds(raw, awake) {
  const dayBounds = {};
  if (raw && typeof raw === 'object') {
    for (const [day, value] of Object.entries(raw)) {
      if (!isDayKey(day) || !value || typeof value !== 'object') continue;
      const item = {};
      const start = Number(value.start);
      const end = Number(value.end);
      if (Number.isFinite(start) && dayKey(start) === day) item.start = start;
      if (Number.isFinite(end) && dayKey(end) === day) item.end = end;
      if (item.start != null && item.end != null && item.end <= item.start) continue;
      if (item.start == null && item.end == null) continue;
      dayBounds[day] = item;
    }
  }
  if (awake && typeof awake === 'object') {
    for (const [day, value] of Object.entries(awake)) {
      if (dayBounds[day] || !isDayKey(day)) continue;
      const ms = Number(value);
      if (!Number.isFinite(ms) || dayKey(ms) !== day) continue;
      dayBounds[day] = { start: ms };
    }
  }
  return dayBounds;
}

function moveBlock(state, segmentId, patch, now) {
  const found = locateSegment(state, segmentId);
  if (!found) throw new GlenError('That block is gone.');
  const nextStart = patch.start == null ? found.segment.start : patch.start;
  if (patch.end === null && found.segment.end != null) throw new GlenError('That block has already ended.');
  const nextEnd = patch.end === undefined ? found.segment.end : patch.end;
  if (nextEnd != null && nextEnd <= nextStart) throw new GlenError('End has to be after the start.');
  if (nextStart > now + 60000 || (nextEnd != null && nextEnd > now + 60000)) {
    throw new GlenError('That time has not happened yet.');
  }
  const segments = found.session.segments.map((segment) => (
    segment.id === segmentId ? { ...segment, start: nextStart, end: nextEnd } : segment
  ));
  return putSession(state, found.session, segments, now);
}

function tick(state, now) {
  const session = openSession(state);
  if (!session || session.status !== 'running' || session.mode !== 'down') return state;
  if (elapsed(session, now) < session.targetMs) return state;
  return end(state, now);
}

function setMode(state, mode) {
  if (mode !== 'up' && mode !== 'down') throw new GlenError('Unknown mode.');
  if (openSession(state)) throw new GlenError('End this block before switching.');
  if (state.settings.mode === mode) return state;
  return { ...state, settings: { ...state.settings, mode } };
}

function setShowSeconds(state, show) {
  const value = Boolean(show);
  if (state.settings.showSeconds === value) return state;
  return { ...state, settings: { ...state.settings, showSeconds: value } };
}

function setDayTarget(state, ms) {
  const dayTargetMs = clampDayTarget(ms);
  if (state.settings.dayTargetMs === dayTargetMs) return state;
  return { ...state, settings: { ...state.settings, dayTargetMs } };
}

function setTarget(state, ms) {
  const open = openSession(state);
  if (open && open.mode === 'down') throw new GlenError('The countdown is already going.');
  const targetMs = clampTarget(ms);
  if (state.settings.targetMs === targetMs) return state;
  return { ...state, settings: { ...state.settings, targetMs } };
}

function nudge(state, group, delta) {
  return setTarget(state, nudgeTarget(state.settings.targetMs, group, delta));
}

function commitTag(state, rawName, now) {
  const name = cleanName(rawName);
  if (!name) throw new GlenError('Name a tag first.');
  let next = state;
  let tag = next.tags.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!tag) {
    tag = { id: id(), name, hue: hueFor(name) };
    next = { ...next, tags: [...next.tags, tag] };
  }
  next = { ...next, settings: { ...next.settings, activeTagId: tag.id } };
  const open = openSession(next);
  if (!open || open.tagId === tag.id) return next;
  const wasRunning = open.status === 'running';
  next = end(next, now);
  if (wasRunning) next = start(next, now);
  return next;
}

function setSyncTarget(state, target) {
  if (!['off', 'google', 'grok'].includes(target)) throw new GlenError('Unknown sync choice.');
  if (state.settings.syncTarget === target) return state;
  return {
    ...state,
    settings: {
      ...state.settings,
      syncTarget: target,
      syncStatus: { target, at: state.settings.syncStatus?.at || null, error: null },
    },
  };
}

function saveGoogleClient(state, input) {
  const google = { ...state.settings.google };
  if (Object.prototype.hasOwnProperty.call(input, 'clientId')) google.clientId = asString(input.clientId).trim();
  if (typeof input.clientSecret === 'string' && input.clientSecret.trim()) google.clientSecret = input.clientSecret.trim();
  if (typeof input.calendarId === 'string') google.calendarId = input.calendarId.trim() || 'primary';
  return { ...state, settings: { ...state.settings, google } };
}

function setGoogleTokens(state, tokens) {
  return {
    ...state,
    settings: { ...state.settings, google: { ...state.settings.google, tokens: cleanTokens(tokens) } },
  };
}

function clearGoogleTokens(state) {
  if (!state.settings.google.tokens) return state;
  return setGoogleTokens(state, null);
}

function forgetGoogle(state) {
  return {
    ...state,
    settings: {
      ...state.settings,
      google: { clientId: '', clientSecret: '', calendarId: 'primary', tokens: null },
      syncStatus: { target: state.settings.syncTarget, at: state.settings.syncStatus?.at || null, error: null },
    },
  };
}

function saveGrok(state, input) {
  const grok = { ...state.settings.grok };
  if (input.clearApiKey) grok.apiKey = '';
  else if (typeof input.apiKey === 'string' && input.apiKey.trim()) grok.apiKey = input.apiKey.trim();
  if (input.clearManagementKey) grok.managementKey = '';
  else if (typeof input.managementKey === 'string' && input.managementKey.trim()) grok.managementKey = input.managementKey.trim();
  if (typeof input.collectionId === 'string') grok.collectionId = input.collectionId.trim();
  return { ...state, settings: { ...state.settings, grok } };
}

function setSyncStatus(state, patch) {
  return {
    ...state,
    settings: {
      ...state.settings,
      syncStatus: {
        target: patch.target || state.settings.syncTarget,
        at: patch.at === undefined ? state.settings.syncStatus?.at || null : patch.at,
        error: patch.error || null,
      },
    },
  };
}

module.exports = {
  GlenError,
  HUES,
  hueFor,
  id,
  initialState,
  normalize,
  openSession,
  elapsed,
  end,
  start,
  pause,
  resume,
  dropStretch,
  deleteBlock,
  retagBlock,
  moveBlock,
  fillGap,
  setDayBounds,
  tick,
  setMode,
  setShowSeconds,
  setDayTarget,
  setTarget,
  nudge,
  commitTag,
  setSyncTarget,
  saveGoogleClient,
  setGoogleTokens,
  clearGoogleTokens,
  forgetGoogle,
  saveGrok,
  setSyncStatus,
  cleanName,
};
