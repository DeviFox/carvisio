"use client";

import { RefObject, useEffect, useLayoutEffect, useRef } from "react";

// Form dialogs reshape as the owner answers: a record type adds or removes
// fields, a deadline mode swaps date for mileage, errors appear, sections
// unfold. Instead of snapping to its new size, the dialog's height eases to
// the new content and the fields that just appeared settle into place.
// Size changes no render caused (the keyboard, the viewport) are only measured.

const resize = { duration: 220, easing: "cubic-bezier(0.2, 0.9, 0.2, 1)" };
const fold = { duration: 180, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };
const reveal = { duration: 200, easing: "cubic-bezier(0.2, 0.9, 0.2, 1)", delay: 40, fill: "backwards" as const };
const inert = new Set(["OPTION", "OPTGROUP", "BR"]);

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function settle(element: Element) {
  if (inert.has(element.tagName) || !("animate" in element)) return;
  const frames = reducedMotion()
    ? { opacity: [0, 1] }
    : { opacity: [0, 1], transform: ["translateY(-4px)", "none"] };
  element.animate(frames, reveal);
}

type Motion = {
  dialog: HTMLElement;
  natural: number;
  running: Animation | null;
  seen: WeakSet<Element>;
  detach: () => void;
};

export function useFormMotion(dialogRef: RefObject<HTMLElement | null>, enabled = true) {
  const state = useRef<Motion | null>(null);
  const enabledRef = useRef(enabled);

  useLayoutEffect(() => {
    enabledRef.current = enabled;
    const dialog = dialogRef.current;
    const motion = state.current;
    if (motion && motion.dialog !== dialog) {
      motion.detach();
      state.current = null;
    }
    if (!dialog) return;
    if (!state.current) {
      state.current = attach(dialog, () => enabledRef.current);
      return;
    }
    const current = state.current;
    const from = current.running ? dialog.getBoundingClientRect().height : current.natural;
    revealNew(current, enabled);
    animateHeight(current, from, enabled);
  });

  useEffect(() => () => {
    state.current?.detach();
    state.current = null;
  }, []);
}

// Ease from the height on screen to the one the content now needs.
function animateHeight(motion: Motion, from: number, enabled: boolean, to?: number) {
  const { dialog } = motion;
  motion.running?.cancel();
  motion.running = null;
  const target = to ?? dialog.getBoundingClientRect().height;
  if (to === undefined) motion.natural = target;
  if (!enabled || reducedMotion() || Math.abs(target - from) < 2) return null;
  const overflow = dialog.style.overflowY;
  dialog.style.overflowY = "hidden";
  const animation = dialog.animate({ height: [`${from}px`, `${target}px`] }, to === undefined ? resize : fold);
  const done = () => {
    dialog.style.overflowY = overflow;
    if (motion.running === animation) motion.running = null;
  };
  animation.addEventListener("finish", done);
  animation.addEventListener("cancel", done);
  motion.running = animation;
  return animation;
}

// Elements mounted since the last commit; only the outermost of each new subtree moves.
function revealNew(motion: Motion, animate: boolean) {
  const added = new Set<Element>();
  for (const element of motion.dialog.querySelectorAll("*")) {
    if (!motion.seen.has(element)) added.add(element);
  }
  for (const element of added) {
    motion.seen.add(element);
    const parent = element.parentElement;
    if (animate && parent && !added.has(parent)) settle(element);
  }
}

function attach(dialog: HTMLElement, enabled: () => boolean): Motion {
  const motion: Motion = {
    dialog,
    natural: dialog.getBoundingClientRect().height,
    running: null,
    seen: new WeakSet(),
    detach: () => {},
  };
  revealNew(motion, false);

  // Keyboard and viewport changes: remember the size, never animate it.
  const observer = new ResizeObserver(() => {
    if (!motion.running) motion.natural = dialog.getBoundingClientRect().height;
  });
  observer.observe(dialog);

  // A native <details> snaps; take the toggle over so it unfolds and folds.
  function onClick(event: MouseEvent) {
    const summary = event.target instanceof Element ? event.target.closest("summary") : null;
    const details = summary?.parentElement;
    if (!summary || !(details instanceof HTMLDetailsElement) || !dialog.contains(details)) return;
    if (!enabled() || reducedMotion()) return;
    event.preventDefault();
    const from = dialog.getBoundingClientRect().height;
    if (!details.open) {
      details.open = true;
      for (const child of details.children) if (child !== summary) settle(child);
      animateHeight(motion, from, true);
      return;
    }
    // Folding: measure the closed size, shrink to it, then close for real.
    details.open = false;
    const to = dialog.getBoundingClientRect().height;
    details.open = true;
    const animation = animateHeight(motion, from, true, to);
    const close = () => {
      details.open = false;
      motion.natural = dialog.getBoundingClientRect().height;
    };
    if (animation) animation.addEventListener("finish", close);
    else close();
  }
  dialog.addEventListener("click", onClick);

  motion.detach = () => {
    observer.disconnect();
    dialog.removeEventListener("click", onClick);
    motion.running?.cancel();
  };
  return motion;
}
