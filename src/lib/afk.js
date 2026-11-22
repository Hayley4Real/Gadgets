const model = require('./model');

const IDLE_MS = 5 * 60 * 1000;
const BACK_MS = 5000;

function fresh() {
  return {
    suspend: false,
    lock: false,
    awaySince: null,
    idleFrom: null,
    idleFloor: null,
    pending: null,
    asking: false,
  };
}

function runningUp(state) {
  const session = model.openSession(state);
  if (!session || session.status !== 'running' || session.mode !== 'up') return null;
  return session;
}

function onPower(track, event, now, state) {
  if (event !== 'suspend' && event !== 'resume' && event !== 'lock' && event !== 'unlock') {
    return { track, drop: null };
  }
  const next = { ...track };
  if (event === 'suspend') next.suspend = true;
  else if (event === 'resume') next.suspend = false;
  else if (event === 'lock') next.lock = true;
  else next.lock = false;

  const session = runningUp(state);
  const away = next.suspend || next.lock;
  if (away) {
    if (next.awaySince == null && session) {
      next.awaySince = now;
      if (next.idleFrom != null && !next.pending && !next.asking && now > next.idleFrom) {
        next.pending = { from: next.idleFrom, until: now, sessionId: session.id };
        next.idleFrom = null;
      }
    }
    return { track: next, drop: null };
  }
  if (next.awaySince == null) return { track: next, drop: null };
  const drop = session && now > next.awaySince
    ? { from: next.awaySince, until: now, sessionId: session.id }
    : null;
  next.awaySince = null;
  next.idleFrom = null;
  next.idleFloor = now;
  return { track: next, drop };
}

function onIdle(track, now, idleMs, state) {
  const session = runningUp(state);
  if (!session) {
    if (track.asking) return { track, ask: false };
    if (track.idleFrom == null && track.idleFloor == null && track.pending == null) return { track, ask: false };
    return { track: { ...track, idleFrom: null, idleFloor: null, pending: null }, ask: false };
  }
  if (track.suspend || track.lock || track.awaySince != null || track.asking || track.pending) {
    return { track, ask: false };
  }
  const idle = Math.max(0, Number(idleMs) || 0);
  if (track.idleFrom != null && idle < BACK_MS) {
    const until = Math.min(now, now - idle);
    if (!(until > track.idleFrom)) return { track: { ...track, idleFrom: null, idleFloor: null }, ask: false };
    return {
      track: {
        ...track,
        idleFrom: null,
        idleFloor: null,
        pending: { from: track.idleFrom, until, sessionId: session.id },
      },
      ask: true,
    };
  }
  if (idle < BACK_MS) {
    if (track.idleFloor == null) return { track, ask: false };
    return { track: { ...track, idleFloor: null }, ask: false };
  }
  const from = Math.max(now - idle, track.idleFloor == null ? -Infinity : track.idleFloor);
  if (track.idleFrom == null && now - from >= IDLE_MS) {
    return { track: { ...track, idleFrom: from }, ask: false };
  }
  return { track, ask: false };
}

function applyDrop(state, drop) {
  if (!drop) return state;
  const session = model.openSession(state);
  if (!session || session.id !== drop.sessionId) return state;
  return model.dropStretch(state, drop.from, drop.until);
}

module.exports = {
  IDLE_MS,
  fresh,
  onPower,
  onIdle,
  applyDrop,
};
