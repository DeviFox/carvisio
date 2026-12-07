const CACHE_PREFIX = "carvisio-offline-";
const OFFLINE_PAGE = "/pwa/offline.html";
const PUSH_DEVICE_CACHE = "carvisio-push-device";
const PUSH_DEVICE_PATH = "/__carvisio/push-device/";
// The static export build fills this with its pages and checksums.
const PRECACHE = null;
const CACHE_NAME = CACHE_PREFIX + (PRECACHE?.version ?? "fallback");
const DOCUMENTS = new Set(PRECACHE?.documents);
const ENTRIES = PRECACHE?.entries ?? [[OFFLINE_PAGE, ""]];
const PRECACHED_PATHS = new Set(ENTRIES.map(([url]) => url));
const clientBuilds = new Map();

function requestReply(target, type) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, 2_000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(data ?? null);
    };
    try { target.postMessage({ type }, [channel.port2]); }
    catch {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(null);
    }
  });
}

async function readBuild(target, type) {
  const data = await requestReply(target, type);
  return typeof data?.version === "string" && /^[a-f0-9]{20}$/.test(data.version) ? data.version : null;
}

async function activateUpdate(event) {
  const reply = (value) => event.ports[0]?.postMessage(value);
  try {
    if (!PRECACHE?.version || event.data.version !== PRECACHE.version || !event.source?.id || !event.ports[0]) {
      reply({ status: "failed" });
      return;
    }
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (!windows.some((client) => client.id === event.source.id)) {
      reply({ status: "failed" });
      return;
    }
    const permissions = await Promise.all(windows.map((client) => requestReply(client, "CAN_ACTIVATE_UPDATE")));
    if (permissions.some((permission) => permission?.allowed !== true)) {
      const reason = permissions.some((permission) => permission?.allowed !== true && permission?.reason === "data")
        ? "data" : "other-tab";
      reply({ status: "blocked", reason });
      return;
    }
    reply({ status: "activating" });
    await self.skipWaiting();
  } catch {
    reply({ status: "failed" });
  }
}

async function clientBuild(client) {
  if (clientBuilds.has(client.id)) return clientBuilds.get(client.id);
  const version = await readBuild(client, "GET_CLIENT_BUILD");
  clientBuilds.set(client.id, version);
  return version;
}

async function cleanUnusedCaches() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const versions = await Promise.all(windows.map(clientBuild));
  // Older app versions cannot report their build. Keep their offline files
  // until those tabs have closed or loaded an app version that can reply.
  if (versions.includes(null)) return;
  const retained = new Set([CACHE_NAME, ...versions.map((version) => CACHE_PREFIX + version)]);
  const keys = await caches.keys();
  // An older worker can finish a request after its replacement activates.
  // Its cleanup must also retain the currently active worker's build.
  const activeVersion = self.registration.active && await readBuild(self.registration.active, "GET_BUILD");
  if (!activeVersion) return;
  retained.add(CACHE_PREFIX + activeVersion);
  if (self.registration.installing || self.registration.waiting) return;
  await Promise.all(keys
    .filter((key) => key.startsWith(CACHE_PREFIX) && !retained.has(key))
    .map((key) => caches.delete(key)));
  const liveIds = new Set(windows.map((client) => client.id));
  for (const id of clientBuilds.keys()) {
    if (!liveIds.has(id)) clientBuilds.delete(id);
  }
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "GET_BUILD") {
    event.ports[0]?.postMessage({ version: PRECACHE?.version, appVersion: PRECACHE?.appVersion, documents: PRECACHE?.documents ?? [] });
  } else if (event.data?.type === "ACTIVATE_UPDATE") {
    event.waitUntil(activateUpdate(event));
  } else if (event.data?.type === "CLIENT_READY") {
    event.waitUntil((async () => {
      const client = event.source?.id && await self.clients.get(event.source.id);
      if (!client) return;
      clientBuilds.delete(client.id);
      if (!await clientBuild(client)) return;
      await cleanUnusedCaches();
    })());
  }
});

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    let next = 0;
    let failed = false;
    async function download() {
      while (next < ENTRIES.length && !failed) {
        const [url, integrity] = ENTRIES[next++];
        const request = new Request(url, {
          cache: url.startsWith("/_next/static/") ? "default" : "reload",
          credentials: "omit",
          integrity,
        });
        try { await cache.addAll([request]); }
        catch (error) {
          failed = true;
          throw new Error(`Could not download an offline file: ${url}`, { cause: error });
        }
      }
    }
    // Keep requests within the hosting connection limits. The worker stays
    // installing until every file has passed its integrity check.
    await Promise.all(Array.from({ length: Math.min(4, ENTRIES.length) }, download));
    // Older pages cannot expose the update dialog. Bridge that first rollout
    // only when every open page lacks the new protocol. Existing pages keep
    // their data and choose when to reload; cooperative pages keep us waiting.
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (windows.length > 0) {
      const permissions = await Promise.all(windows.map((client) => requestReply(client, "CAN_ACTIVATE_UPDATE")));
      if (permissions.every((permission) => permission === null)) await self.skipWaiting();
    }
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    await cleanUnusedCaches();
  })());
});

