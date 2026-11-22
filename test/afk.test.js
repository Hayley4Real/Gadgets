const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/lib/model');
const afk = require('../src/lib/afk');

function up(start, mode = 'up') {
  let state = model.commitTag(model.initialState(), 'deep work', start);
  if (mode === 'down') state = model.setMode(state, 'down');
  return model.start(state, start);
}

function elapsed(state, now) {
  return model.elapsed(model.openSession(state), now);
}

test('five quiet minutes are marked from the last input and kept until she drops them', () => {
  const state = up(0);
  const seen = afk.onIdle(afk.fresh(), 420000, 360000, state);
  assert.equal(seen.ask, false);
  assert.equal(seen.track.idleFrom, 60000);
  assert.equal(elapsed(state, 420000), 420000);

  const still = afk.onIdle(seen.track, 480000, 420000, state);
  assert.equal(still.track.idleFrom, 60000);
  assert.equal(still.ask, false);
  const drift = afk.onIdle(still.track, 482000, 420000, state);
  assert.equal(drift.ask, false);
  assert.equal(drift.track.idleFrom, 60000);

  const back = afk.onIdle(still.track, 490000, 1000, state);
  assert.equal(back.ask, true);
  assert.deepEqual(back.track.pending, {
    from: 60000,
    until: 489000,
    sessionId: model.openSession(state).id,
  });
  assert.equal(elapsed(state, 490000), 490000);

  const dropped = afk.applyDrop(state, back.track.pending);
  assert.equal(elapsed(dropped, 490000), 61000);
  const segments = model.openSession(dropped).segments;
  assert.deepEqual(segments.map((segment) => [segment.start, segment.end]), [
    [0, 60000],
    [489000, null],
  ]);
});

test('idle under five minutes is not a stretch', () => {
  const state = up(0);
  const seen = afk.onIdle(afk.fresh(), 100000 + afk.IDLE_MS - 1000, afk.IDLE_MS - 1000, state);
  assert.equal(seen.track.idleFrom, null);
  assert.equal(seen.ask, false);
});

test('sleep and the lock screen are one dropped stretch, with no question', () => {
  let state = up(0);
  let track = afk.fresh();
  let step = afk.onPower(track, 'lock', 10000, state);
  track = step.track;
  assert.equal(step.drop, null);
  step = afk.onPower(track, 'suspend', 12000, state);
  track = step.track;
  assert.equal(step.drop, null);
  assert.equal(track.awaySince, 10000);
  step = afk.onPower(track, 'resume', 50000, state);
  track = step.track;
  assert.equal(step.drop, null);
  step = afk.onPower(track, 'unlock', 80000, state);
  assert.deepEqual(step.drop, { from: 10000, until: 80000, sessionId: model.openSession(state).id });
  assert.equal(step.track.pending, null);
  state = afk.applyDrop(state, step.drop);
  assert.equal(elapsed(state, 90000), 20000);
});

test('a lock after a quiet stretch asks about the quiet time and drops only the lock', () => {
  let state = up(0);
  let track = afk.onIdle(afk.fresh(), 420000, 360000, state).track;
  let step = afk.onPower(track, 'lock', 420000, state);
  track = step.track;
  assert.equal(step.drop, null);
  assert.deepEqual(track.pending, { from: 60000, until: 420000, sessionId: model.openSession(state).id });
  step = afk.onPower(track, 'unlock', 500000, state);
  state = afk.applyDrop(state, step.drop);
  assert.equal(elapsed(state, 500000), 420000);
  state = afk.applyDrop(state, track.pending);
  assert.equal(elapsed(state, 500000), 60000);
});

test('idle time reported across wake does not reach back into the sleep', () => {
  let state = up(0);
  let track = afk.onPower(afk.fresh(), 'suspend', 10000, state).track;
  const woke = afk.onPower(track, 'resume', 400000, state);
  state = afk.applyDrop(state, woke.drop);
  track = woke.track;
  const soon = afk.onIdle(track, 410000, 410000, state);
  assert.equal(soon.track.idleFrom, null);
  const later = afk.onIdle(track, 400000 + afk.IDLE_MS, 900000, state);
  assert.equal(later.track.idleFrom, 400000);
  assert.equal(later.ask, false);
});

test('a countdown ignores sleep and idle', () => {
  const state = up(0, 'down');
  const id = model.openSession(state).id;
  const slept = afk.onPower(afk.fresh(), 'suspend', 5000, state);
  assert.equal(slept.track.awaySince, null);
  assert.equal(slept.drop, null);
  const quiet = afk.onIdle(afk.fresh(), 400000, 400000, state);
  assert.equal(quiet.track.idleFrom, null);
  assert.equal(quiet.ask, false);
  assert.equal(afk.applyDrop(state, { from: 0, until: 1000, sessionId: id }), state);
});

test('a paused count-up is not asked and is not trimmed', () => {
  let state = up(0);
  const marked = afk.onIdle(afk.fresh(), 420000, 360000, state).track;
  state = model.pause(state, 430000);
  const paused = afk.onIdle(marked, 440000, 0, state);
  assert.equal(paused.ask, false);
  assert.equal(paused.track.idleFrom, null);
  assert.equal(paused.track.pending, null);
  assert.equal(model.elapsed(model.openSession(state), 440000), 430000);
});
