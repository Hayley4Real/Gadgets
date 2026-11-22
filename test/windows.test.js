const test = require('node:test');
const assert = require('node:assert/strict');
const windows = require('../src/lib/windows');

test('the minimized timer keeps the full width and only gets shorter', () => {
  assert.equal(windows.TIMER_MINI.width, windows.TIMER_EXPANDED.width);
  assert.ok(windows.TIMER_MINI.height < windows.TIMER_EXPANDED.height / 2);
  const timer = windows.timerWindowOptions('/preload.js');
  assert.equal(timer.transparent, true);
  assert.equal(timer.frame, false);
  assert.equal(timer.alwaysOnTop, true);
  assert.equal(timer.width, windows.TIMER_EXPANDED.width);
  assert.equal(timer.minWidth, windows.TIMER_EXPANDED.width);
  assert.equal(windows.dashboardWindowOptions('/preload.js').alwaysOnTop, false);
});
