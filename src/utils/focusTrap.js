const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function getFocusableElements(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
    const style = window.getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && el.offsetParent !== null;
  });
}

/**
 * Traps keyboard Tab focus inside `container` while active and restores focus
 * to the previously active element when cleaned up.
 */
export function attachFocusTrap(container, initialFocusEl = null) {
  if (!container) return () => {};
  const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const focusTimer = requestAnimationFrame(() => {
    if (initialFocusEl && typeof initialFocusEl.focus === 'function') {
      initialFocusEl.focus({ preventScroll: true });
      return;
    }
    const items = getFocusableElements(container);
    if (items.length > 0) {
      items[0].focus({ preventScroll: true });
    }
  });

  const handleKeyDown = (e) => {
    if (e.key !== 'Tab') return;
    const items = getFocusableElements(container);
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  };

  container.addEventListener('keydown', handleKeyDown);

  return () => {
    cancelAnimationFrame(focusTimer);
    container.removeEventListener('keydown', handleKeyDown);
    if (previousActive && document.contains(previousActive)) {
      previousActive.focus({ preventScroll: true });
    }
  };
}
