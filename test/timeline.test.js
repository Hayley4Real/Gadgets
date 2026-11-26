const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/lib/model');
const time = require('../src/lib/time');
const { shapeMeetings } = require('../src/lib/meetings');
const { dashboardView } = require('../src/lib/views');
const google = require('../src/lib/google');
const afk = require('../src/lib/afk');

function at(h, m) {
  return new Date(2026, 10, 19, h, m).getTime();
}

function stateWithBlocks() {
  return model.normalize({
    tags: [
      { id: 'deep', name: 'deep work', hue: 'sage' },
      { id: 'write', name: 'writing', hue: 'slate' },
    ],
    sessions: [
      {
        id: 's1', tagId: 'deep', mode: 'up', status: 'done',
        segments: [{ id: 'a', start: at(8, 20), end: at(10, 5) }],
      },
      {
        id: 's2', tagId: 'write', mode: 'up', status: 'done',
        segments: [{ id: 'b', start: at(10, 40), end: at(11, 55) }],
      },
    ],
  });
}

test('the day target starts at 6h and can be set', () => {
  const fresh = model.initialState();
  assert.equal(fresh.settings.dayTargetMs, 6 * 60 * 60 * 1000);
  assert.equal(time.parseDayTarget('6h'), 6 * 60 * 60 * 1000);
  assert.equal(time.parseDayTarget('7h 30m'), (7 * 60 + 30) * 60 * 1000);
  assert.equal(time.parseDayTarget('6.5'), 6.5 * 60 * 60 * 1000);
  assert.equal(time.parseDayTarget('45m'), 45 * 60 * 1000);
  assert.equal(time.parseDayTarget('later'), null);
  assert.equal(time.parseDayTarget('30h'), null);
  const next = model.setDayTarget(fresh, time.parseDayTarget('5h'));
  assert.equal(next.settings.dayTargetMs, 5 * 60 * 60 * 1000);
  const kept = model.normalize(JSON.parse(JSON.stringify(next)));
  assert.equal(kept.settings.dayTargetMs, 5 * 60 * 60 * 1000);
});

test('the selected day is a timeline of tagged blocks, with no invented meetings', () => {
  const view = dashboardView(stateWithBlocks(), '2026-11-19', at(18, 0), {});
  assert.equal(view.dayTargetLabel, '6h');
  assert.equal(view.scaleMs, 6 * 60 * 60 * 1000);
  assert.equal(view.timeline.meetings.length, 0);
  assert.deepEqual(view.timeline.bars.map((bar) => bar.name), ['deep work', 'writing']);
  assert.equal(view.timeline.bars[0].hue, 'sage');
  assert.equal(view.timeline.bars[0].label, '08:20–10:05');
  const span = view.timeline.hours[view.timeline.hours.length - 1].left;
  assert.equal(span, 100);
  assert.ok(view.timeline.bars[0].left < view.timeline.bars[1].left);
  assert.ok(view.week.length === 7);
  assert.ok(view.dayShare.tags.length === 2);
});

test('calendar meetings for that day sit on the timeline, and Glen blocks do not', () => {
  const items = [
    {
      id: 'meet-1',
      summary: 'Product review',
      start: { dateTime: new Date(at(10, 5)).toISOString() },
      end: { dateTime: new Date(at(10, 40)).toISOString() },
    },
    {
      id: 'glen-1',
      summary: 'deep work',
      start: { dateTime: new Date(at(8, 20)).toISOString() },
      end: { dateTime: new Date(at(10, 5)).toISOString() },
      extendedProperties: { private: { glenBlockId: 'a@2026-11-19' } },
    },
    { id: 'all-day', summary: 'Holiday', start: { date: '2026-11-19' }, end: { date: '2026-11-20' } },
    { id: 'gone', summary: 'Cancelled', status: 'cancelled', start: { dateTime: new Date(at(12, 0)).toISOString() }, end: { dateTime: new Date(at(13, 0)).toISOString() } },
    {
      id: 'nope',
      summary: 'Declined',
      start: { dateTime: new Date(at(15, 0)).toISOString() },
      end: { dateTime: new Date(at(16, 0)).toISOString() },
      attendees: [{ self: true, responseStatus: 'declined' }],
    },
  ];
  const meetings = shapeMeetings(items, new Set());
  assert.deepEqual(meetings.map((meeting) => meeting.title), ['Product review']);
  const view = dashboardView(stateWithBlocks(), '2026-11-19', at(18, 0), {
    meetingsDay: '2026-11-19',
    meetings,
  });
  assert.equal(view.timeline.meetings.length, 1);
  assert.equal(view.timeline.meetings[0].title, 'Product review');
  assert.ok(view.timeline.meetings[0].left > view.timeline.bars[0].left);
  const otherDay = dashboardView(stateWithBlocks(), '2026-11-19', at(18, 0), {
    meetingsDay: '2026-11-18',
    meetings,
  });
  assert.equal(otherDay.timeline.meetings.length, 0);
  const quiet = dashboardView(stateWithBlocks(), '2026-11-19', at(18, 0), {});
  assert.equal(quiet.timeline.meetings.length, 0);
  assert.equal(quiet.timeline.bars.length, 2);
});

