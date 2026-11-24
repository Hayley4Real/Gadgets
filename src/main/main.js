const { app, BrowserWindow, ipcMain, shell, dialog, Menu, screen, powerMonitor } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../lib/store');
const model = require('../lib/model');
const time = require('../lib/time');
const { touchedDays } = require('../lib/aggregate');
const { timerView, dashboardView } = require('../lib/views');
const { canSync, syncDays, accessTokenFor } = require('../lib/sync-runner');
const { dayBounds, glenEventIds, shapeMeetings } = require('../lib/meetings');
const grok = require('../lib/grok');
const google = require('../lib/google');
const windows = require('../lib/windows');
const { liftTimer } = require('./lift');
const { connectGoogle } = require('./google-connect');
const afk = require('../lib/afk');

const smoke = process.argv.includes('--glen-smoke');
if (smoke) {
  app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'glen-smoke-')));
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('disable-gpu');
} else {
  app.setPath('userData', path.join(app.getPath('appData'), 'Glen'));
}
app.commandLine.appendSwitch('enable-transparent-visuals');
app.setName('Glen');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

let store;
let state;
let timerWin = null;
let dashWin = null;
let selectedDay = null;
let live = { googleConnecting: false, syncing: false, dataPath: '' };
let revision = 0;
let syncing = false;
let syncAgain = false;
const dirty = new Set();
let tickTimer = null;
let followTimer = null;
let syncTimer = null;
let connecting = null;
let away = afk.fresh();
let idleWatch = null;
let meetings = { day: '', at: 0, items: [], error: null };
let countdownDone = null;
let meetingFlight = null;
let meetingAgain = false;

