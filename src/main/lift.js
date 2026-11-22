function liftTimer(win) {
  const levels = ['screen-saver', 'pop-up-menu', 'floating'];
  for (const level of levels) {
    try {
      win.setAlwaysOnTop(true, level);
      if (win.isAlwaysOnTop()) break;
    } catch { /* this platform rejected the level */ }
  }
  if (!win.isAlwaysOnTop()) {
    try { win.setAlwaysOnTop(true); } catch { /* already as high as the OS allows */ }
  }
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    try { win.setVisibleOnAllWorkspaces(true); } catch { /* no virtual desktops */ }
  }
  try { win.setFullScreenable(false); } catch { /* ignore */ }
}

module.exports = { liftTimer };