function morning() {
  const day = '2026-11-23';
  const wake = new Date(2026, 10, 23, 7, 30).getTime();
  const start = new Date(2026, 10, 23, 7, 45).getTime();
  const end = new Date(2026, 10, 23, 9, 0).getTime();
  const now = new Date(2026, 10, 23, 10, 0).getTime();
  const state = model.normalize({
    tags: [{ id: 'jobs', name: '投简历', hue: 'sage' }],
    sessions: [{
      id: 's', tagId: 'jobs', mode: 'up', status: 'done',
      segments: [{ id: 'a', start, end }],
    }],
    awake: { [day]: wake },
  });
  return { day, wake, start, end, now, state };
}

test('a morning keeps the tagged block and shows the unnamed stretches', () => {
  const { day, now, state } = morning();
  const view = dashboardView(state, day, now, {});
  assert.equal(view.boundsStart, '07:30');
  assert.equal(view.boundsEnd, '10:00');
  assert.equal(view.heading, 'Monday, November 23');
  assert.equal(view.week[0].weekday, 'Mon');
  assert.equal(view.totalLabel, '1h 15m');
  assert.deepEqual(view.tagNames, ['投简历']);
  assert.deepEqual(view.dayShare.tags.map((tag) => tag.name), ['投简历']);
  assert.equal(view.timeline.bars[0].label, '07:45–09:00');
  assert.deepEqual(view.timeline.gaps.map((gap) => gap.label), ['07:30–07:45', '09:00–10:00']);
  assert.equal(view.timeline.gaps[0].name, 'Lost time');
  assert.equal(view.timeline.gaps[1].open, true);
  assert.equal(view.timeline.hours[0].label, '7');
  assert.equal(view.timeline.hours.at(-1).label, '10');
  assert.ok(view.timeline.gaps.every((gap) => gap.startLabel !== '07:00'));
});

test('naming a gap keeps the subject time and adds the new tag', () => {
  const { day, now, state } = morning();
  const gap = dashboardView(state, day, now, {}).timeline.gaps[1];
  const named = model.fillGap(state, gap.start, gap.end, '吃饭', now);
  const view = dashboardView(named, day, now, {});
  assert.deepEqual(view.timeline.gaps.map((item) => item.label), ['07:30–07:45']);
  assert.deepEqual(view.timeline.bars.map((bar) => bar.name), ['投简历', '吃饭']);
  assert.equal(view.totalLabel, '2h 15m');
  assert.equal(view.timeline.meetings.length, 0);
});

test('a calendar meeting keeps its stretch, and a past day does not run up to now', () => {
  const view = dashboardView(stateWithBlocks(), '2026-11-19', at(12, 0), {
    meetingsDay: '2026-11-19',
    meetings: [{ id: 'meet-1', title: 'Product review', start: at(10, 5), end: at(10, 40) }],
  });
  assert.equal(view.timeline.meetings.length, 1);
  assert.deepEqual(view.timeline.gaps.map((gap) => gap.label), ['11:55–12:00']);
  const later = dashboardView(stateWithBlocks(), '2026-11-19', at(12, 0) + (2 * 24 * 60 * 60 * 1000), {});
  assert.deepEqual(later.timeline.gaps.map((gap) => gap.label), ['10:05–10:40']);
});

test('a running timer occupies its stretch, and a countdown is left whole', () => {
  let state = model.commitTag(model.initialState(), '投简历', at(7, 45));
  state = model.start(state, at(7, 45));
  const running = dashboardView(state, '2026-11-19', at(10, 0), {});
  assert.equal(running.timeline.gaps.length, 0);
  assert.equal(running.timeline.bars[0].endLabel, 'now');

  let down = model.setMode(model.commitTag(model.initialState(), '刷题', at(8, 0)), 'down');
  down = model.setTarget(down, 2 * 60 * 60 * 1000);
  down = model.start(down, at(8, 0));
  const countdown = dashboardView(down, '2026-11-19', at(9, 0), {});
  assert.equal(countdown.timeline.gaps.length, 0);
  const dropped = afk.applyDrop(down, {
    from: at(8, 20),
    until: at(8, 40),
    sessionId: model.openSession(down).id,
  });
  assert.equal(dropped, down);
});

test('dropping idle time on a count-up leaves that stretch as a gap', () => {
  let state = model.commitTag(model.initialState(), '投简历', at(8, 0));
  state = model.start(state, at(8, 0));
  const sessionId = model.openSession(state).id;
  state = afk.applyDrop(state, { from: at(8, 20), until: at(8, 40), sessionId });
  const view = dashboardView(state, '2026-11-19', at(9, 0), {});
  assert.deepEqual(view.timeline.gaps.map((gap) => gap.label), ['08:20–08:40']);
  assert.equal(view.timeline.bars.length, 2);
  assert.ok(view.timeline.bars.every((bar) => bar.name === '投简历'));
});

