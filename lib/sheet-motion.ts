// Phone bottom sheets travel the whole way in from the bottom edge and back out,
// so opening and closing read as one physical sheet. Centred dialogs and the
// desktop side panel keep the short CSS fade from modal-viewport.module.css.

const sheetIn = { duration: 380, easing: "cubic-bezier(0.32, 0.72, 0, 1)" };
const sheetOut = { duration: 220, easing: "cubic-bezier(0.4, 0, 1, 1)" };

export function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// A sheet sits flush with the bottom of the visible area and spans its width.
// With the keyboard up the area is already moving, so the sheet does not rise.
// Leaving, it still goes down: the keyboard closes the same way, and a sheet
// grown to the full height while typing is still a sheet.
export function isBottomSheet(dialog: HTMLElement, overlay: HTMLElement, leaving = false) {
  if (!leaving && document.documentElement.hasAttribute("data-modal-keyboard")) return false;
  const box = dialog.getBoundingClientRect();
  const area = overlay.getBoundingClientRect();
  return Math.abs(area.bottom - box.bottom) < 2 && box.width >= area.width * 0.9
    && (leaving || box.top > area.top + 8);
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

// iOS form pages (useIOSFormPage) live in the document so iOS can scroll fields
// above the keyboard, which leaves nothing to animate. They travel as a fixed
// full-height sheet instead and become the page only once they have arrived.
function formScrim(overlay: HTMLElement, opacity: number[], timing: KeyframeAnimationOptions) {
  const scrim = document.createElement("div");
  scrim.setAttribute("aria-hidden", "true");
  scrim.setAttribute("data-modal-page-layer", "");
  scrim.style.cssText = "position:fixed;inset:0;background:var(--overlay);pointer-events:none;z-index:"
    + (getComputedStyle(overlay).zIndex || "50");
  overlay.before(scrim);
  const animation = scrim.animate({ opacity }, { ...timing, easing: "ease-out", fill: "forwards" });
  animation.onfinish = animation.oncancel = () => scrim.remove();
  return animation;
}

export function enterFormPage(overlay: HTMLElement) {
  const scrim = formScrim(overlay, [0, 1], sheetIn);
  const page = overlay.animate({ transform: ["translateY(100%)", "translateY(0)"] }, sheetIn);
  page.oncancel = () => scrim.cancel();
  return page;
}

export function exitFormPage(overlay: HTMLElement, entering: Animation | null) {
  const from = getComputedStyle(overlay).transform;
  entering?.cancel();
  const scrim = formScrim(overlay, [1, 0], sheetOut);
  const page = overlay.animate(
    { transform: [from === "none" ? "translateY(0)" : from, "translateY(100%)"] },
    { ...sheetOut, fill: "forwards" },
  );
  return [page, scrim] as const;
}