function dataFile() { return path.join(app.getPath('userData'), 'glen-data.json'); }
function clip(message) {
  const text = String(message || 'Sync failed.').replace(/\s+/g, ' ').trim();
  return text.length > 280 ? `${text.slice(0, 277)}…` : text;
}
function dashboardDay(now = Date.now()) { return selectedDay || time.dayKey(now); }
function dashLive() {
  return { ...live, dataPath: dataFile(), meetings: meetings.items, meetingsDay: meetings.day, meetingsError: meetings.error };
}
function broadcast() {
  const now = Date.now();
  live.dataPath = dataFile();
  if (timerWin && !timerWin.isDestroyed()) timerWin.webContents.send('glen-timer', timerView(state, now, { countdownDone }));
  if (dashWin && !dashWin.isDestroyed()) dashWin.webContents.send('glen-dashboard', dashboardView(state, dashboardDay(now), now, dashLive()));
}
function googleReady() {
  const googleSettings = state.settings.google;
  return Boolean(googleSettings.clientId && googleSettings.tokens?.refreshToken);
}
function scheduleMeetings(day, force) {
  if (!googleReady()) {
    if (meetings.items.length || meetings.error || meetings.day) {
      meetings = { day: '', at: 0, items: [], error: null };
      broadcast();
    }
    return;
  }
  if (!force && meetings.day === day && Date.now() - meetings.at < 60000) return;
  if (meetingFlight) {
    if (force) meetingAgain = true;
    return;
  }
  meetingFlight = pullMeetings(day).finally(() => {
    meetingFlight = null;
    if (meetingAgain) { meetingAgain = false; scheduleMeetings(dashboardDay(), true); }
  });
}
async function pullMeetings(day) {
  try {
    const run = async (force) => {
      const token = await accessTokenFor(state, fetch, (next) => {
        commit(model.setGoogleTokens(state, next), { sync: false });
      }, force);
      const bounds = dayBounds(day);
      return google.listEvents({
        fetchImpl: fetch, token, calendarId: state.settings.google.calendarId,
        timeMin: bounds.start, timeMax: bounds.end,
      });
    };
    let items;
    try { items = await run(false); }
    catch (err) { if (err.status !== 401) throw err; items = await run(true); }
    if (dashboardDay() !== day) return;
    meetings = { day, at: Date.now(), items: shapeMeetings(items, glenEventIds(state, day)), error: null };
  } catch (err) {
    if (dashboardDay() !== day) return;
    meetings = { day, at: Date.now(), items: [], error: clip(err.message) };
  }
  broadcast();
}
function noteDirty(before, after) {
  const now = Date.now();
  const beforeMap = new Map(before.sessions.map((session) => [session.id, JSON.stringify(session)]));
  for (const session of after.sessions) {
    if (beforeMap.get(session.id) !== JSON.stringify(session)) {
      for (const day of touchedDays(session, now)) dirty.add(day);
    }
    beforeMap.delete(session.id);
  }
  for (const id of beforeMap.keys()) {
    const session = before.sessions.find((item) => item.id === id);
    for (const day of touchedDays(session, now)) dirty.add(day);
  }
  if (before.settings.syncTarget !== after.settings.syncTarget && canSync(after)) dirty.add(time.dayKey(now));
}
function commit(next, { sync = true } = {}) {
  if (next === state) return { ok: true };
  const before = state;
  state = next;
  revision += 1;
  store.save(state);
  if (sync) noteDirty(before, state);
  broadcast();
  ensureTick();
  if (sync) scheduleSync();
  return { ok: true };
}
function apply(fn) {
  try { return commit(fn(state)); }
  catch (err) {
    if (err.name === 'GlenError') return { error: err.message };
    throw err;
  }
}
function markToday() {
  const now = Date.now();
  dirty.add(time.dayKey(now));
  const open = model.openSession(state);
  if (open) for (const day of touchedDays(open, now)) dirty.add(day);
  scheduleSync(400);
}
function scheduleSync(delay = 1200) {
  if (!canSync(state) || dirty.size === 0) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(enqueueSync, delay);
}
function enqueueSync() {
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  runSync().catch((err) => {
    state = model.setSyncStatus(state, { target: state.settings.syncTarget, error: clip(err.message) });
    store.save(state);
  }).finally(() => {
    syncing = false;
    live.syncing = false;
    broadcast();
    if (syncAgain) { syncAgain = false; if (canSync(state) && dirty.size) scheduleSync(400); }
  });
}
async function runSync() {
  if (!canSync(state) || dirty.size === 0) return;
  const days = [...dirty];
  dirty.clear();
  const snapshotRev = revision;
  live.syncing = true;
  broadcast();
  const result = await syncDays({ state, days, now: Date.now(), fetchImpl: fetch });
  state = {
    ...state,
    syncRecords: result.syncRecords,
    grokDays: result.grokDays,
    settings: {
      ...state.settings,
      google: { ...state.settings.google, tokens: result.googleTokens },
      syncStatus: { target: result.syncStatus.target, at: result.syncStatus.at, error: result.syncStatus.error ? clip(result.syncStatus.error) : null },
    },
  };
  store.save(state);
  if (result.error) for (const day of days) dirty.add(day);
  else if (revision !== snapshotRev) markToday();
}
function ensureTick() {
  const running = model.openSession(state)?.status === 'running';
  if (running && !tickTimer) tickTimer = setInterval(() => {
    const before = model.openSession(state);
    const next = model.tick(state, Date.now());
    if (next !== state) {
      const after = model.openSession(next);
      if (before && before.mode === 'down' && before.status === 'running' && !after) {
        const tag = state.tags.find((item) => item.id === before.tagId);
        countdownDone = { name: tag ? tag.name : '' };
      }
      commit(next);
    }
  }, 200);
  if (running && !followTimer) followTimer = setInterval(() => markToday(), 60000);
  if (!running) {
    clearInterval(tickTimer); clearInterval(followTimer);
    tickTimer = null; followTimer = null;
  }
}
function visiblePoint(pos) {
  if (!pos) return {};
  const ok = screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    return pos.x >= area.x && pos.x < area.x + area.width && pos.y >= area.y && pos.y < area.y + area.height;
  });
  return ok ? { x: pos.x, y: pos.y } : {};
}
function placeTimer(size) {
  const bounds = timerWin.getBounds();
  const area = screen.getDisplayMatching(bounds).workArea;
  let x = Math.min(Math.max(area.x, bounds.x), area.x + area.width - size.width);
  let y = Math.min(Math.max(area.y, bounds.y), area.y + area.height - size.height);
  timerWin.setBounds({ x, y, width: size.width, height: size.height });
  liftTimer(timerWin);
}
function saveBounds() {
  if (!state) return;
  const windowBounds = { ...state.settings.window };
  if (timerWin && !timerWin.isDestroyed()) {
    const b = timerWin.getBounds();
    windowBounds.timer = { x: b.x, y: b.y };
  }
  if (dashWin && !dashWin.isDestroyed()) windowBounds.dashboard = dashWin.getBounds();
  state = { ...state, settings: { ...state.settings, window: windowBounds } };
  store.save(state);
}
function createTimer() {
  const preload = path.join(__dirname, 'preload.js');
  const win = new BrowserWindow({
    ...windows.timerWindowOptions(preload),
    ...visiblePoint(state.settings.window.timer),
    icon: path.join(__dirname, '../../assets/icon.png'),
  });
  timerWin = win;
  liftTimer(win);
  win.once('ready-to-show', () => { liftTimer(win); win.show(); });
  win.on('move', () => saveBounds());
  win.on('closed', () => { timerWin = null; if (!smoke) app.quit(); });
  return win.loadFile(path.join(__dirname, '../renderer/timer.html'));
}
function createDashboard() {
  if (dashWin && !dashWin.isDestroyed()) { dashWin.show(); dashWin.focus(); broadcast(); return Promise.resolve(); }
  const preload = path.join(__dirname, 'preload.js');
  const saved = state.settings.window.dashboard;
  const options = windows.decorateDashboard(windows.dashboardWindowOptions(preload), process.platform);
  if (saved && visiblePoint(saved).x !== undefined) {
    options.x = saved.x; options.y = saved.y; options.width = saved.width; options.height = saved.height;
  }
  const win = new BrowserWindow({ ...options, icon: path.join(__dirname, '../../assets/icon.png') });
  dashWin = win;
  win.once('ready-to-show', () => win.show());
  win.on('resize', () => saveBounds());
  win.on('move', () => saveBounds());
  win.on('closed', () => { dashWin = null; });
  return win.loadFile(path.join(__dirname, '../renderer/dashboard.html'));
}
function handleAfk(result) {
  away = result.track;
  if (result.drop) {
    const next = afk.applyDrop(state, result.drop);
    if (next !== state) commit(next);
  }
  askIdle();
}
function askIdle() {
  if (!away.pending || away.asking || away.suspend || away.lock) return;
  const pending = away.pending;
  const session = model.openSession(state);
  if (!session || session.id !== pending.sessionId || session.status !== 'running' || session.mode !== 'up') {
    away = { ...away, pending: null };
    return;
  }
  const parent = timerWin && !timerWin.isDestroyed() ? timerWin : null;
  const options = {
    type: 'question',
    buttons: ['Keep', 'Drop'],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    title: 'Glen',
    message: `You stopped for ${time.formatBlock(pending.until - pending.from)}.`,
    detail: 'Keep that stretch in this block, or drop it.',
  };
  away = { ...away, asking: true };
  const shown = parent ? dialog.showMessageBox(parent, options) : dialog.showMessageBox(options);
  shown.then((result) => {
    away = { ...away, asking: false };
    if (away.pending && away.pending.sessionId === pending.sessionId && away.pending.from === pending.from) {
      away = { ...away, pending: null };
    }
    if (result.response !== 1) return;
    const next = afk.applyDrop(state, pending);
    if (next !== state) commit(next);
  }).catch(() => {
    away = { ...away, asking: false };
  });
}
function installAfk() {
  const events = { suspend: 'suspend', resume: 'resume', 'lock-screen': 'lock', 'unlock-screen': 'unlock' };
  for (const [name, event] of Object.entries(events)) {
    powerMonitor.on(name, () => handleAfk(afk.onPower(away, event, Date.now(), state)));
  }
  idleWatch = setInterval(() => {
    let idleMs = 0;
    try { idleMs = powerMonitor.getSystemIdleTime() * 1000; }
    catch { return; }
    handleAfk(afk.onIdle(away, Date.now(), idleMs, state));
  }, 2000);
}
function installMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'Window', submenu: [
      { label: 'Day', accelerator: 'CmdOrCtrl+D', click: () => createDashboard() },
      { label: 'Minimize', click: () => { if (timerWin && !timerWin.isDestroyed()) timerWin.webContents.send('glen-collapse'); } },
      { role: 'close' },
      { type: 'separator' },
      { role: 'quit' },
    ] },
  ]));
}
function fail(error) { return { error: error.message || String(error) }; }
function installIpc() {
  ipcMain.handle('timer:get', () => timerView(state, Date.now(), { countdownDone }));
  ipcMain.handle('dashboard:get', () => {
    const day = dashboardDay();
    scheduleMeetings(day, false);
    return dashboardView(state, day, Date.now(), dashLive());
  });
  ipcMain.handle('window:collapse', () => {
    if (!timerWin || timerWin.isDestroyed()) return { ok: false };
    placeTimer(windows.TIMER_MINI);
    return { ok: true };
  });
  ipcMain.handle('window:expand', () => {
    if (!timerWin || timerWin.isDestroyed()) return { ok: false };
    placeTimer(windows.TIMER_EXPANDED);
    return { ok: true };
  });
  ipcMain.handle('app:quit', () => { app.quit(); return { ok: true }; });
  ipcMain.handle('dashboard:open', () => { createDashboard(); return { ok: true }; });
  ipcMain.handle('dashboard:day', (_e, day) => {
    if (!time.isDayKey(day)) return { error: 'Unknown day.' };
    selectedDay = day; scheduleMeetings(day, true); broadcast(); return { ok: true };
  });
  ipcMain.handle('dashboard:shift', (_e, delta) => {
    selectedDay = time.shiftDay(dashboardDay(), Number(delta) === -1 ? -1 : 1);
    scheduleMeetings(selectedDay, true); broadcast(); return { ok: true };
  });
  ipcMain.handle('tag:commit', (_e, name) => apply((current) => model.commitTag(current, String(name || ''), Date.now())));
  ipcMain.handle('mode:set', (_e, mode) => { countdownDone = null; return apply((current) => model.setMode(current, mode)); });
  ipcMain.handle('seconds:set', (_e, show) => apply((current) => model.setShowSeconds(current, Boolean(show))));
  ipcMain.handle('target:set', (_e, ms) => { countdownDone = null; return apply((current) => model.setTarget(current, Number(ms))); });
  ipcMain.handle('block:edit', (_e, payload) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const key = String(input.key || '');
    const segmentId = key.split('@')[0];
    const day = key.slice(segmentId.length + 1);
    if (!segmentId || !time.isDayKey(day)) return { error: 'That block is gone.' };
    const patch = {};
    if (typeof input.tag === 'string') patch.tagName = input.tag.slice(0, 40);
    if (typeof input.start === 'string') {
      const start = time.clockOnDay(day, input.start);
      if (start == null) return { error: 'Use a time like 08:20.' };
      patch.start = start;
    }
    if (typeof input.end === 'string') {
      if (input.end.trim().toLowerCase() === 'now') patch.end = null;
      else {
        const end = time.clockOnDay(day, input.end);
        if (end == null) return { error: 'Use a time like 10:05.' };
        patch.end = end;
      }
    }
    return apply((current) => {
      let next = current;
      if (patch.tagName != null) next = model.retagBlock(next, segmentId, patch.tagName);
      if (patch.start != null || patch.end !== undefined) next = model.moveBlock(next, segmentId, patch, Date.now());
      return next;
    });
  });
  ipcMain.handle('block:delete', (_e, key) => {
    const segmentId = String(key || '').split('@')[0];
    if (!segmentId) return { error: 'That block is gone.' };
    return apply((current) => model.deleteBlock(current, segmentId, Date.now()));
  });
  ipcMain.handle('gap:fill', (_e, payload) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const day = String(input.day || '');
    if (!time.isDayKey(day)) return { error: 'That stretch is gone.' };
    const start = Number(input.start);
    const end = input.end == null || input.end === 'now' ? Date.now() : Number(input.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { error: 'That stretch is gone.' };
    const bounds = dayBounds(day);
    if (start < bounds.start || start >= bounds.end || end <= start || end > bounds.end) {
      return { error: 'That stretch is gone.' };
    }
    const now = Date.now();
    if (start > now + 60000 || end > now + 60000) return { error: 'That time has not happened yet.' };
    return apply((current) => model.fillGap(current, start, end, input.name, now));
  });
  ipcMain.handle('day:bounds', (_e, payload) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const day = String(input.day || '');
    if (!time.isDayKey(day)) return { error: 'Unknown day.' };
    const startText = typeof input.start === 'string' ? input.start.trim() : '';
    const endText = typeof input.end === 'string' ? input.end.trim() : '';
    if (!startText && !endText) return apply((current) => model.setDayBounds(current, day, null, null));
    const start = time.clockOnDay(day, startText);
    const end = time.clockOnDay(day, endText);
    if (start == null || end == null) return { error: 'Use a time like 07:30.' };
    const now = Date.now();
    if (start > now + 60000 || end > now + 60000) return { error: 'That time has not happened yet.' };
    return apply((current) => model.setDayBounds(current, day, start, end));
  });
  ipcMain.handle('day-target:set', (_e, text) => {
    const ms = time.parseDayTarget(text);
    if (ms == null) return { error: 'Use hours, such as 6h.' };
    return apply((current) => model.setDayTarget(current, ms));
  });
  ipcMain.handle('target:nudge', (_e, payload) => {
    const group = payload && payload.group;
    const delta = Number(payload && payload.delta);
    if (!['h', 'm', 's'].includes(group) || !Number.isFinite(delta)) return { error: 'Unknown change.' };
    countdownDone = null;
    return apply((current) => model.nudge(current, group, Math.max(-30, Math.min(30, Math.trunc(delta)))));
  });
  ipcMain.handle('run:toggle', () => {
    const open = model.openSession(state);
    const now = Date.now();
    if (!open) { countdownDone = null; return apply((current) => model.start(current, now)); }
    if (open.status === 'running') return apply((current) => model.pause(current, now));
    return apply((current) => model.resume(current, now));
  });
  ipcMain.handle('run:end', () => apply((current) => model.end(current, Date.now())));
  ipcMain.handle('sync:set', (_e, target) => apply((current) => model.setSyncTarget(current, target)));
  ipcMain.handle('sync:now', () => {
    if (!canSync(state)) return { error: 'Connect that destination first.' };
    markToday(); return { ok: true };
  });
  ipcMain.handle('google:save', (_e, payload) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const result = apply((current) => model.saveGoogleClient(current, {
      clientId: typeof input.clientId === 'string' ? input.clientId.slice(0, 300) : undefined,
      clientSecret: typeof input.clientSecret === 'string' ? input.clientSecret.slice(0, 300) : undefined,
      calendarId: typeof input.calendarId === 'string' ? input.calendarId.slice(0, 200) : undefined,
    }));
    if (canSync(state)) markToday();
    return result;
  });
  ipcMain.handle('google:import', async () => {
    const parent = dashWin && !dashWin.isDestroyed() ? dashWin : timerWin;
    const picked = await dialog.showOpenDialog(parent, { title: 'Desktop client JSON', properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (picked.canceled || !picked.filePaths[0]) return { ok: true };
    try { return apply((current) => model.saveGoogleClient(current, google.parseCredentialsJson(fs.readFileSync(picked.filePaths[0], 'utf8')))); }
    catch (err) { return fail(err); }
  });
  ipcMain.handle('google:connect', async () => {
    if (connecting) return { error: 'Already waiting for the browser.' };
    const { clientId, clientSecret } = state.settings.google;
    if (!clientId) return { error: 'Add the Desktop client id and secret first.' };
    live.googleConnecting = true; broadcast();
    connecting = connectGoogle({ clientId, clientSecret, openUrl: (url) => shell.openExternal(url) })
      .then((tokens) => {
        commit(model.setGoogleTokens(state, tokens));
        commit(model.setSyncStatus(state, { target: state.settings.syncTarget, error: null, at: state.settings.syncStatus?.at || null }));
        if (state.settings.syncTarget === 'google') markToday();
        scheduleMeetings(dashboardDay(), true);
        return { ok: true };
      }).catch((err) => fail(err)).finally(() => { connecting = null; live.googleConnecting = false; broadcast(); });
    return connecting;
  });
  ipcMain.handle('google:disconnect', () => {
    meetings = { day: '', at: 0, items: [], error: null };
    return apply((current) => model.clearGoogleTokens(current));
  });
  ipcMain.handle('google:forget', () => {
    meetings = { day: '', at: 0, items: [], error: null };
    return apply((current) => model.forgetGoogle(current));
  });
  ipcMain.handle('grok:save', (_e, payload) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const result = apply((current) => model.saveGrok(current, {
      apiKey: typeof input.apiKey === 'string' ? input.apiKey.slice(0, 500) : undefined,
      managementKey: typeof input.managementKey === 'string' ? input.managementKey.slice(0, 500) : undefined,
      collectionId: typeof input.collectionId === 'string' ? input.collectionId.slice(0, 200) : undefined,
      clearApiKey: Boolean(input.clearApiKey),
      clearManagementKey: Boolean(input.clearManagementKey),
    }));
    if (canSync(state)) markToday();
    return result;
  });
  ipcMain.handle('grok:forget', () => apply((current) => model.saveGrok(current, { clearApiKey: true, clearManagementKey: true, collectionId: '' })));
  ipcMain.handle('grok:check', async () => {
    const { apiKey, managementKey } = state.settings.grok;
    if (!apiKey) return { error: 'Add your xAI API key.' };
    try {
      await grok.checkApiKey({ fetchImpl: fetch, apiKey });
      if (managementKey) await grok.checkManagementKey({ fetchImpl: fetch, managementKey });
      state = model.setSyncStatus(state, { target: 'grok', error: null, at: state.settings.syncStatus?.at || null });
      store.save(state); broadcast(); return { ok: true };
    } catch (err) {
      const message = clip(err.message);
      state = model.setSyncStatus(state, { target: 'grok', error: message, at: state.settings.syncStatus?.at || null });
      store.save(state); broadcast(); return { error: message };
    }
  });
  ipcMain.handle('grok:create-collection', async () => {
    if (!state.settings.grok.managementKey) return { error: 'Add a management key that can create collections.' };
    try {
      const collectionId = await grok.createCollection({ fetchImpl: fetch, managementKey: state.settings.grok.managementKey });
      return apply((current) => model.saveGrok(current, { collectionId }));
    } catch (err) { return fail(err); }
  });
}

