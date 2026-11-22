(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GlenClock = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_SECONDS = 99 * 3600 + 59 * 60 + 59;

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function formatStopwatch(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${pad(m)}:${pad(s)}`;
    return `${m}:${pad(s)}`;
  }

  function countdownSeconds(ms) {
    if (ms <= 0) return 0;
    return Math.min(MAX_SECONDS, Math.ceil(ms / 1000));
  }

  function clockParts(ms) {
    const total = Math.max(0, Math.round(Number(ms) / 1000));
    const capped = Math.min(MAX_SECONDS, total);
    return {
      h: Math.floor(capped / 3600),
      m: Math.floor((capped % 3600) / 60),
      s: capped % 60,
    };
  }

  function setClockDigit(targetMs, index, digit, showSeconds) {
    const { h, m, s } = clockParts(targetMs);
    const chars = [
      ...pad(h).slice(-2),
      ...pad(m),
      ...(showSeconds ? pad(s) : []),
    ];
    const at = Number(index);
    if (!Number.isInteger(at) || at < 0 || at >= chars.length) {
      return (h * 3600 + m * 60 + s) * 1000;
    }
    let value = Math.min(9, Math.max(0, Math.trunc(Number(digit)) || 0));
    const minuteTens = at === 2;
    const secondTens = showSeconds && at === 4;
    if ((minuteTens || secondTens) && value > 5) value = 5;
    chars[at] = String(value);
    const hours = Number(chars[0] + chars[1]);
    const minutes = Number(chars[2] + chars[3]);
    const seconds = showSeconds ? Number(chars[4] + chars[5]) : s;
    return (hours * 3600 + minutes * 60 + seconds) * 1000;
  }

  function flipGroups(ms, showSeconds) {
    const total = countdownSeconds(ms);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const groups = [
      { id: 'h', label: 'hours', digits: pad(h) },
      { id: 'm', label: 'minutes', digits: pad(m) },
    ];
    if (showSeconds) groups.push({ id: 's', label: 'seconds', digits: pad(s) });
    return groups;
  }

  function compactClock(ms, mode, showSeconds) {
    if (mode !== 'down') return formatStopwatch(ms);
    return flipGroups(ms, showSeconds).map((group) => group.digits).join(':');
  }

  return { formatStopwatch, countdownSeconds, flipGroups, setClockDigit, compactClock };
}));
