function dayBounds(day) {
  const [y, m, d] = String(day || '').split('-').map(Number);
  const start = new Date(y, m - 1, d).getTime();
  const end = new Date(y, m - 1, d + 1).getTime();
  return { start, end };
}

function glenEventIds(state, day) {
  const ids = new Set();
  for (const record of Object.values(state?.syncRecords || {})) {
    if (record?.day === day && record.googleEventId) ids.add(record.googleEventId);
  }
  return ids;
}

function declined(event) {
  const self = (event.attendees || []).find((person) => person && person.self);
  return self?.responseStatus === 'declined';
}

function shapeMeetings(items, glenIds) {
  const known = glenIds instanceof Set ? glenIds : new Set(glenIds || []);
  const meetings = [];
  for (const event of items || []) {
    if (!event || event.status === 'cancelled') continue;
    if (event.extendedProperties?.private?.glenBlockId) continue;
    if (event.id && known.has(event.id)) continue;
    if (declined(event)) continue;
    const start = Date.parse(event.start?.dateTime || '');
    const end = Date.parse(event.end?.dateTime || '');
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const title = String(event.summary || '').trim().slice(0, 80) || 'Busy';
    meetings.push({ id: String(event.id || `${start}-${end}`), title, start, end });
  }
  meetings.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
  return meetings;
}

module.exports = { dayBounds, glenEventIds, shapeMeetings };
