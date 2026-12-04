"use client";

import { useEffect } from "react";

const controls = 'button, a[href], summary, [role="button"], [data-touch-control]';
const selectable = "input, textarea, select, [contenteditable], [data-selectable]";

export default function TouchInteractions() {
  useEffect(() => {
    function onContextMenu(event: MouseEvent) {
      if (!("pointerType" in event) || event.pointerType !== "touch") return;
      const { target } = event;
      if (target instanceof Element && target.closest(controls) && !target.closest(selectable)) {
        event.preventDefault();
      }
    }

    function onClick(event: MouseEvent) {
      if (!event.isTrusted || !("pointerType" in event) || event.pointerType !== "touch" || !(event.target instanceof Element)) return;
      const control = event.target.closest("[data-press-feedback]");
      if (control && !control.matches(':disabled, [aria-disabled="true"], [aria-busy="true"]')) {
        navigator.vibrate?.(8);
      }
    }

    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("click", onClick);
    };
  }, []);

  return null;
}
