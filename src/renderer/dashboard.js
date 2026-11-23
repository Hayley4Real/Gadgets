const heading = document.getElementById('heading');
const total = document.getElementById('total');
const week = document.getElementById('week');
const dayShare = document.getElementById('day-share');
const weekShareEl = document.getElementById('week-share');
const timeline = document.getElementById('timeline');
const status = document.getElementById('status');
const pathLine = document.getElementById('path');
const googleForm = document.getElementById('google-fields');
const grokForm = document.getElementById('grok-fields');
const clientId = document.getElementById('client-id');
const clientSecret = document.getElementById('client-secret');
const calendarId = document.getElementById('calendar-id');
const apiKey = document.getElementById('api-key');
const managementKey = document.getElementById('management-key');
const collectionId = document.getElementById('collection-id');
const connectButton = document.getElementById('google-connect');

if (glen.platform === 'darwin') document.body.classList.add('mac');

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function fill(input, value) {
  if (document.activeElement === input) return;
  if (input.value !== value) input.value = value;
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
function renderTimeline(view) {
  const awakeInput = document.getElementById('awake-input');
  const awakeDraft = awakeInput && document.activeElement === awakeInput ? awakeInput.value : null;
  if (awakeInput && awakeInput._onBlur) awakeInput.removeEventListener('blur', awakeInput._onBlur);
  const line = view.timeline;
  const gaps = line && line.gaps ? line.gaps : [];
  if (!line || (!line.bars.length && !line.meetings.length && !gaps.length)) {
    timeline.hidden = true;
    timeline.replaceChildren();
    if (editingKey) placeBlockCard(null);
    if (gapKey) placeGapCard(null);
    return;
  }
  timeline.hidden = false;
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
  const key = line.meetings.length ? '<p class="cal-key"><i></i> on the calendar</p>' : '';
  const awakeLabel = view.awakeLabel ? `awake ${view.awakeLabel}` : 'awake';
  const note = view.meetingsError ? `<p class="timeline-note">${esc(view.meetingsError)}</p>` : '';
  timeline.innerHTML = `<div class="timeline-head"><p class="kicker">Hours</p><div class="timeline-keys"><button type="button" class="awake" data-awake>${esc(awakeLabel)}</button>${key}</div></div><div class="ruler">${hours}</div><div class="lane">${lines}${gapHtml}${bars}${meetings}</div>${note}`;
  if (awakeDraft != null) openAwakeEditor(awakeDraft);
  if (editingKey) placeBlockCard(line.bars.find((bar) => bar.key === editingKey));
  if (gapKey) placeGapCard(gaps.find((gap) => gap.key === gapKey));
}
function renderDay(view) {
  heading.textContent = view.heading;
  total.textContent = view.totalLabel;
  renderWeek(view);
  dayShare.innerHTML = shareMarkup('Day', view.dayShare ? view.dayShare.totalLabel : view.totalLabel, view.dayShare ? view.dayShare.tags : []);
  weekShareEl.innerHTML = shareMarkup('Week', view.weekShare ? view.weekShare.totalLabel : '', view.weekShare ? view.weekShare.tags : []);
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
function openAwakeEditor(draft) {
  const button = timeline.querySelector('[data-awake]');
  if (!button) return;
  const input = document.createElement('input');
  input.id = 'awake-input';
  input.className = 'awake';
  const shown = button.textContent.replace(/^awake\s*/i, '');
  input.value = draft == null ? shown : draft;
  input.setAttribute('aria-label', 'Awake');
  input.placeholder = '07:30';
  input.spellcheck = false;
  input.autocomplete = 'off';
  button.replaceWith(input);
  input.focus();
  if (draft == null) input.select();
  const finish = (save) => {
    input.removeEventListener('blur', onBlur);
    input.removeEventListener('keydown', onKey);
    if (input.isConnected) input.remove();
    const done = save && latest ? glen.setAwake(latest.day, input.value.trim()) : Promise.resolve();
    done.finally(() => glen.getDashboard().then((next) => render(next, true)));
  };
  const onBlur = () => finish(true);
  const onKey = (event) => {
    if (event.key === 'Enter') { event.preventDefault(); finish(true); }
    if (event.key === 'Escape') { event.preventDefault(); finish(false); }
  };
  input._onBlur = onBlur;
  input.addEventListener('blur', onBlur);
  input.addEventListener('keydown', onKey);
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
  gapKey = key;
  const name = document.getElementById('gap-name');
  if (document.activeElement !== name) name.value = '';
  placeGapCard(gap);
  timeline.querySelectorAll('.gap').forEach((el) => el.classList.toggle('picked', el.dataset.key === key));
  timeline.querySelectorAll('.bar').forEach((el) => el.classList.remove('picked'));
}
function fillNamed(raw) {
  if (filling || !gapKey || !latest || !latest.timeline) return;
  const gap = (latest.timeline.gaps || []).find((item) => item.key === gapKey);
  const name = String(raw || '').trim();
  if (!gap || !name) return;
  filling = true;
  glen.fillGap({
    day: latest.day,
    start: gap.start,
    end: gap.open ? 'now' : gap.end,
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
function renderSync(sync) {
  for (const input of document.querySelectorAll('input[name="where"]')) input.checked = input.value === sync.target;
  status.textContent = sync.statusLine;
  status.classList.toggle('bad', Boolean(sync.error));
  googleForm.hidden = sync.target !== 'google';
  grokForm.hidden = sync.target !== 'grok';
  fill(clientId, sync.google.clientId);
  fill(calendarId, sync.google.calendarId === 'primary' ? '' : sync.google.calendarId);
  clientSecret.placeholder = sync.google.secretSet ? 'Saved on this Mac' : 'Client secret';
  apiKey.placeholder = sync.grok.apiKeySet ? 'Saved on this Mac' : 'API key';
  managementKey.placeholder = sync.grok.managementKeySet ? 'Saved on this Mac' : 'Management key';
  fill(collectionId, sync.grok.collectionId);
  connectButton.textContent = sync.google.connecting ? 'Waiting…' : 'Connect';
  connectButton.disabled = sync.google.connecting;
  document.getElementById('sync-now').hidden = sync.target === 'off';
  pathLine.textContent = sync.dataPath ? `Saved in ${sync.dataPath}` : '';
}
let dayStamp = '';
function render(view, force) {
  latest = view;
  const stamp = JSON.stringify({
    heading: view.heading, totalLabel: view.totalLabel, week: view.week,
    dayShare: view.dayShare, weekShare: view.weekShare, timeline: view.timeline,
    dayTargetMs: view.dayTargetMs, meetingsError: view.meetingsError, awakeLabel: view.awakeLabel,
  });
  if (force || stamp !== dayStamp) { dayStamp = stamp; renderDay(view); }
  renderSync(view.sync);
}
document.getElementById('earlier').addEventListener('click', () => glen.shiftDay(-1));
document.getElementById('later').addEventListener('click', () => glen.shiftDay(1));
timeline.addEventListener('click', (event) => {
  if (event.target.closest('[data-awake]')) { openAwakeEditor(null); return; }
  const hit = event.target.closest('[data-key]');
  if (!hit) return;
  if (hit.dataset.kind === 'gap') openGap(hit.dataset.key);
  else openBlock(hit.dataset.key);
});
document.getElementById('gap-card').addEventListener('click', (event) => {
  const word = event.target.closest('[data-word]');
  if (word) fillNamed(word.dataset.word);
});
document.getElementById('gap-name').addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); fillNamed(event.target.value); }
});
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
document.querySelector('.choices').addEventListener('change', (event) => {
  if (event.target.name === 'where') glen.setSyncTarget(event.target.value);
});
document.getElementById('google-save').addEventListener('click', () => {
  glen.saveGoogle({ clientId: clientId.value, clientSecret: clientSecret.value, calendarId: calendarId.value });
  clientSecret.value = '';
});
document.getElementById('google-import').addEventListener('click', () => glen.importGoogle());
document.getElementById('google-connect').addEventListener('click', () => glen.connectGoogle());
document.getElementById('google-disconnect').addEventListener('click', () => glen.disconnectGoogle());
document.getElementById('google-forget').addEventListener('click', () => glen.forgetGoogle());
document.getElementById('grok-save').addEventListener('click', () => {
  glen.saveGrok({ apiKey: apiKey.value, managementKey: managementKey.value, collectionId: collectionId.value });
  apiKey.value = '';
  managementKey.value = '';
});
document.getElementById('grok-check').addEventListener('click', () => glen.checkGrok());
document.getElementById('grok-create').addEventListener('click', () => glen.createCollection());
document.getElementById('grok-forget').addEventListener('click', () => glen.forgetGrok());
document.getElementById('sync-now').addEventListener('click', () => glen.syncNow());
for (const form of document.querySelectorAll('form')) form.addEventListener('submit', (event) => event.preventDefault());
glen.onDashboard(render);
glen.getDashboard().then(render);
window.__glenReady = true;
setInterval(() => { if (!document.hidden) glen.getDashboard().then(render); }, 1000);
