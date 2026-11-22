(function () {
  let onNudge = function () {};
  let onFocus = function () {};
  let editable = false;

  function flap() {
    const el = document.createElement('div');
    el.className = 'flap';
    el.innerHTML = '<div class="half top"><span></span></div><div class="half bottom"><span></span></div><div class="leaf"><span></span></div>';
    return el;
  }

  function colon() {
    const el = document.createElement('div');
    el.className = 'colon';
    el.innerHTML = '<i></i><i></i>';
    return el;
  }

  function groupEl(group) {
    const el = document.createElement('div');
    el.className = 'group';
    el.dataset.group = group.id;
    el.setAttribute('role', 'group');
    for (const _digit of group.digits) el.append(flap());
    return el;
  }

  function setFlap(el, digit) {
    const next = String(digit);
    const prev = el.dataset.d;
    el.querySelector('.top span').textContent = next;
    el.querySelector('.bottom span').textContent = next;
    if (prev == null || prev === next) {
      el.dataset.d = next;
      return;
    }
    const leaf = el.querySelector('.leaf');
    leaf.querySelector('span').textContent = prev;
    leaf.classList.remove('play');
    void el.offsetWidth;
    leaf.classList.add('play');
    el.dataset.d = next;
  }

  function mount(root) {
    root.addEventListener('mousedown', (event) => {
      if (!editable || event.button !== 0) return;
      event.preventDefault();
      const hit = event.target.closest('.flap');
      const index = hit && hit.dataset.index != null ? Number(hit.dataset.index) : 0;
      root.focus();
      onFocus(index);
    });
    root.addEventListener('wheel', (event) => {
      const group = event.target.closest('[data-group]');
      if (!group || !group.classList.contains('editable')) return;
      event.preventDefault();
      onNudge(group.dataset.group, event.deltaY > 0 ? -1 : 1);
    }, { passive: false });

    return {
      update(groups, options) {
        onNudge = options.onNudge || onNudge;
        onFocus = options.onFocus || onFocus;
        editable = Boolean(options.editable);
        const signature = groups.map((group) => group.id).join('');
        if (root.dataset.signature !== signature) {
          root.dataset.signature = signature;
          root.replaceChildren();
          groups.forEach((group, index) => {
            if (index) root.append(colon());
            root.append(groupEl(group));
          });
        }
        let index = 0;
        for (const group of groups) {
          const el = root.querySelector(`[data-group="${group.id}"]`);
          const flaps = [...el.querySelectorAll(':scope > .flap')];
          [...group.digits].forEach((digit, flapIndex) => {
            const flapEl = flaps[flapIndex];
            flapEl.dataset.index = String(index);
            flapEl.classList.toggle('caret', options.cursor === index);
            setFlap(flapEl, digit);
            index += 1;
          });
          el.classList.toggle('editable', editable);
          el.tabIndex = -1;
          el.setAttribute('aria-label', `${group.label} ${group.digits}`);
        }
      },
    };
  }

  window.GlenFlip = { mount };
}());
