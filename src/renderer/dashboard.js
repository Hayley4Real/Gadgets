const heading = document.getElementById('heading');
const total = document.getElementById('total');
const week = document.getElementById('week');
const dayShare = document.getElementById('day-share');
const weekShareEl = document.getElementById('week-share');
const blocksLabel = document.getElementById('blocks-label');
const tags = document.getElementById('tags');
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
function renderDay(view) {
  heading.textContent = view.heading;
  total.textContent = view.totalLabel;
  const peak = view.peakMs || 1;
  week.replaceChildren();
  for (const day of view.week) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.day = day.day;
    button.className = `${day.selected ? 'selected' : ''} ${day.today ? 'today' : ''}`.trim();
    const height = day.totalMs ? Math.max(6, Math.round((day.totalMs / peak) * 120)) : 0;
    button.innerHTML = `<span class="wd">${esc(day.weekday)}</span><span class="col" aria-hidden="true"><span style="height:${height}px"></span></span><span class="wt">${esc(day.totalLabel)}</span>`;
    week.append(button);
  }
  dayShare.innerHTML = shareMarkup('Day', view.dayShare ? view.dayShare.totalLabel : view.totalLabel, view.dayShare ? view.dayShare.tags : []);
  weekShareEl.innerHTML = shareMarkup('Week', view.weekShare ? view.weekShare.totalLabel : '', view.weekShare ? view.weekShare.tags : []);
  tags.replaceChildren();
  blocksLabel.hidden = !view.tags.length;
  for (const tag of view.tags) {
    const section = document.createElement('section');
    section.className = 'tag-block';
    const items = tag.blocks.map((block) => `<li class="${block.open ? 'open' : ''}"><span>${esc(block.label)}</span><span>${esc(block.duration)}</span></li>`).join('');
    section.innerHTML = `<header><h2>${esc(tag.name)}</h2><span class="spent">${esc(tag.totalLabel)}</span></header><ul class="blocks">${items}</ul>`;
    tags.append(section);
  }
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
function render(view) {
  const stamp = JSON.stringify({ heading: view.heading, totalLabel: view.totalLabel, week: view.week, tags: view.tags, dayShare: view.dayShare, weekShare: view.weekShare });
  if (stamp !== dayStamp) { dayStamp = stamp; renderDay(view); }
  renderSync(view.sync);
}
document.getElementById('earlier').addEventListener('click', () => glen.shiftDay(-1));
document.getElementById('later').addEventListener('click', () => glen.shiftDay(1));
week.addEventListener('click', (event) => {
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
