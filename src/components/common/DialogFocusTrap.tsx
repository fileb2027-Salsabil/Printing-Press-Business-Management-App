import React, { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const isElementVisible = (el: HTMLElement): boolean => {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (el.offsetParent === null && style.position !== 'fixed' && el.getClientRects().length === 0) {
    return false;
  }
  return true;
};

const getFocusableElements = (container: HTMLElement): HTMLElement[] => {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.tabIndex >= 0 && isElementVisible(el)
  );
};

const isSameRadioGroup = (a: HTMLElement, b: HTMLElement): boolean => {
  if (a instanceof HTMLInputElement && b instanceof HTMLInputElement) {
    return a.type === 'radio' && b.type === 'radio' && Boolean(a.name) && a.name === b.name;
  }
  return false;
};

const getTopmostOpenModal = (): HTMLElement | null => {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('div.fixed.inset-0')
  ).filter((el) => {
    if (!isElementVisible(el)) return false;
    return getFocusableElements(el).length > 0;
  });

  if (candidates.length === 0) return null;

  let topModal = candidates[0];
  let topZ = Number(window.getComputedStyle(topModal).zIndex) || 0;

  for (let i = 1; i < candidates.length; i++) {
    const el = candidates[i];
    const z = Number(window.getComputedStyle(el).zIndex) || 0;
    if (z >= topZ) {
      topZ = z;
      topModal = el;
    }
  }

  return topModal;
};

export const DialogFocusTrap: React.FC = () => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;

      const topModal = getTopmostOpenModal();
      if (!topModal) return;

      const focusables = getFocusableElements(topModal);
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (!active || !topModal.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (e.shiftKey) {
        if (active === first || isSameRadioGroup(active, first)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last || isSameRadioGroup(active, last)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, []);

  return null;
};
