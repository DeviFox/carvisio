import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

const out = new URL("../out/", import.meta.url);
const documents = ["/", "/en/", "/car/"];
const staticFiles = await readdir(new URL("_next/static/", out), { recursive: true });
const images = await readdir(new URL("images/", out));
const files = [
  ...documents.flatMap((url) => [url, `${url}index.txt`]),
  ...staticFiles.filter((file) => /\.(js|css|woff2?)$/.test(file)).map((file) => `/_next/static/${file}`),
  ...images.filter((file) => file.endsWith(".webp")).map((file) => `/images/${file}`),
  "/favicon.ico",
  "/icon0.svg",
  "/icon1.png",
  "/pwa/offline.html",
].sort();

// HTML and RSC payloads must match the JS in the same export, even if a
// browser installs the worker partway through an upload to static hosting.
const entries = await Promise.all(files.map(async (url) => {
  const file = url.endsWith("/") ? `${url}index.html` : url;
  const bytes = await readFile(new URL(file.slice(1), out));
  const hash = createHash("sha256").update(bytes).digest("base64");
  return [url, `sha256-${hash}`];
}));
const version = createHash("sha256").update(JSON.stringify(entries)).digest("hex").slice(0, 20);
const precache = { version, documents, entries };

const worker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
const placeholder = "const PRECACHE = null;";
if (!worker.includes(placeholder)) throw new Error("Service worker precache placeholder is missing");

await writeFile(new URL("sw.js", out), worker.replace(placeholder, `const PRECACHE = ${JSON.stringify(precache)};`));
console.log(`Prepared ${files.length} files for offline garage access (${version}).`);
