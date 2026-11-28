const tagInput = document.getElementById('tag');
const face = document.getElementById('face');
const tagList = document.getElementById('tag-list');
const runButton = document.getElementById('run');
const endButton = document.getElementById('end');
const secButton = document.getElementById('sec');
const presets = document.getElementById('presets');
const upButton = document.getElementById('up');
const downButton = document.getElementById('down');
const miniTime = document.getElementById('mini-time');
const miniTag = document.getElementById('mini-tag');
const flip = GlenFlip.mount(face);

let view = null;
let plain = null;
let cursor = null;
let draftMs = null;

function shownMs(now) {
  if (view.done) return 0;
  if (!view.session && view.mode === 'down' && draftMs != null) return draftMs;
  if (!view.session) return view.mode === 'down' ? view.targetMs : 0;
  const extra = view.session.status === 'running' ? Math.max(0, now - view.sentAt) : 0;
  if (view.mode === 'down') return Math.max(0, view.session.remainingMs - extra);
  return view.session.elapsedMs + extra;
}

function digitCount() {
  return view && view.showSeconds ? 6 : 4;
}

function focusClock(index) {
  if (!view || !view.countdownEditable) return;
  cursor = Math.max(0, Math.min(digitCount() - 1, index));
  face.focus();
  paintFace();
}

function targetMs() {
  return draftMs == null ? view.targetMs : draftMs;
}

function paintFace() {
  if (!view) return;
  const ms = shownMs(Date.now());
  const clock = GlenClock.compactClock(ms, view.mode, view.showSeconds);
  if (miniTime.textContent !== clock) miniTime.textContent = clock;
  if (view.mode === 'down') {
    plain = null;
    face.classList.add('no-drag');
    if (!view.countdownEditable) cursor = null;
    face.tabIndex = view.countdownEditable ? 0 : -1;
    const groups = GlenClock.flipGroups(ms, view.showSeconds);
    flip.update(groups, {
      editable: view.countdownEditable,
      cursor,
      onFocus: focusClock,
      onNudge: (group, delta) => { draftMs = null; glen.nudge(group, delta); },
    });
    face.setAttribute('aria-label', groups.map((group) => `${group.digits} ${group.label}`).join(', '));
    return;
  }
  face.dataset.signature = '';
  face.classList.remove('no-drag');
  face.tabIndex = -1;
  const text = GlenClock.formatStopwatch(ms);
  if (!plain) {
    face.replaceChildren();
    plain = document.createElement('div');
    plain.className = 'plain';
    face.append(plain);
  }
  if (plain.textContent !== text) plain.textContent = text;
  face.setAttribute('aria-label', text);
}

function paintChrome() {
  if (!view) return;
  const running = view.session?.status === 'running';
  const paused = view.session?.status === 'paused';
  document.body.classList.toggle('running', Boolean(running));
  document.body.classList.toggle('paused', Boolean(paused));
  document.body.classList.toggle('finished', Boolean(view.done));
  const doneLine = document.getElementById('done');
  if (doneLine) doneLine.hidden = !view.done;
  upButton.setAttribute('aria-pressed', String(view.mode === 'up'));
  downButton.setAttribute('aria-pressed', String(view.mode === 'down'));
  upButton.disabled = view.locked;
  downButton.disabled = view.locked;
  runButton.textContent = running ? 'Pause' : paused ? 'Resume' : 'Start';
  runButton.setAttribute('aria-label', runButton.textContent);
  endButton.hidden = !view.session;
  secButton.hidden = view.mode !== 'down';
  secButton.setAttribute('aria-pressed', String(view.showSeconds));
  secButton.setAttribute('aria-label', view.showSeconds ? 'Hide seconds' : 'Show seconds');
  presets.hidden = !view.countdownEditable;
  const active = view.tags.find((tag) => tag.id === view.activeTagId);
  const name = view.done && view.doneTag ? view.doneTag : (active ? active.name : '');
  if (document.activeElement !== tagInput && tagInput.value !== name) tagInput.value = name;
  miniTag.textContent = name || 'Tag';
  tagList.replaceChildren();
  for (const tag of view.tags) {
    const option = document.createElement('option');
    option.value = tag.name;
    tagList.append(option);
  }
}