test('a seam shorter than a minute is not a gap', () => {
  const state = model.normalize({
    tags: [{ id: 'jobs', name: '投简历', hue: 'sage' }],
    sessions: [
      {
        id: 's1', tagId: 'jobs', mode: 'up', status: 'done',
        segments: [{ id: 'a', start: at(8, 0), end: at(9, 0) }],
      },
      {
        id: 's2', tagId: 'jobs', mode: 'up', status: 'done',
        segments: [{ id: 'b', start: at(9, 0) + 30000, end: at(10, 0) }],
      },
    ],
  });
  const view = dashboardView(state, '2026-11-19', at(10, 0), {});
  assert.equal(view.timeline.gaps.length, 0);
});

test('day start and end are times she sets, and a junk value is dropped', () => {
  const start = new Date(2026, 10, 23, 7, 30).getTime();
  const end = new Date(2026, 10, 23, 10, 0).getTime();
  const next = model.setDayBounds(model.initialState(), '2026-11-23', start, end);
  const kept = model.normalize(JSON.parse(JSON.stringify(next)));
  assert.deepEqual(kept.dayBounds['2026-11-23'], { start, end });
  const cleared = model.setDayBounds(kept, '2026-11-23', null, null);
  assert.equal(cleared.dayBounds['2026-11-23'], undefined);
  const fromAwake = model.normalize({ awake: { '2026-11-23': start } });
  assert.deepEqual(fromAwake.dayBounds['2026-11-23'], { start });
  const dirty = model.normalize({
    dayBounds: { nope: { start, end }, '2026-11-24': { start, end: start } },
  });
  assert.equal(dirty.dayBounds.nope, undefined);
  assert.equal(dirty.dayBounds['2026-11-24'], undefined);
  assert.throws(() => model.setDayBounds(model.initialState(), '2026-11-23', end, start), /after the start/);
  assert.throws(() => model.setDayBounds(model.initialState(), '2026-11-23', at(7, 30), end), /07:30/);
});

test('an end she sets stops the lost stretch, and a block stays inside the day', () => {
  const state = model.setDayBounds(model.normalize({
    tags: [{ id: 'jobs', name: 'Applications', hue: 'sage' }],
    sessions: [{
      id: 's', tagId: 'jobs', mode: 'up', status: 'done',
      segments: [{ id: 'a', start: at(8, 0), end: at(9, 0) }],
    }],
  }), '2026-11-19', at(7, 30), at(10, 0));
  const view = dashboardView(state, '2026-11-19', at(12, 0), {});
  assert.equal(view.boundsStart, '07:30');
  assert.equal(view.boundsEnd, '10:00');
  assert.deepEqual(view.timeline.gaps.map((gap) => gap.label), ['07:30–08:00', '09:00–10:00']);
  assert.equal(view.timeline.bars[0].name, 'Applications');
});

test('naming one side of lost time leaves the other side lost', () => {
  const day = '2026-11-19';
  let state = model.normalize({
    tags: [
      { id: 'jobs', name: 'Applications', hue: 'sage' },
      { id: 'read', name: 'Reading', hue: 'slate' },
    ],
    sessions: [{
      id: 's', tagId: 'jobs', mode: 'up', status: 'done',
      segments: [{ id: 'a', start: at(7, 45), end: at(9, 0) }],
    }],
  });
  state = model.setDayBounds(state, day, at(7, 30), at(13, 0));
  state = model.fillGap(state, at(12, 0), at(13, 0), 'Lunch', at(13, 0));
  const before = dashboardView(state, day, at(13, 0), {});
  const lost = before.timeline.gaps.find((gap) => gap.label === '09:00–12:00');
  assert.equal(lost && lost.name, 'Lost time');
  state = model.fillGap(state, at(9, 0), at(10, 30), 'Reading', at(13, 0));
  const after = dashboardView(state, day, at(13, 0), {});
  assert.ok(after.timeline.bars.some((bar) => bar.name === 'Reading' && bar.label === '09:00–10:30'));
  assert.deepEqual(
    after.timeline.gaps.filter((gap) => gap.startLabel >= '09:00').map((gap) => `${gap.name} ${gap.label}`),
    ['Lost time 10:30–12:00'],
  );
});

test('listing events asks Google for that local day only', async () => {
  let seen = '';
  const fetchImpl = async (url) => {
    seen = String(url);
    return { ok: true, status: 200, text: async () => JSON.stringify({ items: [] }) };
  };
  const items = await google.listEvents({
    fetchImpl, token: 'token', calendarId: 'primary', timeMin: at(0, 0), timeMax: at(24, 0),
  });
  assert.deepEqual(items, []);
  const url = new URL(seen);
  assert.equal(url.searchParams.get('singleEvents'), 'true');
  assert.equal(url.searchParams.get('orderBy'), 'startTime');
  assert.ok(url.searchParams.get('timeMin'));
  assert.ok(url.searchParams.get('timeMax'));
  assert.match(url.pathname, /\/calendars\/primary\/events$/);
});
