const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/lib/model');
const time = require('../src/lib/time');
const { timerView } = require('../src/lib/views');

function at(h, m) {
  return new Date(2026, 10, 19, h, m).getTime();
}

function finished() {
  return model.normalize({
    tags: [{ id: 'deep', name: 'deep work', hue: 'sage' }],
    sessions: [{
      id: 's1', tagId: 'deep', mode: 'up', status: 'done',
      segments: [{ id: 'seg', start: at(8, 20), end: at(10, 5) }],
    }],
  });
}

test('a block can be retagged, moved, and deleted', () => {
  const now = at(18, 0);
  let state = finished();
  state = model.retagBlock(state, 'seg', 'writing');
  assert.equal(state.sessions[0].tagId, state.tags.find((tag) => tag.name === 'writing').id);
  state = model.moveBlock(state, 'seg', { start: at(9, 0), end: at(10, 30) }, now);
  assert.equal(state.sessions[0].segments[0].start, at(9, 0));
  assert.equal(state.sessions[0].segments[0].end, at(10, 30));
  state = model.deleteBlock(state, 'seg', now);
  assert.equal(state.sessions.length, 0);
});

test('an end before the start is refused', () => {
  assert.throws(() => model.moveBlock(finished(), 'seg', { start: at(11, 0), end: at(10, 0) }, at(18, 0)), /after the start/);
});

test('a clock time lands on the selected day', () => {
  assert.equal(time.clockOnDay('2026-11-19', '08:20'), at(8, 20));
  assert.equal(time.clockOnDay('2026-11-19', '25:00'), null);
});

test('a finished countdown shows Done at zero and does not start a break', () => {
  const state = model.setMode(model.initialState(), 'down');
  const view = timerView(state, Date.now(), { countdownDone: { name: 'writing' } });
  assert.equal(view.done, true);
  assert.equal(view.doneTag, 'writing');
  assert.equal(view.session, null);
  assert.equal(view.countdownEditable, false);
  assert.deepEqual(view.face.groups.map((group) => group.digits), ['00', '00', '00']);
});
