import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

interface UseFocusTrapOptions {
  active: boolean;
  containerRef: RefObject<HTMLElement | null>;
  onEscape?: () => void;
  escapeEnabled?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  restoreFocusRef?: RefObject<boolean>;
}

function getVisibleFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
      return false;
    }
    if (el.getAttribute("aria-hidden") === "true") {
      return false;
    }
    return el.getClientRects().length > 0 || el === document.activeElement;
  });
}

/**
 * Traps keyboard focus within an active dialog/drawer, handles Escape,
 * and restores focus to the triggering element on close unless suppressed.
 */
export function useFocusTrap({
  active,
  containerRef,
  onEscape,
  escapeEnabled = true,
  initialFocusRef,
  restoreFocusRef,
}: UseFocusTrapOptions): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onEscapeRef = useRef(onEscape);
  const escapeEnabledRef = useRef(escapeEnabled);

  useEffect(() => {
    onEscapeRef.current = onEscape;
    escapeEnabledRef.current = escapeEnabled;
  }, [onEscape, escapeEnabled]);

  useEffect(() => {
    if (!active) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      const initial = initialFocusRef?.current;
      if (initial && !initial.hasAttribute("disabled") && initial.getClientRects().length > 0) {
        initial.focus();
        return;
      }
      const container = containerRef.current;
      if (!container) return;
      const focusable = getVisibleFocusableElements(container);
      if (focusable.length > 0) {
        focusable[0].focus();
      } else {
        container.focus();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (escapeEnabledRef.current && onEscapeRef.current) {
          event.preventDefault();
          onEscapeRef.current();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const container = containerRef.current;
      if (!container) return;

      const focusable = getVisibleFocusableElements(container);
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeEl = document.activeElement;

      if (event.shiftKey) {
        if (activeEl === first || !container.contains(activeEl)) {
          event.preventDefault();
          last.focus();
        }
      } else if (activeEl === last || !container.contains(activeEl)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      const shouldRestore = restoreFocusRef ? restoreFocusRef.current : true;
      const prev = previousFocusRef.current;
      if (shouldRestore && prev && prev.isConnected) {
        prev.focus();
      }
    };
  }, [active, containerRef, initialFocusRef, restoreFocusRef]);
}
