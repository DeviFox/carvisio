"use client";

import { KeyboardEvent, RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";
import { tr } from "./i18n";

// Open modals, bottom to top. A dialog can open over the component sheet, so
// Esc and scroll locking belong to the topmost one only.
const stack: symbol[] = [];

// Nested modals share the page lock and the geometry of the visible screen.
let locks = 0;
let stopTrackingViewport: (() => void) | undefined;

function lockPageScroll(): () => void {
  if (locks++ === 0) {
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    stopTrackingViewport = trackModalViewport();
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--locks === 0) {
      stopTrackingViewport?.();
      stopTrackingViewport = undefined;
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
    }
  };
}

function revealFocusedField() {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !field.matches("input, select, textarea, [contenteditable=true]")) return;
  const dialog = field.closest<HTMLElement>('[role="dialog"][aria-modal="true"]');
  if (!dialog || dialog.scrollHeight <= dialog.clientHeight) return;

  const rect = dialog.getBoundingClientRect();
  const footer = dialog.querySelector("[data-modal-footer]");
  const top = rect.top + 8;
  const bottom = Math.min(rect.bottom, footer?.getBoundingClientRect().top ?? rect.bottom) - 8;
  if (bottom <= top) return;

  const { top: fieldTop, bottom: fieldBottom, height } = field.getBoundingClientRect();
  // Scroll the dialog itself so focusing a field can't pan the page beneath it.
  if (fieldTop < top || height > bottom - top) dialog.scrollTop += fieldTop - top;
  else if (fieldBottom > bottom) dialog.scrollTop += fieldBottom - bottom;
}

function trackModalViewport(): (() => void) | undefined {
  const viewport = window.visualViewport;
  if (!viewport) return;

  const style = document.documentElement.style;
  const variables = ["--modal-viewport-top", "--modal-viewport-left", "--modal-viewport-width", "--modal-viewport-height"];
  let frame = 0;
  let reveal = false;

  const update = () => {
    frame = 0;
    const values = [viewport.offsetTop, viewport.offsetLeft, viewport.width, viewport.height];
    values.forEach((value, i) => style.setProperty(variables[i], `${value}px`));
    if (reveal) {
      reveal = false;
      revealFocusedField();
    }
  };

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function scheduleWithFocus() {
    reveal = true;
    schedule();
  }

  update();
  viewport.addEventListener("resize", scheduleWithFocus);
  viewport.addEventListener("scroll", schedule);
  window.addEventListener("resize", scheduleWithFocus);
  document.addEventListener("focusin", scheduleWithFocus);
  return () => {
    cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", scheduleWithFocus);
    viewport.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", scheduleWithFocus);
    document.removeEventListener("focusin", scheduleWithFocus);
    variables.forEach((variable) => style.removeProperty(variable));
  };
}

// Dismissing a form with edits asks first (DESIGN.md, Dialog → Dismiss).
export function useConfirmClose(values: unknown[]): () => boolean {
  const snapshot = JSON.stringify(values);
  const initial = useRef(snapshot);
  return useCallback(() => snapshot === initial.current || window.confirm(tr().common.discardConfirm), [snapshot]);
}

export function useModal(
  open: boolean,
  onClose: () => void,
  dialogRef: RefObject<HTMLElement | null>,
  { initialFocus = dialogRef, confirmDismiss }: {
    initialFocus?: RefObject<HTMLElement | null>;
    confirmDismiss?: () => boolean;
  } = {},
) {
  const closeRef = useRef(onClose);
  const confirmRef = useRef(confirmDismiss);
  const cancelExit = useRef<(() => void) | null>(null);
  // Opened over another modal: the page is already dimmed underneath.
  const [stacked] = useState(() => stack.length > 0);
  useLayoutEffect(() => {
    closeRef.current = onClose;
    confirmRef.current = confirmDismiss;
  });

  const animateClose = useCallback((finish: () => void) => {
    if (cancelExit.current) return;
    const overlay = dialogRef.current?.parentElement;
    if (!overlay?.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }

    // Keep focus and the scroll lock through the fade, and block another submit.
    const controls = new AbortController();
    const block = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    for (const type of ["click", "keydown", "submit"]) {
      overlay.addEventListener(type, block, { capture: true, signal: controls.signal });
    }
    const animation = overlay.animate({ opacity: [1, 0] }, { duration: 120, easing: "ease-out", fill: "forwards" });
    animation.onfinish = finish;
    cancelExit.current = () => {
      controls.abort();
      animation.onfinish = null;
      animation.cancel();
    };
  }, [dialogRef]);

  const close = useCallback(() => animateClose(() => closeRef.current()), [animateClose]);
  const dismiss = useCallback(() => {
    if (!cancelExit.current && (confirmRef.current?.() ?? true)) close();
  }, [close]);

  useLayoutEffect(() => {
    if (!open) return;
    const id = Symbol();
    stack.push(id);
    const returnTo = document.activeElement as HTMLElement | null;
    const unlock = lockPageScroll();
    initialFocus.current?.focus({ preventScroll: true });
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && stack[stack.length - 1] === id) {
        e.preventDefault();
        dismiss();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelExit.current?.();
      cancelExit.current = null;
      document.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(id), 1);
      unlock();
      // Back to whatever opened it, e.g. "Повторить замену" in the sheet.
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, [open, dismiss, initialFocus]);

  const overlayClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) dismiss();
    },
    [dismiss],
  );

  const trapTab = useCallback(
    (e: KeyboardEvent, dialogEl: HTMLElement | null) => {
      if (e.key !== "Tab" || !dialogEl) return;
      const candidates = dialogEl.querySelectorAll<HTMLElement>(
        "button, summary, [href], input, select, textarea, [tabindex]",
      );
      const focusables = Array.from(candidates).filter((element) =>
        element.tabIndex >= 0 && !element.matches(":disabled") && element.getClientRects().length > 0,
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogEl)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [],
  );

  return { overlayClick, trapTab, stacked, dismiss, close, animateClose };
}
