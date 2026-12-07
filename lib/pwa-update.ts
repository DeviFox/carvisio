import { APP_VERSION } from "./feedback";
import { canReloadGarageForUpdate } from "./sync";
import { useGarage } from "./store";
import { clearUpdateReturn, readUpdateReturn, writeUpdateReturn, type PwaUpdateState } from "./pwa-update-state";

export type { PwaUpdateState } from "./pwa-update-state";

type Build = { version: string; appVersion: string; documents: string[] };
type Candidate = Build & { worker: ServiceWorker; active: boolean };
type Intent = "automatic" | "user" | "pull";
type CheckReason = "startup" | "background" | "pull";

function workerReply(worker: ServiceWorker, message: object): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => { channel.port1.close(); resolve(null); }, 6_000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(data && typeof data === "object" ? data : null);
    };
    try { worker.postMessage(message, [channel.port2]); }
    catch { clearTimeout(timeout); channel.port1.close(); resolve(null); }
  });
}

async function workerBuild(worker: ServiceWorker): Promise<Build | null> {
  const data = await workerReply(worker, { type: "GET_BUILD" });
  if (typeof data?.version !== "string" || !/^[a-f0-9]{20}$/.test(data.version)
    || !Array.isArray(data.documents) || !data.documents.every((path) => typeof path === "string")) return null;
  return {
    version: data.version,
    appVersion: typeof data.appVersion === "string" ? data.appVersion : APP_VERSION,
    documents: data.documents,
  };
}

