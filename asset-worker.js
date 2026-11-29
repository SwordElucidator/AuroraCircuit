// Only game assets with a revision from the page participate. The page, game
// code, room traffic and APIs retain their normal update/network semantics.
const assets = new URL("assets/", self.registration.scope).href;
const cacheName = "aurora-assets-v1:" + self.registration.scope;
const writing = new Map();
let writable = true;

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(assets) || request.headers.has("range")) return;
  const url = new URL(request.url);
  const version = url.searchParams.get("v");
  if (!version || !/^(?:[A-Za-z0-9_-]{43}|dev-\d+-\d+)$/.test(version)) return;
  event.respondWith(load(event, url, version));
});

async function load(event, url, version) {
  // One disk entry per path, including after a release or a quality switch.
  const key = url.origin + url.pathname;
  let cache;
  try {
    cache = await caches.open(cacheName);
    // Another tab may still be writing this version. Let it finish before
    // interpreting a miss as a reason to download the same file again.
    do {
      await writing.get(url.href);
      const saved = await cache.match(key);
      if (saved?.url === url.href) return saved;
    } while (writing.has(url.href));
  } catch { cache = null; }
  const integrity = version.length !== 43 ? "" :
    "sha256-" + version.replaceAll("-", "+").replaceAll("_", "/") + "=";
  // Put large files in one disk cache. If this worker runs out of quota, use
  // the browser's HTTP cache for misses and keep reading existing entries.
  const persist = cache && writable;
  const download = fetch(url, {mode:"same-origin", integrity, signal:event.request.signal,
    cache:persist ? "no-store" : "default"});
  if (persist) {
    const stored = download.then(response => {
      if (response.status === 200 && response.url === url.href)
        return cache.put(key, response.clone()).catch(error => {
          if (error.name === "QuotaExceededError") writable = false;
        });
    }).catch(() => {}).finally(() => writing.delete(url.href));
    writing.set(url.href, stored);
    event.waitUntil(stored);
  }
  return download;
}
