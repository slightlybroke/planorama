/**
 * Accessibility utilities: live-region announcements, :user-invalid ARIA sync,
 * WAI-ARIA tablist keyboard behavior, and native <dialog> light-dismiss fallback.
 */

let politeRegion = null;
let assertiveRegion = null;
let politeTimer = null;

function ensureLiveRegions() {
  if (!politeRegion) {
    politeRegion = document.createElement('div');
    politeRegion.id = 'a11y-live-polite';
    politeRegion.setAttribute('aria-live', 'polite');
    politeRegion.setAttribute('aria-atomic', 'true');
    politeRegion.className = 'visually-hidden';
    document.body.append(politeRegion);
  }
  if (!assertiveRegion) {
    assertiveRegion = document.createElement('div');
    assertiveRegion.id = 'a11y-live-assertive';
    assertiveRegion.setAttribute('role', 'alert');
    assertiveRegion.setAttribute('aria-atomic', 'true');
    assertiveRegion.className = 'visually-hidden';
    document.body.append(assertiveRegion);
  }
}

export function announcePolite(message, delayMs = 200) {
  ensureLiveRegions();
  clearTimeout(politeTimer);
  politeRegion.textContent = '';
  politeTimer = setTimeout(() => {
    politeRegion.textContent = String(message || '').trim();
  }, delayMs);
}

export function announceAssertive(message) {
  ensureLiveRegions();
  assertiveRegion.textContent = '';
  setTimeout(() => {
    assertiveRegion.textContent = String(message || '').trim();
  }, 50);
}

/**
 * Synchronizes :user-invalid visual state with aria-invalid and conditional aria-describedby error IDs.
 */
export function initAccessibleFormValidation(root = document) {
  const flagged = new WeakSet();

  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const sync = (el) => {
    if (!el?.matches?.('input, select, textarea')) return;
    let invalid = false;
    try {
      invalid = el.matches(':user-invalid') || el.classList.contains('is-invalid');
    } catch {
      invalid = !el.validity.valid && el.dataset.interacted === 'true';
    }
    if (invalid) {
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
    }
  };

  root.querySelectorAll('input, select, textarea').forEach((el) => sync(el));
  root.addEventListener(
    'blur',
    (e) => {
      if (e.target?.dataset) e.target.dataset.interacted = 'true';
      sync(e.target);
    },
    true
  );
  root.addEventListener('input', (e) => {
    if (e.target?.hasAttribute?.('aria-invalid')) sync(e.target);
  });
  root.addEventListener('change', (e) => sync(e.target), true);
  root.addEventListener('invalid', (e) => sync(e.target), true);
}

/**
 * Wires WAI-ARIA tablist keyboard navigation (ArrowLeft, ArrowRight, Home, End)
 * with roving tabindex and selection-follows-focus.
 */
export function wireTablist(tablistEl, onSelect) {
  if (!tablistEl) return;
  const getTabs = () =>
    Array.from(tablistEl.querySelectorAll('[role="tab"]')).filter((t) => !t.disabled);

  tablistEl.addEventListener('keydown', (e) => {
    const tabs = getTabs();
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;

    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabs.length - 1;

    if (nextIdx >= 0) {
      e.preventDefault();
      const target = tabs[nextIdx];
      target.focus();
      onSelect(target.dataset.tab);
    }
  });

  tablistEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[role="tab"]');
    if (!btn || btn.disabled) return;
    onSelect(btn.dataset.tab);
  });
}

/**
 * Progressive-enhancement light dismiss for <dialog closedby="any"> on browsers lacking closedBy.
 */
export function initDialogLightDismiss(root = document) {
  if (typeof HTMLDialogElement === 'undefined') return;
  if ('closedBy' in HTMLDialogElement.prototype) return;

  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  for (const dialog of root.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) dialog.close();
      pressedOutside = false;
    });
  }
}