export function startPwaUpdates(onState: (state: PwaUpdateState) => void, onPull: (distance: number) => void = () => {}) {
  const version = document.querySelector<HTMLMetaElement>('meta[name="carvisio-build"]')?.content;
  const appVersion = document.querySelector<HTMLMetaElement>('meta[name="carvisio-app-version"]')?.content ?? APP_VERSION;
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const networkNavigation = navigation?.workerStart === 0;
  let initialController = navigator.serviceWorker.controller;
  const returned = readUpdateReturn();
  let restoring = returned?.version === version;
  let registration: ServiceWorkerRegistration | undefined;
  let candidate: Candidate | null = null;
  let alignmentTarget: Candidate | null = null;
  let aligning = false;
  let intent: Intent | null = null;
  let state: PwaUpdateState = { status: "idle" };
  let disposed = false;
  let interacted = false;
  let startupEligible = !returned && navigation?.type !== "back_forward";
  let busy = false;
  let reloading = false;
  let checking = false;
  let lastCheck = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let alignmentRetry: ReturnType<typeof setTimeout> | undefined;
  let activationTimeout: ReturnType<typeof setTimeout> | undefined;
  let toastTimeout: ReturnType<typeof setTimeout> | undefined;
  const workerListeners = new Map<ServiceWorker, () => void>();
  const dismissedKey = "carvisio.pwa-update-dismissed.v1";
  let dismissed: string | null = null;
  try { dismissed = sessionStorage.getItem(dismissedKey); } catch {}

  function publish(next: PwaUpdateState) {
    if (disposed || JSON.stringify(state) === JSON.stringify(next)) return;
    state = next;
    onState(next);
  }

  function reloadBlock(): "form" | "data" | null {
    if (document.documentElement.hasAttribute("data-modal-open")
      || document.querySelector("form, [contenteditable=true]")) return "form";
    if (!canReloadGarageForUpdate()
      || !window.dispatchEvent(new Event("carvisio:before-app-update", { cancelable: true }))) return "data";
    return null;
  }

  function sameScreenAvailable(build: Build) {
    const path = window.location.pathname.endsWith("/") ? window.location.pathname : `${window.location.pathname}/`;
    return build.documents.includes(path);
  }

  function presentCandidate() {
    if (disposed || busy || restoring || state.status === "updated") return;
    if (candidate && sameScreenAvailable(candidate) && candidate.appVersion !== appVersion
      && dismissed !== candidate.appVersion && !reloadBlock()) {
      publish({ status: "ready", appVersion: candidate.appVersion });
    } else publish({ status: "idle" });
  }

  function stopProgress() {
    document.documentElement.removeAttribute("data-pwa-updating");
    clearUpdateReturn();
    clearTimeout(activationTimeout);
    busy = false;
    reloading = false;
  }

  function fail(reason: "failed" | "data") {
    stopProgress();
    intent = null;
    startupEligible = false;
    publish({ status: "error", reason, appVersion: candidate?.appVersion });
  }

  function retryApply() {
    clearTimeout(retry);
    retry = setTimeout(() => { void applyWhenSafe(); }, 3_000);
  }

  async function alignWorker() {
    if (disposed || !alignmentTarget || aligning || busy || !navigator.onLine
      || document.visibilityState !== "visible") return;
    if (reloadBlock()) {
      if (state.status === "checking") publish({ status: "idle" });
      return;
    }
    const target = alignmentTarget;
    if (target.worker.state === "redundant") { alignmentTarget = null; return; }
    aligning = true;
    try {
      const result = await workerReply(target.worker, { type: "ACTIVATE_UPDATE", version: target.version });
      if (disposed || alignmentTarget?.worker !== target.worker) return;
      if (result?.status === "blocked") {
        clearTimeout(alignmentRetry);
        alignmentRetry = setTimeout(() => { void alignWorker(); }, 3_000);
      } else if (result?.status !== "activating") {
        console.warn("Could not align the Carvisio worker with the loaded page");
        if (state.status === "checking") { intent = null; publish({ status: "idle" }); }
      }
    } finally { aligning = false; }
  }

  function reloadCandidate(build: Candidate) {
    if (disposed || reloading) return;
    const blocked = reloadBlock();
    if (blocked) {
      stopProgress();
      publish({ status: "deferred", appVersion: build.appVersion, reason: blocked });
      retryApply();
      return;
    }
    reloading = true;
    window.location.reload();
  }

  async function applyWhenSafe() {
    if (disposed || !intent || !candidate || busy || restoring || document.visibilityState !== "visible") return;
    if (!navigator.onLine) {
      if (intent !== "automatic") publish({ status: "error", reason: "offline" });
      return;
    }
    if (!sameScreenAvailable(candidate)) { intent = null; presentCandidate(); return; }
    const blocked = reloadBlock();
    if (blocked) {
      publish({ status: "deferred", appVersion: candidate.appVersion, reason: blocked });
      retryApply();
      return;
    }
    const target = candidate;
    if (!writeUpdateReturn({
      version: target.version, appVersion: target.appVersion,
      url: window.location.pathname + window.location.search + window.location.hash,
      left: window.scrollX, top: window.scrollY, startedAt: Date.now(),
      announce: intent !== "automatic" || target.appVersion !== appVersion,
    })) { fail("data"); return; }
    busy = true;
    clearTimeout(retry);
    publish({ status: "updating", appVersion: target.appVersion });
    document.documentElement.setAttribute("data-pwa-updating", "");
    document.querySelector<HTMLElement>("[data-pwa-update-screen]")?.focus({ preventScroll: true });
    // Let the actual transition screen paint before activating or navigating.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (disposed) return;
    activationTimeout = setTimeout(() => fail("failed"), 15_000);
    if (target.active || navigator.serviceWorker.controller === target.worker) { reloadCandidate(target); return; }
    const result = await workerReply(target.worker, { type: "ACTIVATE_UPDATE", version: target.version });
    if (disposed || reloading) return;
    if (result?.status === "blocked") {
      stopProgress();
      publish({ status: "deferred", appVersion: target.appVersion, reason: result.reason === "data" ? "data" : "other-tab" });
      retryApply();
    } else if (result?.status !== "activating") fail("failed");
  }

  async function inspectWorker(worker: ServiceWorker, reason: CheckReason, active: boolean) {
    const build = await workerBuild(worker);
    if (disposed || !build) return;
    if (build.version === version) {
      // A hard reload can already contain the new app while its matching
      // worker is still waiting. Activate it without reloading that page.
      if (!active && worker.state === "installed") {
        alignmentTarget = { ...build, worker, active: false };
        void alignWorker();
        return;
      }
      if (active && alignmentTarget?.version === build.version) {
        alignmentTarget = null;
        clearTimeout(alignmentRetry);
        const announce = intent === "pull" || intent === "user";
        intent = null;
        candidate = null;
        if (announce) {
          publish({ status: "updated", appVersion });
          toastTimeout = setTimeout(() => { publish({ status: "idle" }); presentCandidate(); }, 3_000);
        } else if (state.status === "checking" || state.status === "error") publish({ status: "idle" });
        return;
      }
      if (state.status === "checking" && !registration?.installing && !registration?.waiting) {
        intent = null;
        publish({ status: "idle" });
      }
      return;
    }
    if (active && navigator.serviceWorker.controller !== worker) return;
    // Forced reloads bypass the worker. Their network HTML can be newer
    // than the initial controller, which must not be offered as an update.
    if (active && networkNavigation && worker === initialController && candidate?.version !== build.version) return;
    if (!active && worker.state !== "installed" && worker.state !== "activating" && worker.state !== "activated") return;
    if (busy) {
      if (active && candidate?.version === build.version) {
        candidate = { ...build, worker, active: true };
        reloadCandidate(candidate);
      }
      return;
    }
    if (active && candidate && !candidate.active && candidate.version !== build.version) return;
    candidate = { ...build, worker, active };
    if (reason === "startup" && navigation?.type !== "back_forward" && !returned && !interacted && navigator.onLine) {
      intent ??= "automatic";
    }
    startupEligible = false;
    if (intent) void applyWhenSafe();
    else presentCandidate();
  }

  function watchInstalling(worker: ServiceWorker, reason: CheckReason) {
    if (workerListeners.has(worker)) return;
    const changed = () => {
      if (worker.state === "installed") void inspectWorker(registration?.waiting ?? worker, reason, false);
      if (worker.state === "redundant" && state.status === "checking") {
        intent = null;
        publish({ status: "error", reason: "failed" });
      }
      if (worker.state === "activated") controllerChanged();
    };
    workerListeners.set(worker, changed);
    worker.addEventListener("statechange", changed);
    changed();
  }

  function controllerChanged() {
    const controller = navigator.serviceWorker.controller;
    if (!controller) return;
    initialController ??= controller;
    controller.postMessage({ type: "CLIENT_READY" });
    void inspectWorker(controller, startupEligible ? "startup" : "background", true);
  }

  async function check(reason: CheckReason = "background") {
    if (disposed) return;
    if (reason === "pull") {
      startupEligible = false;
      window.dispatchEvent(new Event("carvisio:refresh-data"));
      if (!navigator.onLine) { publish({ status: "error", reason: "offline" }); return; }
      intent = "pull";
      if (candidate?.worker.state === "redundant") candidate = null;
      if (candidate) { void applyWhenSafe(); return; }
      publish({ status: "checking" });
    }
    if (reason === "background") startupEligible = false;
    if (!registration || checking || !navigator.onLine || document.visibilityState !== "visible") return;
    if (reason === "background" && Date.now() - lastCheck < 30_000) return;
    checking = true;
    lastCheck = Date.now();
    try {
      await registration.update();
      if (disposed) return;
      if (registration.waiting) await inspectWorker(registration.waiting, reason, false);
      else if (registration.installing) watchInstalling(registration.installing, reason);
      else {
        startupEligible = false;
        if (state.status === "checking") { intent = null; presentCandidate(); }
      }
      controllerChanged();
    } catch (error) {
      console.warn("Could not check for a Carvisio update", error);
      if (state.status === "checking") { intent = null; publish({ status: "error", reason: "failed" }); }
    } finally { checking = false; }
  }

  function onMessage(event: MessageEvent) {
    if (event.data?.type === "GET_CLIENT_BUILD") event.ports[0]?.postMessage({ version });
    if (event.data?.type === "CAN_ACTIVATE_UPDATE") {
      const blocked = reloadBlock();
      event.ports[0]?.postMessage({ allowed: !blocked, reason: blocked });
    }
  }

  function finishReturn() {
    if (!restoring || !returned || document.visibilityState !== "visible"
      || !useGarage.persist?.hasHydrated() || !document.querySelector("main")) return;
    restoring = false;
    requestAnimationFrame(() => {
      if (disposed) return;
      window.scrollTo({ left: returned.left, top: returned.top, behavior: "instant" });
      clearUpdateReturn();
      document.documentElement.removeAttribute("data-pwa-updating");
      if (returned.announce) {
        publish({ status: "updated", appVersion });
        toastTimeout = setTimeout(() => { publish({ status: "idle" }); presentCandidate(); }, 3_000);
      } else presentCandidate();
    });
  }

  function safetyChanged() {
    finishReturn();
    void alignWorker();
    if (intent) void applyWhenSafe();
    else if (state.status === "ready" || state.status === "idle") presentCandidate();
  }

  function onInteraction() {
    interacted = true;
    startupEligible = false;
    if (intent === "automatic" && !busy) { intent = null; clearTimeout(retry); presentCandidate(); }
  }

  function onVisible() {
    if (document.visibilityState !== "visible") return;
    finishReturn();
    void alignWorker();
    if (intent) void applyWhenSafe();
    void check();
  }
  const onOnline = () => {
    lastCheck = 0;
    if (state.status === "error" && state.reason === "offline") publish({ status: "idle" });
    void check();
  };
  const onRefresh = () => { void check("pull"); };
  const onFound = () => {
    if (registration?.installing) watchInstalling(registration.installing, startupEligible ? "startup" : "background");
  };

  // Browsers handle their own pull gesture. Installed PWAs use this gesture
  // to refresh the app version and existing garage sync together.
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || ("standalone" in navigator && navigator.standalone === true);
  let pullStart: { x: number; y: number } | null = null;
  let pullDistance = 0;
  function onTouchStart(event: TouchEvent) {
    onTouchCancel();
    if (event.touches.length !== 1 || window.scrollY > 0 || busy || state.status === "checking"
      || document.documentElement.hasAttribute("data-modal-open") || document.querySelector("form")) return;
    let node = event.target instanceof Element ? event.target : null;
    while (node && node !== document.body) {
      if (node instanceof HTMLElement && node.scrollHeight > node.clientHeight
        && /auto|scroll/.test(getComputedStyle(node).overflowY)) return;
      node = node.parentElement;
    }
    pullStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }
  function onTouchMove(event: TouchEvent) {
    if (!pullStart) return;
    if (event.touches.length !== 1) { onTouchCancel(); return; }
    const x = event.touches[0].clientX - pullStart.x;
    const y = event.touches[0].clientY - pullStart.y;
    // A tap naturally drifts a few pixels. Cancelling even its first tiny
    // touchmove suppresses the click on iOS, leaving a focused control.
    if (Math.hypot(x, y) < 12 && !pullDistance) return;
    if (y <= 0 || Math.abs(x) > y) { onTouchCancel(); return; }
    pullDistance = y;
    onPull(Math.min(y, 180));
    if (event.cancelable) event.preventDefault();
  }
  function onTouchEnd() {
    if (pullStart && pullDistance >= 72) void check("pull");
    onTouchCancel();
  }
  function onTouchCancel() {
    pullStart = null;
    pullDistance = 0;
    onPull(0);
  }

  const observer = new MutationObserver(safetyChanged);
  observer.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true, attributeFilter: ["data-modal-open"],
  });
  navigator.serviceWorker.addEventListener("message", onMessage);
  navigator.serviceWorker.addEventListener("controllerchange", controllerChanged);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  window.addEventListener("pageshow", onVisible);
  window.addEventListener("online", onOnline);
  window.addEventListener("carvisio:refresh-app", onRefresh);
  window.addEventListener("carvisio:update-safety-changed", safetyChanged);
  const interactions = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  for (const event of interactions) window.addEventListener(event, onInteraction, { capture: true, passive: true });
  if (standalone) {
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", onTouchCancel, { passive: true });
  }
  const interval = setInterval(() => { void check(); }, 60_000);
  if (!returned) {
    clearUpdateReturn();
    document.documentElement.removeAttribute("data-pwa-updating");
  } else if (!restoring) {
    clearUpdateReturn();
    document.documentElement.removeAttribute("data-pwa-updating");
    publish({ status: "error", reason: "failed" });
  }
  finishReturn();
  controllerChanged();
  void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then((value) => {
    if (disposed) return;
    registration = value;
    value.addEventListener("updatefound", onFound);
    if (value.installing) onFound();
    // Loading a page is a silent startup check. Only an explicit refresh
    // should display the checking notice and request a garage refresh.
    void check("startup");
  }).catch((error) => {
    console.warn("Could not register the Carvisio service worker", error);
    if (state.status === "checking") publish({ status: "error", reason: "failed" });
  });

  return {
    check: () => check("pull"),
    apply: () => {
      if (disposed || busy) return;
      interacted = true;
      startupEligible = false;
      intent = "user";
      if (candidate?.worker.state === "redundant") candidate = null;
      if (candidate) void applyWhenSafe();
      else void check("pull");
    },
    dismiss: () => {
      intent = null;
      clearTimeout(retry);
      clearTimeout(alignmentRetry);
      if (candidate) {
        dismissed = candidate.appVersion;
        try { sessionStorage.setItem(dismissedKey, dismissed); } catch {}
      }
      publish({ status: "idle" });
    },
    dispose: () => {
      disposed = true;
      clearInterval(interval);
      clearTimeout(retry);
      clearTimeout(alignmentRetry);
      clearTimeout(activationTimeout);
      clearTimeout(toastTimeout);
      observer.disconnect();
      registration?.removeEventListener("updatefound", onFound);
      for (const [worker, listener] of workerListeners) worker.removeEventListener("statechange", listener);
      navigator.serviceWorker.removeEventListener("message", onMessage);
      navigator.serviceWorker.removeEventListener("controllerchange", controllerChanged);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("pageshow", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("carvisio:refresh-app", onRefresh);
      window.removeEventListener("carvisio:update-safety-changed", safetyChanged);
      for (const event of interactions) window.removeEventListener(event, onInteraction, true);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchCancel);
    },
  };
}
