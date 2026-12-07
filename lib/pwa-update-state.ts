export type PwaUpdateState =
  | { status: "idle" | "checking" }
  | { status: "ready" | "updating" | "updated"; appVersion: string }
  | { status: "deferred"; appVersion: string; reason: "form" | "data" | "other-tab" }
  | { status: "error"; appVersion?: string; reason: "offline" | "data" | "failed" };

export type UpdateReturn = {
  version: string;
  appVersion: string;
  url: string;
  left: number;
  top: number;
  startedAt: number;
  announce: boolean;
};

const returnKey = "carvisio.pwa-update.v1";

export function readUpdateReturn(): UpdateReturn | null {
  let saved: UpdateReturn | undefined;
  try { saved = JSON.parse(sessionStorage.getItem(returnKey) ?? "null"); } catch {}
  saved ??= window.history.state?.carvisioUpdate;
  if (!saved || !/^[a-f0-9]{20}$/.test(saved.version) || typeof saved.appVersion !== "string"
    || typeof saved.url !== "string" || !saved.url.startsWith("/") || saved.url.startsWith("//")
    || saved.url !== window.location.pathname + window.location.search + window.location.hash
    || !Number.isFinite(saved.left) || !Number.isFinite(saved.top)
    || !Number.isFinite(saved.startedAt) || Date.now() - saved.startedAt > 120_000
    || saved.startedAt > Date.now()) return null;
  return saved;
}

export function writeUpdateReturn(saved: UpdateReturn): boolean {
  let stored = false;
  try {
    sessionStorage.setItem(returnKey, JSON.stringify(saved));
    stored = true;
  } catch {}
  try {
    window.history.replaceState({ ...window.history.state, carvisioUpdate: saved }, "");
    stored = true;
  } catch {}
  return stored;
}

export function clearUpdateReturn() {
  try { sessionStorage.removeItem(returnKey); } catch {}
  if (window.history.state?.carvisioUpdate) {
    const state = { ...window.history.state };
    delete state.carvisioUpdate;
    try { window.history.replaceState(state, ""); } catch {}
  }
}

// Render the same transition before hydration when the update reload returns.
export const PWA_UPDATE_BOOT_SCRIPT = `(()=>{let s;try{s=JSON.parse(sessionStorage.getItem("${returnKey}")||"null")}catch{}s??=history.state?.carvisioUpdate;if(s&&s.url===location.pathname+location.search+location.hash&&/^[a-f0-9]{20}$/.test(s.version)&&Number.isFinite(s.startedAt)&&Date.now()-s.startedAt>=0&&Date.now()-s.startedAt<120000)document.documentElement.setAttribute("data-pwa-updating","")})();`;
