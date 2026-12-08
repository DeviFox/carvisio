"use client";

import { KeyboardEvent, RefObject, useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { tr } from "./i18n";
import { confirmAction } from "./confirmation";
import { enterFormPage, enterSheet, exitFormPage, exitSheet, isBottomSheet, reducedMotion } from "./sheet-motion";

// Open modals, bottom to top. A dialog can open over the component sheet.
type Modal = { dialog: HTMLElement; dismiss: () => void };
const stack: Modal[] = [];
let inertBackground: HTMLElement[] = [];

// Nested modals share the page lock and the geometry of the visible screen.
let releasePage: (() => void) | undefined;
const editableField = "input, select, textarea, [contenteditable=true]";

let historyId = 0;
let historyEntry: { id: number; url: string; afterBack?: () => void } | undefined;
let stopWatchingBack: (() => void) | undefined;

function protectModalHistory() {
  if (historyEntry) return;
  const state = window.history.state;
  const previous = state?.carvisioModal as number | undefined;
  historyId = Math.max(historyId, previous ?? 0);
  historyEntry = { id: previous ?? ++historyId, url: window.location.href };
  if (previous === undefined) window.history.pushState({ ...state, carvisioModal: historyEntry.id }, "");
}

// Remove the temporary entry before a control closes the last modal or changes routes.
export function afterModalHistory(action: () => void) {
  const entry = historyEntry;
  if (!entry || window.location.href !== entry.url || window.history.state?.carvisioModal !== entry.id) {
    historyEntry = undefined;
    action();
  } else if (!entry.afterBack) {
    entry.afterBack = action;
    window.history.back();
  }
}

function watchModalBack() {
  const onPopState = (event: PopStateEvent) => {
    const entry = historyEntry;
    if (!entry || event.state?.carvisioModal === entry.id) return;
    historyEntry = undefined;
    // App Router and report navigation only need real screen changes.
    if (window.location.href === entry.url) event.stopImmediatePropagation();
    if (entry.afterBack) {
      entry.afterBack();
    } else if (window.location.href === entry.url && stack.length) {
      protectModalHistory();
      stack.at(-1)?.dismiss();
    }
  };
  window.addEventListener("popstate", onPopState, true);

  // Android can dispatch a platform close request before touching browser history.
  const CloseWatcher = (window as Window & { CloseWatcher?: new () => EventTarget & { destroy: () => void } }).CloseWatcher;
  let watcher: (EventTarget & { destroy: () => void }) | undefined;
  function watchPlatformClose() {
    if (!CloseWatcher || !stack.length) return;
    watcher = new CloseWatcher();
    watcher.addEventListener("close", () => {
      stack.at(-1)?.dismiss();
      watchPlatformClose();
    }, { once: true });
  }
  watchPlatformClose();
  return () => {
    window.removeEventListener("popstate", onPopState, true);
    watcher?.destroy();
  };
}

function isolateTopModal() {
  for (const element of inertBackground) element.removeAttribute("inert");
  inertBackground = [];
  for (let element = stack.at(-1)?.dialog; element && element !== document.body; element = element.parentElement ?? undefined) {
    for (const sibling of element.parentElement?.children ?? []) {
      if (sibling === element || !(sibling instanceof HTMLElement) || sibling.hasAttribute("inert")) continue;
      sibling.setAttribute("inert", "");
      inertBackground.push(sibling);
    }
  }
}

function blurActiveField(dialog: HTMLElement) {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !dialog.contains(field) || !field.matches(editableField)) return;
  if (!dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
  field.blur();
  dialog.focus({ preventScroll: true });
}

// An iOS form page first travels over the locked screen as a fixed sheet, then
// takes over the document (settleFormPage) and gives it back before leaving.
let formPageOwner: HTMLElement | undefined;

function settleFormPage(dialog: HTMLElement) {
  if (formPageOwner !== dialog) return;
  document.documentElement.setAttribute("data-modal-page", "");
  window.scrollTo({ left: 0, top: 0, behavior: "instant" });
}

function unsettleFormPage(dialog: HTMLElement, overlay: HTMLElement) {
  const root = document.documentElement;
  if (formPageOwner !== dialog || !root.hasAttribute("data-modal-page")) return;
  const top = window.scrollY;
  root.removeAttribute("data-modal-page");
  overlay.scrollTop = top;
}

function prepareModalPage(formPage: boolean) {
  const root = document.documentElement;
  const x = window.scrollX;
  const y = window.scrollY;
  root.style.setProperty("--modal-page-top", `${-y}px`);
  root.style.setProperty("--modal-page-left", `${-x}px`);
  root.setAttribute("data-modal-open", "");
  const stopTracking = formPage ? undefined : trackModalViewport();
  const stopTouchLock = formPage ? undefined : lockTouchScroll();
  return () => {
    stopTracking?.();
    stopTouchLock?.();
    root.removeAttribute("data-modal-open");
    root.removeAttribute("data-modal-page");
    root.style.removeProperty("--modal-page-top");
    root.style.removeProperty("--modal-page-left");
    window.scrollTo({ left: x, top: y, behavior: "instant" });
  };
}

function scrollContainers(target: Element | null, dialog: HTMLElement) {
  const containers: HTMLElement[] = [];
  for (let element = target; element && dialog.contains(element); element = element.parentElement) {
    if (element instanceof HTMLElement && element.scrollHeight > element.clientHeight + 1
      && /auto|scroll/.test(getComputedStyle(element).overflowY)) {
      containers.push(element);
    }
  }
  return containers;
}

function lockTouchScroll() {
  let start: { x: number; y: number; containers: HTMLElement[] } | undefined;
  const touchStart = (event: TouchEvent) => {
    const dialog = stack.at(-1)?.dialog;
    const [touch] = event.touches;
    const target = event.target instanceof Element ? event.target : null;
    start = dialog && event.touches.length === 1
      ? { x: touch.clientX, y: touch.clientY, containers: scrollContainers(target, dialog) }
      : undefined;
  };
  const touchMove = (event: TouchEvent) => {
    if (!start || event.touches.length !== 1 || !event.cancelable) return;
    const [touch] = event.touches;
    const dy = touch.clientY - start.y;
    const dx = touch.clientX - start.x;
    start.x = touch.clientX;
    start.y = touch.clientY;
    if (Math.abs(dx) > Math.abs(dy) || !dy) return;
    const canScroll = start.containers.some((el) => dy > 0
      ? el.scrollTop > 0
      : el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    if (!canScroll) event.preventDefault();
  };
  document.addEventListener("touchstart", touchStart, { capture: true, passive: true });
  document.addEventListener("touchmove", touchMove, { capture: true, passive: false });
  return () => {
    document.removeEventListener("touchstart", touchStart, true);
    document.removeEventListener("touchmove", touchMove, true);
  };
}

function revealFocusedField() {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !field.matches(editableField)) return;
  const dialog = field.closest<HTMLElement>('[role="dialog"][aria-modal="true"]');
  if (!dialog) return;
  const [scroller] = scrollContainers(field.parentElement, dialog);
  if (!scroller) return;

  const rect = scroller.getBoundingClientRect();
  const footer = dialog.querySelector("[data-modal-footer]");
  const top = rect.top + 8;
  const bottom = Math.min(rect.bottom, footer?.getBoundingClientRect().top ?? rect.bottom) - 8;
  if (bottom <= top) return;

  const { top: fieldTop, bottom: fieldBottom, height } = field.getBoundingClientRect();
  if (fieldTop < top || height > bottom - top) scroller.scrollTop += fieldTop - top;
  else if (fieldBottom > bottom) scroller.scrollTop += fieldBottom - bottom;
}

function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

// Keep text forms in the document scroller so iOS can reveal the active input
// as its keyboard animates, including in browsers embedded in a WKWebView.
const subscribeToPlatform = () => () => {};
export function useIOSFormPage() {
  return useSyncExternalStore(subscribeToPlatform, isIOS, () => false);
}

function keepFieldFocusInsideDialog(dialog: HTMLElement) {
  if (!isIOS()) return;

  const fields = "input:is(:not([type]), [type=text], [type=search], [type=number], [type=tel], [type=email], [type=url], [type=password]):not(:disabled, [readonly]), textarea:not(:disabled, [readonly])";
  let pressed: { field: HTMLElement; x: number; y: number; time: number } | undefined;
  let focusingFromTap = false;

  function rememberTap(event: TouchEvent) {
    const [point] = event.touches;
    const field = event.target;
    pressed = event.touches.length === 1 && field instanceof HTMLElement
      && field.matches(fields) && field !== document.activeElement
      ? { field, x: point.clientX, y: point.clientY, time: event.timeStamp }
      : undefined;
  }

  function forgetTap() { pressed = undefined; }

  function focusOnTap(event: TouchEvent) {
    const tap = pressed;
    const [point] = event.changedTouches;
    pressed = undefined;
    if (!tap || !point || !event.cancelable || event.timeStamp - tap.time >= 500
      || Math.hypot(point.clientX - tap.x, point.clientY - tap.y) > 8) return;
    // Let the browser open the keyboard from the tap, without its page-level
    // scroll-to-input. The viewport listener reveals it in the form scroller.
    event.preventDefault();
    focusingFromTap = true;
    tap.field.focus({ preventScroll: true });
    focusingFromTap = false;
  }

  function preventPageScrollOnFocusChange(event: FocusEvent) {
    if (focusingFromTap) return;
    const next = event.relatedTarget;
    if (next instanceof HTMLElement && dialog.contains(next) && next.matches(fields)) {
      next.focus({ preventScroll: true });
    } else if (!next && event.target instanceof HTMLElement && event.target.matches(fields)
      && stack.at(-1)?.dialog === dialog && dialog.isConnected) {
      dialog.focus({ preventScroll: true });
    }
  }

  dialog.addEventListener("touchstart", rememberTap, { passive: true });
  dialog.addEventListener("touchmove", forgetTap, { passive: true });
  dialog.addEventListener("touchcancel", forgetTap);
  dialog.addEventListener("touchend", focusOnTap, { passive: false });
  dialog.addEventListener("blur", preventPageScrollOnFocusChange, true);
  return () => {
    dialog.removeEventListener("touchstart", rememberTap);
    dialog.removeEventListener("touchmove", forgetTap);
    dialog.removeEventListener("touchcancel", forgetTap);
    dialog.removeEventListener("touchend", focusOnTap);
    dialog.removeEventListener("blur", preventPageScrollOnFocusChange, true);
  };
}

function trackModalViewport(): (() => void) | undefined {
  const viewport = window.visualViewport;
  if (!viewport) return;

  const root = document.documentElement;
  const style = root.style;
  const touch = window.matchMedia("(any-pointer: coarse)");
  const variables = ["--modal-viewport-top", "--modal-viewport-left", "--modal-viewport-width", "--modal-viewport-height"];
  let frame = 0;
  let reveal = false;
  let keyboard = false;

  const update = () => {
    frame = 0;
    const hiddenHeight = Math.max(0, window.innerHeight - viewport.height);
    const hiddenWidth = Math.max(0, window.innerWidth - viewport.width);
    const unzoomed = Math.abs(viewport.scale - 1) < 0.02;
    const focused = document.activeElement?.matches("input, textarea, [contenteditable=true]");
    keyboard = touch.matches && unzoomed && hiddenHeight > 100 && (keyboard || !!focused);
    root.toggleAttribute("data-modal-keyboard", keyboard);
    // WebKit can pan the visual viewport during text focus while offsetTop
    // still reports the old value. Resolve pageTop against the document scroll.
    const top = keyboard
      ? Math.max(0, viewport.pageTop - (document.scrollingElement?.scrollTop ?? window.scrollY))
      : Math.min(Math.max(0, viewport.offsetTop), hiddenHeight);
    const left = Math.min(Math.max(0, viewport.offsetLeft), hiddenWidth);
    const values = [top, left, viewport.width, viewport.height];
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
  viewport.addEventListener("scroll", scheduleWithFocus);
  window.addEventListener("resize", scheduleWithFocus);
  window.addEventListener("scroll", scheduleWithFocus, { passive: true });
  document.addEventListener("focusin", scheduleWithFocus);
  return () => {
    cancelAnimationFrame(frame);
    viewport.removeEventListener("resize", scheduleWithFocus);
    viewport.removeEventListener("scroll", scheduleWithFocus);
    window.removeEventListener("resize", scheduleWithFocus);
    window.removeEventListener("scroll", scheduleWithFocus);
    document.removeEventListener("focusin", scheduleWithFocus);
    variables.forEach((variable) => style.removeProperty(variable));
    root.removeAttribute("data-modal-keyboard");
  };
}

// Dismissing a form with edits asks first (DESIGN.md, Dialog → Dismiss).
export function useConfirmClose(values: unknown[], initialValues?: unknown[]): () => boolean | Promise<boolean> {
  const snapshot = JSON.stringify(values);
  const initial = useRef(snapshot);
  const baseline = initialValues ? JSON.stringify(initialValues) : initial.current;
  return useCallback(() => {
    if (snapshot === baseline) return true;
    const { discardConfirm, discardChanges } = tr().common;
    return confirmAction(discardConfirm, discardChanges);
  }, [snapshot, baseline]);
}

export function useModal(
  open: boolean,
  onClose: () => void,
  dialogRef: RefObject<HTMLElement | null>,
  { initialFocus = dialogRef, confirmDismiss, formPage = false }: {
    initialFocus?: RefObject<HTMLElement | null>;
    confirmDismiss?: () => boolean | Promise<boolean>;
    formPage?: boolean;
  } = {},
) {
  const closeRef = useRef(onClose);
  const confirmRef = useRef(confirmDismiss);
  const cancelExit = useRef<(() => void) | null>(null);
  const checking = useRef(false);
  const sheetEnter = useRef<Animation | null>(null);
  const formEnter = useRef<Animation | null>(null);
  // Opened over another modal: the page is already dimmed underneath.
  const [stacked] = useState(() => stack.length > 0);
  useLayoutEffect(() => {
    closeRef.current = onClose;
    confirmRef.current = confirmDismiss;
  });

  const animateClose = useCallback((finish: () => void) => {
    if (cancelExit.current) return;
    const dialog = dialogRef.current;
    function completeClose() {
      if (stack.length === 1 && stack[0].dialog === dialog) afterModalHistory(finish);
      else finish();
    }
    if (dialog) blurActiveField(dialog);
    const overlay = dialog?.parentElement;
    if (!overlay) {
      completeClose();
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
    let scrim: Animation | undefined;
    let animation: Animation | undefined;
    if (dialog && formPage) unsettleFormPage(dialog, overlay);
    if (formEnter.current) formEnter.current.onfinish = null;
    if (reducedMotion() || !overlay.animate) {
      formEnter.current?.cancel();
      animation = undefined;
    } else if (formPage) {
      [animation, scrim] = exitFormPage(overlay, formEnter.current);
      formEnter.current = null;
    } else if (dialog && isBottomSheet(dialog, overlay, true)) {
      [animation, scrim] = exitSheet(dialog, overlay, sheetEnter.current);
      sheetEnter.current = null;
    } else {
      animation = overlay.animate({ opacity: [1, 0] }, { duration: 120, easing: "ease-out", fill: "forwards" });
    }
    cancelExit.current = () => {
      controls.abort();
      scrim?.cancel();
      if (animation) {
        animation.onfinish = null;
        animation.cancel();
      }
    };
    if (animation) animation.onfinish = completeClose;
    else completeClose();
  }, [dialogRef, formPage]);

  const close = useCallback(() => animateClose(() => closeRef.current()), [animateClose]);
  const dismiss = useCallback(async () => {
    const dialog = dialogRef.current;
    if (!dialog || stack.at(-1)?.dialog !== dialog || cancelExit.current || checking.current) return;
    checking.current = true;
    try {
      if (formPage) blurActiveField(dialog);
      if ((await (confirmRef.current?.() ?? true)) && dialog.isConnected) close();
    } finally {
      checking.current = false;
    }
  }, [close, dialogRef, formPage]);

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const returnTo = document.activeElement as HTMLElement | null;
    const modal = { dialog, dismiss };
    stack.push(modal);
    protectModalHistory();
    stopWatchingBack ??= watchModalBack();
    if (!releasePage) {
      releasePage = prepareModalPage(formPage);
      if (formPage) formPageOwner = dialog;
    }
    isolateTopModal();
    const stopFieldFocus = formPage ? undefined : keepFieldFocusInsideDialog(dialog);
    const preferred = initialFocus.current;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const initial = (touch || formPage) && preferred?.matches(editableField) ? dialog : preferred ?? dialog;
    if (initial === dialog && !dialog.hasAttribute("tabindex")) dialog.tabIndex = -1;
    initial.focus({ preventScroll: true });
    const overlay = dialog.parentElement;
    const motion = overlay && !reducedMotion() && !!overlay.animate;
    if (overlay && formPage) {
      if (motion) {
        const entering = enterFormPage(overlay);
        entering.onfinish = () => settleFormPage(dialog);
        formEnter.current = entering;
      } else {
        settleFormPage(dialog);
      }
    } else if (overlay && motion && isBottomSheet(dialog, overlay)) {
      sheetEnter.current = enterSheet(dialog, overlay);
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && stack.at(-1) === modal) {
        e.preventDefault();
        dismiss();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      stopFieldFocus?.();
      sheetEnter.current?.cancel();
      sheetEnter.current = null;
      if (formEnter.current) formEnter.current.onfinish = null;
      formEnter.current?.cancel();
      formEnter.current = null;
      cancelExit.current?.();
      cancelExit.current = null;
      document.removeEventListener("keydown", onKey);
      const wasTop = stack.at(-1) === modal;
      stack.splice(stack.indexOf(modal), 1);
      isolateTopModal();
      if (!stack.length) {
        releasePage?.();
        releasePage = undefined;
        formPageOwner = undefined;
        // A replacement modal can mount in the same commit, including in Strict Mode.
        queueMicrotask(() => {
          if (stack.length) return;
          afterModalHistory(() => {
            if (stack.length) {
              protectModalHistory();
              return;
            }
            stopWatchingBack?.();
            stopWatchingBack = undefined;
          });
        });
      }
      // Back to whatever opened it, e.g. "Повторить замену" in the sheet.
      if (wasTop && returnTo?.isConnected && !returnTo.closest("[inert]")) returnTo.focus({ preventScroll: true });
    };
  }, [open, dialogRef, dismiss, initialFocus, formPage]);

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
