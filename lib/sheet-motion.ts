// Phone bottom sheets travel the whole way in from the bottom edge and back out,
// so opening and closing read as one physical sheet. Centred dialogs and the
// desktop side panel keep the short CSS fade from modal-viewport.module.css.

const sheetIn = { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
const sheetOut = { duration: 220, easing: "cubic-bezier(0.4, 0, 1, 1)" };

export function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// A sheet sits flush with the bottom of the visible area and spans its width.
// With the keyboard up the area is already moving, so the sheet stays put.
export function isBottomSheet(dialog: HTMLElement, overlay: HTMLElement) {
  if (document.documentElement.hasAttribute("data-modal-keyboard")) return false;
  const box = dialog.getBoundingClientRect();
  const area = overlay.getBoundingClientRect();
  return Math.abs(area.bottom - box.bottom) < 2 && box.width >= area.width * 0.9 && box.top > area.top + 8;
}

export function enterSheet(dialog: HTMLElement, overlay: HTMLElement) {
  dialog.style.animation = "none";
  overlay.style.animationDuration = "300ms";
  return dialog.animate({ transform: ["translateY(100%)", "translateY(0)"] }, sheetIn);
}

// Leaves from wherever the sheet is, even mid-entrance; the scrim clears with it.
export function exitSheet(dialog: HTMLElement, overlay: HTMLElement, entering: Animation | null) {
  const from = getComputedStyle(dialog).transform;
  entering?.cancel();
  const sheet = dialog.animate(
    { transform: [from === "none" ? "translateY(0)" : from, "translateY(100%)"] },
    { ...sheetOut, fill: "forwards" },
  );
  const scrim = overlay.animate(
    { backgroundColor: [getComputedStyle(overlay).backgroundColor, "transparent"] },
    { ...sheetOut, easing: "ease-out", fill: "forwards" },
  );
  return [sheet, scrim] as const;
}