async function runSmoke() {
  const watch = setTimeout(() => { console.error('smoke timed out'); app.exit(1); }, 25000);
  try {
    if (!timerWin || !timerWin.isAlwaysOnTop()) throw new Error('timer is not always on top');
    const full = timerWin.getBounds();
    if (Math.abs(full.width - windows.TIMER_EXPANDED.width) > 8) throw new Error(`timer width ${full.width}`);
    await createDashboard();
    if (dashWin.isAlwaysOnTop()) throw new Error('dashboard should not stay on top');
    await timerWin.webContents.executeJavaScript("glen.setMode('down')");
    await timerWin.webContents.executeJavaScript("glen.commitTag('writing')");
    await new Promise((resolve) => setTimeout(resolve, 250));
    const withSeconds = await timerWin.webContents.executeJavaScript("document.querySelectorAll('.flap').length");
    await timerWin.webContents.executeJavaScript('glen.setSeconds(false)');
    await new Promise((resolve) => setTimeout(resolve, 200));
    const withoutSeconds = await timerWin.webContents.executeJavaScript("document.querySelectorAll('.flap').length");
    if (withSeconds !== 6 || withoutSeconds !== 4) throw new Error(`flaps ${withSeconds} ${withoutSeconds}`);
    await timerWin.webContents.executeJavaScript('glen.setSeconds(true)');
    await timerWin.webContents.executeJavaScript("document.getElementById('minimize').click()");
    await new Promise((resolve) => setTimeout(resolve, 400));
    const mini = timerWin.getBounds();
    const bar = await timerWin.webContents.executeJavaScript(`({
      instrument: document.getElementById('instrument').hidden,
      mini: document.getElementById('mini').hidden,
      time: document.getElementById('mini-time').textContent,
      tag: document.getElementById('mini-tag').textContent,
      mark: document.getElementById('quit-mini').textContent,
    })`);
    if (!timerWin.isAlwaysOnTop()) throw new Error('minimized bar is not on top');
    if (Math.abs(mini.width - full.width) > 4) throw new Error(`minimized width ${mini.width} vs ${full.width}`);
    if (mini.height >= full.height - 40) throw new Error(`minimized is not shorter ${mini.height}`);
    if (bar.instrument !== true || bar.mini !== false || !bar.time || bar.tag !== 'writing' || bar.mark !== '×') {
      throw new Error(`thin bar ${JSON.stringify(bar)}`);
    }
    const captureArg = process.argv.find((arg) => arg.startsWith('--glen-capture='));
    if (captureArg) {
      const dir = captureArg.slice('--glen-capture='.length);
      fs.mkdirSync(dir, { recursive: true });
      await timerWin.webContents.executeJavaScript("document.documentElement.style.background='#ffffff'; document.body.style.background='#ffffff';");
      await new Promise((resolve) => setTimeout(resolve, 80));
      fs.writeFileSync(path.join(dir, 'glen-timer-mini.png'), (await timerWin.capturePage()).toPNG());
    }
    console.log(JSON.stringify({ ok: true, full, mini, bar }));
    clearTimeout(watch);
    app.exit(0);
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    clearTimeout(watch);
    app.exit(1);
  }
}

if (gotLock) {
  app.on('second-instance', () => {
    if (!timerWin) return;
    if (timerWin.isMinimized()) timerWin.restore();
    timerWin.show(); timerWin.focus();
  });
  app.whenReady().then(async () => {
    store = new Store(dataFile());
    state = store.state;
    live.dataPath = dataFile();
    installIpc();
    installMenu();
    installAfk();
    if (process.platform === 'darwin' && app.dock) app.dock.setIcon(path.join(__dirname, '../../assets/icon.png'));
    ensureTick();
    if (canSync(state)) { dirty.add(time.dayKey(Date.now())); scheduleSync(2000); }
    await createTimer();
    if (smoke) await runSmoke();
  });
  app.on('before-quit', () => { clearInterval(idleWatch); saveBounds(); });
  app.on('window-all-closed', () => app.quit());
}
