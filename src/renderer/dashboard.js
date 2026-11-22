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
  const label = view.dayTargetMs > 0 ? view.dayTargetLabel : 'target';
  week.innerHTML = `<div class="target${view.dayTargetMs > 0 ? '' : ' off'}" style="bottom:calc(20px + ${mark}px)"><button type="button" id="day-target">${esc(label)}</button></div><div class="week-grid">${grid}</div>`;
  if (draft != null) openTargetEditor(draft);
}
function renderTimeline(view) {
  const line = view.timeline;
  if (!line || (!line.bars.length && !line.meetings.length)) {
    timeline.hidden = true;
    timeline.replaceChildren();
    return;
  }
  timeline.hidden = false;
  const hours = line.hours.map((hour, index) => {
    const edge = index === 0 ? 'left:0' : (index === line.hours.length - 1 ? 'right:0' : `left:${hour.left}%;transform:translateX(-50%)`);
    return `<span style="${edge}">${esc(hour.label)}</span>`;
  }).join('');
  const lines = line.hours.map((hour) => `<s class="gridline" style="left:${hour.left}%"></s>`).join('');
  const bars = line.bars.map((bar) => `<div class="bar ${esc(bar.hue)}${bar.left + bar.width > 88 ? ' end' : ''}" style="left:${bar.left}%;width:${bar.width}%"><span class="cap"><span class="name">${esc(bar.name)}</span><span class="when">${esc(bar.label)}</span></span></div>`).join('');
  const meetings = line.meetings.map((meeting) => `<div class="meet" style="left:${meeting.left}%;width:${Math.max(meeting.width, 0.6)}%"><span class="cap"><span class="name">${esc(meeting.title)}</span><span class="when">${esc(meeting.label)}</span></span></div>`).join('');
  const key = line.meetings.length ? '<p class="cal-key"><i></i> on the calendar</p>' : '';
  const note = view.meetingsError ? `<p class="timeline-note">${esc(view.meetingsError)}</p>` : '';
  timeline.innerHTML = `<div class="timeline-head"><p class="kicker">Hours</p>${key}</div><div class="ruler">${hours}</div><div class="lane">${lines}${bars}${meetings}</div>${note}`;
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
  input.value = draft == null ? button.textContent : draft;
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
  const stamp = JSON.stringify({
    heading: view.heading, totalLabel: view.totalLabel, week: view.week,
    dayShare: view.dayShare, weekShare: view.weekShare, timeline: view.timeline,
    dayTargetMs: view.dayTargetMs, meetingsError: view.meetingsError,
  });
  if (force || stamp !== dayStamp) { dayStamp = stamp; renderDay(view); }
  renderSync(view.sync);
}
document.getElementById('earlier').addEventListener('click', () => glen.shiftDay(-1));
document.getElementById('later').addEventListener('click', () => glen.shiftDay(1));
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