function applyView(next) {
  if (draftMs != null && next.targetMs === draftMs) draftMs = null;
  view = next;
  paintChrome();
  paintFace();
}

upButton.addEventListener('click', () => glen.setMode('up'));
downButton.addEventListener('click', () => glen.setMode('down'));
runButton.addEventListener('click', async () => {
  const result = await glen.toggleRun();
  if (result && result.error) {
    tagInput.placeholder = 'Name a tag first';
    tagInput.focus();
  }
});
endButton.addEventListener('click', () => glen.endRun());
secButton.addEventListener('click', () => glen.setSeconds(!view.showSeconds));
presets.addEventListener('click', (event) => {
  const button = event.target.closest('[data-min]');
  if (!button) return;
  draftMs = null;
  cursor = null;
  glen.setTarget(Number(button.dataset.min) * 60 * 1000);
});
document.getElementById('day').addEventListener('click', () => glen.openDay());

const instrument = document.getElementById('instrument');
const mini = document.getElementById('mini');

async function collapse() {
  if (document.body.classList.contains('is-mini')) return;
  document.body.classList.add('is-mini');
  instrument.hidden = true;
  mini.hidden = false;
  await glen.collapse();
}

async function expand() {
  if (!document.body.classList.contains('is-mini')) return;
  document.body.classList.remove('is-mini');
  mini.hidden = true;
  instrument.hidden = false;
  await glen.expand();
}

document.getElementById('minimize').addEventListener('click', collapse);
document.getElementById('restore').addEventListener('click', expand);
document.getElementById('quit').addEventListener('click', () => glen.quit());
document.getElementById('quit-mini').addEventListener('click', (event) => {
  event.stopPropagation();
  glen.quit();
});
glen.onCollapse(collapse);

let committing = null;
async function commitTag() {
  const name = tagInput.value.trim();
  if (!name || committing) return;
  committing = name;
  try {
    const result = await glen.commitTag(name);
    if (result && result.error) tagInput.placeholder = 'Name a tag first';
  } finally {
    committing = null;
  }
}
tagInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') { event.preventDefault(); tagInput.blur(); }
});
tagInput.addEventListener('blur', commitTag);
tagInput.addEventListener('change', commitTag);

face.addEventListener('keydown', (event) => {
  if (!view || !view.countdownEditable || cursor == null) return;
  if (/^\d$/.test(event.key)) {
    event.preventDefault();
    draftMs = GlenClock.setClockDigit(targetMs(), cursor, Number(event.key), view.showSeconds);
    cursor = Math.min(digitCount() - 1, cursor + 1);
    glen.setTarget(draftMs);
    paintFace();
    return;
  }
  if (event.key === 'Backspace') {
    event.preventDefault();
    cursor = Math.max(0, cursor - 1);
    draftMs = GlenClock.setClockDigit(targetMs(), cursor, 0, view.showSeconds);
    glen.setTarget(draftMs);
    paintFace();
    return;
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    draftMs = null;
    glen.nudge(cursor < 2 ? 'h' : cursor < 4 ? 'm' : 's', event.key === 'ArrowUp' ? 1 : -1);
  }
});
face.addEventListener('focusout', (event) => {
  if (face.contains(event.relatedTarget)) return;
  cursor = null;
});

window.addEventListener('keydown', (event) => {
  if (event.target === tagInput || event.target.closest('button') || event.target === face) return;
  if (event.code === 'Space') { event.preventDefault(); runButton.click(); }
});

glen.onTimer(applyView);
glen.getTimer().then(applyView);
setInterval(paintFace, 100);
window.__glenReady = true;
