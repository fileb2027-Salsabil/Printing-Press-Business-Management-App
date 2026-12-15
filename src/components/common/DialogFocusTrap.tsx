import React, { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const DROPDOWN_OPTION_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  '[role="option"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const DROPDOWN_HEIGHT_CLASS_RE = /\bmax-h-(?:24|28|32|36|40|44|48|52|56|60|64)\b/;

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

const isSearchDropdownContainer = (el: HTMLElement): boolean => {
  if (!isElementVisible(el)) return false;
  if (el.hasAttribute('data-search-dropdown')) return true;
  const cls = typeof el.className === 'string' ? el.className : '';
  if (!cls) return false;
  if (cls.includes('max-h-[9')) return false;
  return (
    cls.includes('overflow-y-auto') &&
    cls.includes('shadow') &&
    DROPDOWN_HEIGHT_CLASS_RE.test(cls)
  );
};

const getDropdownOptionItems = (dropdown: HTMLElement): HTMLElement[] => {
  return Array.from(dropdown.querySelectorAll<HTMLElement>(DROPDOWN_OPTION_SELECTOR)).filter(
    (el) => el.tabIndex >= 0 && isElementVisible(el)
  );
};

const findContainingSearchDropdown = (el: HTMLElement | null): HTMLElement | null => {
  let current: HTMLElement | null = el;
  while (current && current !== document.body) {
    if (isSearchDropdownContainer(current)) {
      return current;
    }
    current = current.parentElement;
  }
  return null;
};

const isTextSearchInput = (el: HTMLElement | null): el is HTMLInputElement => {
  if (!(el instanceof HTMLInputElement)) return false;
  const type = (el.type || 'text').toLowerCase();
  return type === 'text' || type === 'search' || type === 'tel' || type === 'email' || type === 'url';
};

const findDropdownForInput = (input: HTMLInputElement): HTMLElement | null => {
  let container: HTMLElement | null = input.parentElement;
  for (let depth = 0; depth < 4 && container && container !== document.body; depth++) {
    const textInputsInContainer = Array.from(
      container.querySelectorAll<HTMLInputElement>('input')
    ).filter((inp) => isTextSearchInput(inp) && isElementVisible(inp));

    if (textInputsInContainer.length > 1) {
      break;
    }

    const candidates = Array.from(container.querySelectorAll<HTMLElement>('div')).filter(
      (div) => isSearchDropdownContainer(div) && getDropdownOptionItems(div).length > 0
    );

    if (candidates.length > 0) {
      return candidates[0];
    }

    container = container.parentElement;
  }
  return null;
};

const findPairedInputForDropdown = (dropdown: HTMLElement): HTMLInputElement | null => {
  let container: HTMLElement | null = dropdown.parentElement;
  for (let depth = 0; depth < 4 && container && container !== document.body; depth++) {
    const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input')).filter(
      (inp) => !dropdown.contains(inp) && isTextSearchInput(inp) && isElementVisible(inp)
    );
    if (inputs.length === 1) {
      return inputs[0];
    }
    if (inputs.length > 1) {
      break;
    }
    container = container.parentElement;
  }
  return null;
};

const focusOptionItem = (item: HTMLElement) => {
  item.focus();
  item.scrollIntoView({ block: 'nearest' });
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
      const active = document.activeElement as HTMLElement | null;

      // 1. ArrowUp / ArrowDown / Escape navigation for search result dropdowns
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Escape') {
        const activeDropdown = findContainingSearchDropdown(active);

        if (activeDropdown) {
          const items = getDropdownOptionItems(activeDropdown);
          if (items.length > 0) {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              const currentIdx = active ? items.indexOf(active) : -1;
              const nextIdx = currentIdx === -1 ? 0 : (currentIdx + 1) % items.length;
              focusOptionItem(items[nextIdx]);
              return;
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              const currentIdx = active ? items.indexOf(active) : -1;
              if (currentIdx === 0) {
                const pairedInput = findPairedInputForDropdown(activeDropdown);
                if (pairedInput) {
                  pairedInput.focus();
                  return;
                }
              }
              const prevIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
              focusOptionItem(items[prevIdx]);
              return;
            }
            if (e.key === 'Escape') {
              const pairedInput = findPairedInputForDropdown(activeDropdown);
              if (pairedInput) {
                e.preventDefault();
                pairedInput.focus();
                return;
              }
            }
          }
        } else if (isTextSearchInput(active) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          const dropdown = findDropdownForInput(active);
          if (dropdown) {
            const items = getDropdownOptionItems(dropdown);
            if (items.length > 0) {
              e.preventDefault();
              const target = e.key === 'ArrowDown' ? items[0] : items[items.length - 1];
              focusOptionItem(target);
              return;
            }
          }
        }
      }

      // 2. Keep Tab / Shift+Tab strictly inside the topmost open dialog
      if (e.key !== 'Tab') return;

      const topModal = getTopmostOpenModal();
      if (!topModal) return;

      const focusables = getFocusableElements(topModal);
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];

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
