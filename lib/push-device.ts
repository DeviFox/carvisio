import { api, type PushDeviceInput } from "./api";

// Kept separate from the versioned offline cache. The worker checks this
// marker before displaying or opening a push on a shared browser profile.
const bindingCache = "carvisio-push-device";
const bindingPath = "/__carvisio/push-device/";
const bindingKey = "carvisio.push-device.v1";
const identityPrefix = "carvisio.push-installation.v1:";

type Binding = { userId: string; installationId: string };

export function pushBinding(): Binding | null {
  try {
    const binding = JSON.parse(localStorage.getItem(bindingKey) ?? "null") as Binding | null;
    return typeof binding?.userId === "string" && typeof binding.installationId === "string" ? binding : null;
  } catch { return null; }
}

export function pushSupport() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = matchMedia("(display-mode: standalone)").matches
    || ("standalone" in navigator && navigator.standalone === true);
  if (ios && !standalone) return "install";
  return isSecureContext && "serviceWorker" in navigator && "PushManager" in window
    && "Notification" in window && "caches" in window ? "supported" : "unsupported";
}

export async function pushRegistration(): Promise<ServiceWorkerRegistration> {
  if (!(await navigator.serviceWorker.getRegistration("/"))) {
    await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  }
  const ready = AbortSignal.timeout(8_000);
  return await new Promise((resolve, reject) => {
    ready.addEventListener("abort", () => reject(ready.reason), { once: true });
    void navigator.serviceWorker.ready.then(resolve, reject);
  });
}

export function vapidKey(encoded: string) {
  return Uint8Array.from(atob(encoded.replace(/-/g, "+").replace(/_/g, "/")), (byte) => byte.charCodeAt(0));
}

export async function savePushDevice(userId: string, subscription: PushSubscription, locale: PushDeviceInput["locale"], current: () => boolean) {
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh || !keys.auth || !current()) throw new Error("Push subscription changed");
  const previous = pushBinding();
  const identityKey = identityPrefix + userId;
  // Keep the delivery history when the owner turns push off and back on.
  const installationId = (previous?.userId === userId ? previous.installationId : localStorage.getItem(identityKey))
    ?? crypto.randomUUID();
  const cache = await caches.open(bindingCache);
  if (!current()) throw new Error("Push account changed");
  await api.savePushDevice({ userId, installationId, endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth },
    locale, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" });
  if (!current()) throw new Error("Push account changed");
  localStorage.setItem(identityKey, installationId);
  localStorage.setItem(bindingKey, JSON.stringify({ userId, installationId }));
  await cache.put(bindingPath + installationId, new Response(installationId));
  if (!current()) {
    await cache.delete(bindingPath + installationId);
    throw new Error("Push account changed");
  }
  if (previous && previous.installationId !== installationId) await cache.delete(bindingPath + previous.installationId);
  return installationId;
}

export async function clearPushDevice(userId: string) {
  const binding = pushBinding();
  if (binding?.userId !== userId) return;
  localStorage.removeItem(bindingKey);
  const cache = await caches.open(bindingCache);
  await cache.delete(bindingPath + binding.installationId);
  const registration = await navigator.serviceWorker.getRegistration("/");
  if (!registration) return;
  const notices = await registration.getNotifications().catch(() => []);
  for (const notice of notices) {
    if (notice.data?.installationId === binding.installationId) notice.close();
  }
  const subscription = await registration.pushManager.getSubscription();
  if (!pushBinding()) await subscription?.unsubscribe();
}
