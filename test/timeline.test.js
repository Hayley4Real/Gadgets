const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/lib/model');
const time = require('../src/lib/time');
const { shapeMeetings } = require('../src/lib/meetings');
const { dashboardView } = require('../src/lib/views');
const google = require('../src/lib/google');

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
