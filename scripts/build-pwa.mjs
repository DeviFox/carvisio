import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

const out = new URL("../out/", import.meta.url);
const staticFiles = await readdir(new URL("_next/static/", out), { recursive: true });
const images = await readdir(new URL("images/", out));
const exportedFiles = await readdir(out, { recursive: true });
const exportedPaths = new Set(exportedFiles);
const htmlFiles = exportedFiles.filter((file) => file.endsWith(".html")).sort();
// Public React routes have an HTML document and its RSC payload. Protected
// admin routes can return hosting challenges and are loaded normally online.
const documents = htmlFiles
  .filter((file) => (file === "index.html" || file.endsWith("/index.html"))
    && exportedPaths.has(file.replace(/\.html$/, ".txt"))
    && !file.startsWith("pwa/")
    && !file.split("/").some((part) => part === "admin" || part === "404" || part.startsWith("_")))
  .map((file) => `/${file.slice(0, -"index.html".length)}`);
const buildMeta = /<meta\b(?=[^>]*\bname\s*=\s*(?:"carvisio-(?:build|app-version)"|'carvisio-(?:build|app-version)'|carvisio-(?:build|app-version)(?=\s|\/?>)))[^>]*>/gi;
const pages = new Map(await Promise.all(htmlFiles.map(async (file) => {
  const html = (await readFile(new URL(file, out), "utf8")).replace(buildMeta, "");
  if (!/<\/head\s*>/i.test(html)) throw new Error(`Exported HTML is missing </head>: ${file}`);
  return [file, html];
})));
const files = [
  ...documents.flatMap((url) => [url, `${url}index.txt`]),
  ...staticFiles.filter((file) => /\.(js|css|woff2?)$/.test(file)).map((file) => `/_next/static/${file}`),
  ...images.filter((file) => file.endsWith(".webp")).map((file) => `/images/${file}`),
  "/favicon.ico",
  "/icon0.svg",
  "/icon1.png",
  "/pwa/offline.html",
].sort();

const worker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
const feedback = await readFile(new URL("../lib/feedback.ts", import.meta.url), "utf8");
const appVersion = feedback.match(/export\s+const\s+APP_VERSION\s*=\s*["']([0-9A-Za-z][0-9A-Za-z.+-]*)["']/)?.[1];
if (!appVersion) throw new Error("APP_VERSION is missing from lib/feedback.ts");
const placeholder = "const PRECACHE = null;";
if (!worker.includes(placeholder)) throw new Error("Service worker precache placeholder is missing");

function checksum(bytes) {
  return `sha256-${createHash("sha256").update(bytes).digest("base64")}`;
}

const resources = await Promise.all(files.map(async (url) => {
  const file = (url.endsWith("/") ? `${url}index.html` : url).slice(1);
  const bytes = pages.get(file) ?? await readFile(new URL(file, out));
  return { url, file, bytes };
}));

// Hash unstamped pages so running postbuild again keeps the same version.
// Auth and other non-precached pages also need a build marker, while worker
// changes must produce a new version even when the exported app is identical.
const version = createHash("sha256").update(JSON.stringify({
  resources: resources.map(({ url, bytes }) => [url, checksum(bytes)]),
  pages: Array.from(pages, ([file, html]) => [file, checksum(html)]),
  worker,
  appVersion,
})).digest("hex").slice(0, 20);
const meta = `<meta name="carvisio-build" content="${version}"><meta name="carvisio-app-version" content="${appVersion}">`;
const stampedPages = new Map(Array.from(pages, ([file, html]) => [
  file,
  html.replace(/<\/head\s*>/i, (closingHead) => meta + closingHead),
]));

// HTML and RSC payloads must match the JS in the same export, even if a
// browser installs the worker partway through an upload to static hosting.
// Integrity covers the final HTML, including its build marker.
const entries = resources.map(({ url, file, bytes }) => [url, checksum(stampedPages.get(file) ?? bytes)]);
const precache = { version, appVersion, documents, entries };

await Promise.all(Array.from(stampedPages, ([file, html]) => writeFile(new URL(file, out), html)));
await writeFile(new URL("sw.js", out), worker.replace(placeholder, `const PRECACHE = ${JSON.stringify(precache)};`));
console.log(`Prepared ${files.length} files for offline garage access (${version}).`);
