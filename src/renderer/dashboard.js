const heading = document.getElementById('heading');
const total = document.getElementById('total');
const week = document.getElementById('week');
const dayShare = document.getElementById('day-share');
const weekShareEl = document.getElementById('week-share');
const timeline = document.getElementById('timeline');

if (glen.platform === 'darwin') document.body.classList.add('mac');

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function stackMarkup(rows) {
  if (!rows.length) return '<div class="stack"></div>';
  const sum = rows.reduce((totalMs, tag) => totalMs + tag.totalMs, 0) || 1;
  return `<div class="stack">${rows.map((tag) => `<span class="${esc(tag.hue)}" style="flex:0 0 ${(tag.totalMs / sum) * 100}%"></span>`).join('')}</div>`;
}
function legendMarkup(rows) {
  if (!rows.length) return '<p class="share-empty">No time</p>';
  return `<ul class="share-list">${rows.map((tag) => `<li><i class="${esc(tag.hue)}"></i><span>${esc(tag.name)}</span><span class="du">${esc(tag.totalLabel)}</span><span class="pc">${tag.percent}%</span></li>`).join('')}</ul>`;
}
function shareMarkup(label, totalLabel, rows) {
  return `<p class="kicker">${esc(label)}</p><p class="share-total">${esc(totalLabel)}</p>${stackMarkup(rows)}${legendMarkup(rows)}`;
}
function renderWeek(view) {
  const input = document.getElementById('day-target-input');
  const draft = input && document.activeElement === input ? input.value : null;
  const scale = view.scaleMs || 1;
  const grid = view.week.map((day) => {
    const height = day.totalMs ? Math.max(2, Math.round((day.totalMs / scale) * 96)) : 0;
    const cls = `${day.selected ? 'selected' : ''} ${day.today ? 'today' : ''}`.trim();
    return `<button type="button" data-day="${esc(day.day)}" class="${cls}" aria-label="${esc(day.weekday)} ${esc(day.totalLabel)}"><span class="wd">${esc(day.weekday)}</span><span class="col" aria-hidden="true"><i style="height:${height}px"></i></span><span class="wt">${esc(day.totalLabel)}</span></button>`;
  }).join('');
  const mark = view.dayTargetMs > 0 ? (view.dayTargetMs / scale) * 96 : 96;
  const label = view.dayTargetMs > 0 ? `${view.dayTargetLabel} target` : 'target';
  week.innerHTML = `<div class="target${view.dayTargetMs > 0 ? '' : ' off'}" style="bottom:calc(20px + ${mark}px)"><button type="button" id="day-target">${esc(label)}</button></div><div class="week-grid">${grid}</div>`;
  if (draft != null) openTargetEditor(draft);
}
// The timeline control is labeled Hours, then the day's start and end.
function boundsText(view) {
  if (view.boundsStart && view.boundsEnd) return `Hours ${view.boundsStart}–${view.boundsEnd}`;
  return 'Set hours';
}
function renderTimeline(view) {
  const line = view.timeline;
  const gaps = line && line.gaps ? line.gaps : [];
  const empty = !line || (!line.bars.length && !line.meetings.length && !gaps.length);
  timeline.hidden = false;
  const bounds = `<button type="button" class="bounds" data-bounds>${esc(boundsText(view))}</button>`;
  if (empty) {
    timeline.innerHTML = `<div class="timeline-head"><p class="kicker">Hours</p><div class="timeline-keys">${bounds}</div></div>`;
    if (editingKey) placeBlockCard(null);
    if (gapKey) placeGapCard(null);
    if (boundsOpen) placeBoundsCard();
    return;
  }
  const hours = line.hours.map((hour, index) => {
    const edge = index === 0 ? 'left:0' : (index === line.hours.length - 1 ? 'right:0' : `left:${hour.left}%;transform:translateX(-50%)`);
    return `<span style="${edge}">${esc(hour.label)}</span>`;
  }).join('');
  const lines = line.hours.map((hour) => `<s class="gridline" style="left:${hour.left}%"></s>`).join('');
  const gapHtml = gaps.map((gap) => {
    const end = gap.left + gap.width > 88 ? ' end' : '';
    const picked = gap.key === gapKey ? ' picked' : '';
    const cap = gap.width < 14
      ? ''
      : `<span class="cap"><span class="name">${esc(gap.name)}</span><span class="when">${esc(gap.label)}</span></span>`;
    return `<button type="button" class="gap${end}${picked}" data-kind="gap" data-key="${esc(gap.key)}" style="left:${gap.left}%;width:${Math.max(gap.width, 0.8)}%" aria-label="${esc(gap.name)} ${esc(gap.label)}">${cap}</button>`;
  }).join('');
  const bars = line.bars.map((bar) => `<button type="button" class="bar ${esc(bar.hue)}${bar.left + bar.width > 88 ? ' end' : ''}${bar.key === editingKey ? ' picked' : ''}" data-key="${esc(bar.key)}" style="left:${bar.left}%;width:${bar.width}%" aria-label="${esc(bar.name)} ${esc(bar.label)}"><span class="cap"><span class="name">${esc(bar.name)}</span><span class="when">${esc(bar.label)}</span></span></button>`).join('');
  const meetings = line.meetings.map((meeting) => `<div class="meet" style="left:${meeting.left}%;width:${Math.max(meeting.width, 0.6)}%"><span>${esc(meeting.title)}</span></div>`).join('');
  const key = line.meetings.length ? '<p class="cal-key"><i></i> Calendar</p>' : '';
  const note = view.meetingsError ? `<p class="timeline-note">${esc(view.meetingsError)}</p>` : '';
  timeline.innerHTML = `<div class="timeline-head"><p class="kicker">Hours</p><div class="timeline-keys">${bounds}${key}</div></div><div class="ruler">${hours}</div><div class="lane">${lines}${gapHtml}${bars}${meetings}</div>${note}`;
  if (editingKey) placeBlockCard(line.bars.find((bar) => bar.key === editingKey));
  if (gapKey) placeGapCard(gaps.find((gap) => gap.key === gapKey));
  if (boundsOpen) placeBoundsCard();
}
function renderGapTags(view) {
  const box = document.getElementById('gap-tags');
  if (!box) return;
  const names = view.tagNames || [];
  box.hidden = names.length === 0;
  box.innerHTML = names.map((name) => `<button type="button" data-word="${esc(name)}">${esc(name)}</button>`).join('');
}
function renderDay(view) {
  heading.textContent = view.heading;
  total.textContent = view.totalLabel;
  renderWeek(view);
  dayShare.innerHTML = shareMarkup('Day', view.dayShare ? view.dayShare.totalLabel : view.totalLabel, view.dayShare ? view.dayShare.tags : []);
  weekShareEl.innerHTML = shareMarkup('Week', view.weekShare ? view.weekShare.totalLabel : '', view.weekShare ? view.weekShare.tags : []);
  renderGapTags(view);
  renderTimeline(view);
}
function openTargetEditor(draft) {
  const button = document.getElementById('day-target');
  if (!button) return;
  const input = document.createElement('input');
  input.id = 'day-target-input';
  const shown = button.textContent.replace(/\s*target\s*$/i, '');
  input.value = draft == null ? shown : draft;
  input.setAttribute('aria-label', 'Day target');
  input.spellcheck = false;
  input.autocomplete = 'off';
  button.replaceWith(input);
  input.focus();
  if (draft == null) input.select();
  const finish = (save) => {
    input.removeEventListener('blur', onBlur);
    input.removeEventListener('keydown', onKey);
    if (input.isConnected) input.remove();
    const done = save ? glen.setDayTarget(input.value) : Promise.resolve();
    done.finally(() => glen.getDashboard().then((next) => render(next, true)));
  };
  const onBlur = () => finish(true);
  const onKey = (event) => {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  };
  input.addEventListener('blur', onBlur);
  input.addEventListener('keydown', onKey);
}
let editingKey = '';
let gapKey = '';
let pieceSide = '';
let cutChoice = '';
let boundsOpen = false;
let filling = false;
let latest = null;
function placeBlockCard(bar) {
  const card = document.getElementById('block-card');
  if (!card) return;
  if (!bar) { editingKey = ''; card.hidden = true; return; }
  const width = timeline.clientWidth || 280;
  const left = Math.max(0, Math.min(Math.max(0, width - 280), (bar.left / 100) * width));
  card.hidden = false;
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(0, timeline.offsetHeight - 8)}px`;
  const headingEl = document.getElementById('block-heading');
  const tag = document.getElementById('block-tag');
  const start = document.getElementById('block-start');
  const end = document.getElementById('block-end');
  if (document.activeElement !== tag) tag.value = bar.name;
  if (document.activeElement !== start) start.value = bar.startLabel;
  if (document.activeElement !== end) end.value = bar.endLabel;
  if (document.activeElement !== tag) headingEl.textContent = bar.name;
}
function placeBoundsCard() {
  const card = document.getElementById('bounds-card');
  if (!card) return;
  if (!boundsOpen) { card.hidden = true; return; }
  const width = timeline.clientWidth || 280;
  card.hidden = false;
  card.style.left = `${Math.max(0, width - 280)}px`;
  card.style.top = `${(timeline.offsetTop || 0) + 32}px`;
  const start = document.getElementById('bounds-start');
  const end = document.getElementById('bounds-end');
  if (latest && document.activeElement !== start) start.value = latest.boundsStart || '';
  if (latest && document.activeElement !== end) end.value = latest.boundsEnd || '';
}
function openBounds() {
  if (boundsOpen) { boundsOpen = false; placeBoundsCard(); return; }
  boundsOpen = true;
  gapKey = '';
  placeGapCard(null);
  editingKey = '';
  placeBlockCard(null);
  placeBoundsCard();
  const start = document.getElementById('bounds-start');
  start.focus();
  start.select();
}
function saveBounds() {
  if (!latest || !boundsOpen) return;
  const start = document.getElementById('bounds-start').value.trim();
  const end = document.getElementById('bounds-end').value.trim();
  if (start === (latest.boundsStart || '') && end === (latest.boundsEnd || '')) return;
  glen.setDayBounds({ day: latest.day, start, end });
}
function placeGapCard(gap) {
  const card = document.getElementById('gap-card');
  if (!card) return;
  if (!gap) { gapKey = ''; card.hidden = true; return; }
  const width = timeline.clientWidth || 280;
  const left = Math.max(0, Math.min(Math.max(0, width - 280), (gap.left / 100) * width));
  card.hidden = false;
  card.style.left = `${left}px`;
  card.style.top = `${Math.max(0, timeline.offsetHeight - 8)}px`;
  const when = document.getElementById('gap-when');
  if (when.textContent !== gap.label) when.textContent = gap.label;
}
function openBlock(key) {
  const bar = latest && latest.timeline && latest.timeline.bars.find((item) => item.key === key);
  if (!bar) return;
  gapKey = '';
  placeGapCard(null);
  boundsOpen = false;
  placeBoundsCard();
  editingKey = key;
  document.getElementById('block-tag').value = bar.name;
  document.getElementById('block-start').value = bar.startLabel;
  document.getElementById('block-end').value = bar.endLabel;
  document.getElementById('block-heading').textContent = bar.name;
  placeBlockCard(bar);
  timeline.querySelectorAll('.bar').forEach((el) => el.classList.toggle('picked', el.dataset.key === key));
  timeline.querySelectorAll('.gap').forEach((el) => el.classList.remove('picked'));
}
function openGap(key) {
  const gap = latest && latest.timeline && (latest.timeline.gaps || []).find((item) => item.key === key);
  if (!gap) return;
  editingKey = '';
  placeBlockCard(null);
  boundsOpen = false;
  placeBoundsCard();
  gapKey = key;
  pieceSide = '';
  cutChoice = '';
  const name = document.getElementById('gap-name');
  const cut = document.getElementById('gap-cut');
  if (document.activeElement !== name) name.value = '';
  if (document.activeElement !== cut) cut.value = '';
  showProposal(gap);
  showPieces();
  placeGapCard(gap);
  timeline.querySelectorAll('.gap').forEach((el) => el.classList.toggle('picked', el.dataset.key === key));
  timeline.querySelectorAll('.bar').forEach((el) => el.classList.remove('picked'));
}
function hm(ms) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function cutOnGap(gap, text) {
  const match = String(text || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!gap || !match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  const base = new Date(gap.start);
  const at = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, minute).getTime();
  if (at - gap.start < 60000 || gap.end - at < 60000) return null;
  return at;
}
function proposedCut(gap) {
  if (!gap) return null;
  const mid = new Date(gap.start + Math.round((gap.end - gap.start) / 2));
  mid.setSeconds(0, 0);
  let at = mid.getTime();
  if (at - gap.start < 60000) at = gap.start + 60000;
  if (gap.end - at < 60000) at = gap.end - 60000;
  if (at - gap.start < 60000 || gap.end - at < 60000) return null;
  return at;
}
function showProposal(gap) {
  const button = document.getElementById('gap-propose');
  if (!button) return;
  const at = proposedCut(gap);
  button.hidden = at == null;
  if (at == null) return;
  button.textContent = `Cut at ${hm(at)}`;
  const typed = document.getElementById('gap-cut').value.trim();
  button.classList.toggle('picked', cutChoice === 'proposal' && !typed);
}
function activeCut(gap) {
  const typed = document.getElementById('gap-cut').value.trim();
  if (typed) return cutOnGap(gap, typed);
  if (cutChoice === 'proposal') return proposedCut(gap);
  return null;
}
function showPieces() {
  const box = document.getElementById('gap-pieces');
  const gap = latest && latest.timeline && (latest.timeline.gaps || []).find((item) => item.key === gapKey);
  const cut = activeCut(gap);
  showProposal(gap);
  if (!box) return;
  if (!gap || cut == null) {
    pieceSide = '';
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const before = `${hm(gap.start)}–${hm(cut)}`;
  const after = `${hm(cut)}–${gap.open ? 'now' : hm(gap.end)}`;
  box.hidden = false;
  box.innerHTML = [
    ['before', before],
    ['after', after],
  ].map(([side, label]) => `<button type="button" data-piece="${side}" class="${pieceSide === side ? 'picked' : ''}">${esc(label)}</button>`).join('');
}
function fillNamed(raw) {
  if (filling || !gapKey || !latest || !latest.timeline) return;
  const gap = (latest.timeline.gaps || []).find((item) => item.key === gapKey);
  const name = String(raw || '').trim();
  if (!gap || !name) return;
  const cut = activeCut(gap);
  if (cut != null && pieceSide !== 'before' && pieceSide !== 'after') return;
  let start = gap.start;
  let end = gap.open ? 'now' : gap.end;
  if (cut != null && pieceSide === 'before') end = cut;
  if (cut != null && pieceSide === 'after') start = cut;
  filling = true;
  glen.fillGap({
    day: latest.day,
    start,
    end,
    name,
  }).then((result) => {
    filling = false;
    if (result && result.error) return;
    gapKey = '';
    placeGapCard(null);
  }).catch(() => { filling = false; });
}
function saveBlock() {
  if (!editingKey || !latest || !latest.timeline) return;
  const bar = latest.timeline.bars.find((item) => item.key === editingKey);
  if (!bar) return;
  const tag = document.getElementById('block-tag').value;
  const start = document.getElementById('block-start').value;
  const end = document.getElementById('block-end').value;
  if (tag === bar.name && start === bar.startLabel && end === bar.endLabel) return;
  glen.editBlock({ key: editingKey, tag, start, end });
}
let dayStamp = '';
function render(view, force) {
  latest = view;
  const stamp = JSON.stringify({
    heading: view.heading, totalLabel: view.totalLabel, week: view.week,
    dayShare: view.dayShare, weekShare: view.weekShare, timeline: view.timeline,
    dayTargetMs: view.dayTargetMs, meetingsError: view.meetingsError,
    boundsStart: view.boundsStart, boundsEnd: view.boundsEnd, tagNames: view.tagNames,
  });
  if (force || stamp !== dayStamp) { dayStamp = stamp; renderDay(view); }
}
document.getElementById('earlier').addEventListener('click', () => glen.shiftDay(-1));
document.getElementById('later').addEventListener('click', () => glen.shiftDay(1));
timeline.addEventListener('click', (event) => {
  if (event.target.closest('[data-bounds]')) { openBounds(); return; }
  const hit = event.target.closest('[data-key]');
  if (!hit) return;
  if (hit.dataset.kind === 'gap') openGap(hit.dataset.key);
  else openBlock(hit.dataset.key);
});
document.getElementById('gap-card').addEventListener('click', (event) => {
  const piece = event.target.closest('[data-piece]');
  if (piece) {
    pieceSide = piece.dataset.piece;
    showPieces();
    return;
  }
  const word = event.target.closest('[data-word]');
  if (word) fillNamed(word.dataset.word);
});
document.getElementById('gap-propose').addEventListener('click', () => {
  document.getElementById('gap-cut').value = '';
  cutChoice = 'proposal';
  pieceSide = '';
  showPieces();
});
document.getElementById('gap-cut').addEventListener('input', () => {
  if (document.getElementById('gap-cut').value.trim()) cutChoice = '';
  pieceSide = '';
  showPieces();
});
document.getElementById('gap-name').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); fillNamed(event.target.value); }
});
for (const id of ['bounds-start', 'bounds-end']) {
  document.getElementById(id).addEventListener('change', saveBounds);
  document.getElementById(id).addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); }
    if (event.key === 'Escape') { boundsOpen = false; placeBoundsCard(); }
  });
}
document.getElementById('gap-leave').addEventListener('click', () => {
  gapKey = '';
  placeGapCard(null);
  timeline.querySelectorAll('.gap').forEach((el) => el.classList.remove('picked'));
});
document.getElementById('block-tag').addEventListener('change', saveBlock);
document.getElementById('block-start').addEventListener('change', saveBlock);
document.getElementById('block-end').addEventListener('change', saveBlock);
for (const id of ['block-tag', 'block-start', 'block-end']) {
  document.getElementById(id).addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); }
  });
}
document.getElementById('block-delete').addEventListener('click', () => {
  const key = editingKey;
  if (!key) return;
  editingKey = '';
  document.getElementById('block-card').hidden = true;
  glen.deleteBlock(key);
});
week.addEventListener('click', (event) => {
  if (event.target.closest('#day-target')) { openTargetEditor(null); return; }
  const button = event.target.closest('[data-day]');
  if (button) glen.setDay(button.dataset.day);
});
for (const form of document.querySelectorAll('form')) form.addEventListener('submit', (event) => event.preventDefault());
glen.onDashboard(render);
glen.getDashboard().then(render);
window.__glenReady = true;
setInterval(() => { if (!document.hidden) glen.getDashboard().then(render); }, 1000);
