const CACHE_PREFIX = "carvisio-offline-";
const OFFLINE_PAGE = "/pwa/offline.html";
// The static export build fills this with its pages and checksums.
const PRECACHE = null;
const CACHE_NAME = CACHE_PREFIX + (PRECACHE?.version ?? "fallback");
const DOCUMENTS = new Set(PRECACHE?.documents);
const ENTRIES = PRECACHE?.entries ?? [[OFFLINE_PAGE, ""]];
const PRECACHED_PATHS = new Set(ENTRIES.map(([url]) => url));

self.addEventListener("install", (event) => {
  const requests = ENTRIES.map(([url, integrity]) => new Request(url, {
    cache: url.startsWith("/_next/static/") ? "default" : "reload",
    credentials: "omit",
    integrity,
  }));
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(requests)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

function readCache(path) {
  return caches.match(path, { cacheName: CACHE_NAME }).catch(() => undefined);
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

async function serveAsset(request, path, flight) {
  const cached = await readCache(path);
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
  if (PRECACHED_PATHS.has(path)) event.respondWith(serveAsset(request, path, flight));
});
