const TIMER_EXPANDED = { width: 448, height: 332 };
const TIMER_MINI = { width: TIMER_EXPANDED.width, height: 64 };

function webPreferences(preload) {
  return {
    preload,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    backgroundThrottling: false,
  };
}

function timerWindowOptions(preload) {
  return {
    width: TIMER_EXPANDED.width,
    height: TIMER_EXPANDED.height,
    minWidth: TIMER_EXPANDED.width,
    maxWidth: TIMER_EXPANDED.width,
    minHeight: TIMER_MINI.height,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: false,
    autoHideMenuBar: true,
    show: false,
    backgroundColor: '#00000000',
    title: 'Glen',
    webPreferences: webPreferences(preload),
  };
}

function dashboardWindowOptions(preload) {
  return {
    width: 1180,
    height: 860,
    minWidth: 760,
    minHeight: 560,
    show: false,
    alwaysOnTop: false,
    backgroundColor: '#f4f1ea',
    autoHideMenuBar: true,
    title: 'Glen',
    webPreferences: webPreferences(preload),
  };
}

function decorateDashboard(options, platform) {
  if (platform === 'darwin') {
    return {
      ...options,
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 18, y: 16 },
    };
  }
  return options;
}

module.exports = {
  TIMER_EXPANDED,
  TIMER_MINI,
  timerWindowOptions,
  dashboardWindowOptions,
  decorateDashboard,
};
