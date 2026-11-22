const { splitLocalDays, formatLoose, formatBlock, formatHM } = require('./time');

function blocksForDay(state, day, now) {
  const blocks = [];
  for (const session of state.sessions) {
    for (const segment of session.segments) {
      const open = segment.end == null;
      const end = open ? now : segment.end;
      if (end == null || end <= segment.start) continue;
      for (const slice of splitLocalDays(segment.start, end)) {
        if (slice.day !== day) continue;
        const ms = slice.end - slice.start;
        if (ms < 1000) continue;
        blocks.push({
          key: `${segment.id}@${slice.day}`,
          segmentId: segment.id,
          sessionId: session.id,
          tagId: session.tagId,
          start: slice.start,
          end: slice.end,
          ms,
          open: open && slice.end === end,
        });
      }
    }
  }
  blocks.sort((a, b) => a.start - b.start);
  return blocks;
}

function syncableBlocks(blocks) {
  return blocks.filter((block) => block.ms >= 1000 && (!block.open || block.ms >= 30000));
}

function dayView(state, day, now) {
  const blocks = blocksForDay(state, day, now);
  const tags = new Map(state.tags.map((tag) => [tag.id, tag]));
  const grouped = new Map();
  for (const block of blocks) {
    const tag = tags.get(block.tagId);
    if (!grouped.has(block.tagId)) {
      grouped.set(block.tagId, {
        tagId: block.tagId,
        name: tag ? tag.name : 'untagged',
        hue: tag ? tag.hue : 'slate',
        totalMs: 0,
        blocks: [],
      });
    }
    const row = grouped.get(block.tagId);
    row.totalMs += block.ms;
    row.blocks.push({
      key: block.key,
      start: block.start,
      end: block.end,
      ms: block.ms,
      open: block.open,
      label: block.open ? `${formatHM(block.start)}–now` : `${formatHM(block.start)}–${formatHM(block.end)}`,
      duration: formatBlock(block.ms),
    });
  }
  const rows = [...grouped.values()].sort((a, b) => b.totalMs - a.totalMs || a.name.localeCompare(b.name));
  const totalMs = rows.reduce((sum, row) => sum + row.totalMs, 0);
  return {
    day,
    totalMs,
    totalLabel: totalMs ? formatLoose(totalMs) : '0m',
    tags: rows.map((row) => ({
      ...row,
      totalLabel: formatLoose(row.totalMs),
      share: totalMs ? Math.max(2, Math.round((row.totalMs / totalMs) * 100)) : 0,
    })),
    blocks,
  };
}

function touchedDays(session, now) {
  const days = new Set();
  if (!session) return days;
  for (const segment of session.segments) {
    const end = segment.end == null ? now : segment.end;
    if (end <= segment.start) continue;
    for (const slice of splitLocalDays(segment.start, end)) days.add(slice.day);
  }
  return days;
}

module.exports = { blocksForDay, syncableBlocks, dayView, touchedDays };