function readCache(path, cacheName = CACHE_NAME) {
  return caches.match(path, { cacheName }).catch(() => undefined);
}

async function navigate(request, documentPath) {
  if (documentPath) {
    const cached = await readCache(documentPath);
    if (cached) return cached;
  }
  try {
    return await fetch(request);
  } catch {
    const url = new URL(request.url);
    const garagePath = url.pathname.startsWith("/en/") ? "/en/" : "/";
    if (await readCache(garagePath)) return Response.redirect(new URL(garagePath, url.origin));
    return (await readCache(OFFLINE_PAGE)) ?? Response.error();
  }
}

async function serveAsset(request, path, flight, clientId) {
  let cacheName = CACHE_NAME;
  if (flight && clientId) {
    const client = await self.clients.get(clientId);
    const version = client && await clientBuild(client);
    if (version) cacheName = CACHE_PREFIX + version;
  }
  let cached = await readCache(path, cacheName);
  // A tab with an open form can still load lazy chunks from its own build.
  if (!cached && path.startsWith("/_next/static/")) cached = await caches.match(path);
  if (!cached) return fetch(request);
  if (!flight) return cached;

  // Next can fall back to a full navigation when a tab and its service
  // worker have different builds. Keep the requested car ID in that URL.
  return new Response(cached.body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin || pathname === "/api" || pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    const canonical = pathname.endsWith("/") ? pathname : `${pathname}/`;
    event.respondWith(navigate(request, DOCUMENTS.has(canonical) ? canonical : null));
    return;
  }

  const flight = request.headers.get("RSC") === "1" && pathname.endsWith(".txt");
  const path = flight && !pathname.endsWith("/index.txt") ? pathname.replace(/\.txt$/, "/index.txt") : pathname;
  if (PRECACHED_PATHS.has(path) || path.startsWith("/_next/static/")) {
    event.respondWith(serveAsset(request, path, flight, event.clientId));
  }
});

async function activePushDevice(installationId) {
  if (typeof installationId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(installationId)) return false;
  const marker = await caches.match(PUSH_DEVICE_PATH + installationId, { cacheName: PUSH_DEVICE_CACHE });
  return marker ? await marker.text() === installationId : false;
}

function pushDestination(path) {
  if (typeof path !== "string") return null;
  try {
    const url = new URL(path, self.location.origin);
    return url.origin === self.location.origin && (url.pathname === "/" || url.pathname === "/car/") ? url : null;
  } catch { return null; }
}

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let payload;
    try { payload = event.data?.json(); } catch { return; }
    if (!payload || typeof payload.title !== "string" || typeof payload.body !== "string"
      || !await activePushDevice(payload.installationId)) return;
    const url = pushDestination(payload.url);
    if (!url) return;
    const tag = typeof payload.tag === "string" && payload.tag ? payload.tag : undefined;
    await self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/pwa/icon-512.png",
      tag,
      renotify: !!tag,
      data: { url: url.href, installationId: payload.installationId },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const data = event.notification.data;
    const url = pushDestination(data?.url);
    if (!url || !await activePushDevice(data?.installationId)) return;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => client.url === url.href);
    if (existing) await existing.focus();
    else await self.clients.openWindow(url.href);
  })());
});
