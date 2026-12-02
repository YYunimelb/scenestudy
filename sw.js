/* Only app assets are cached. Login pages and API responses never enter the cache. */
importScripts("./pwa-config.js");
const config = self.SceneStudyOffline;
const SHELL_CACHE = `scenestudy-shell-${config.version}`;
const shellURLs = new Set(config.shell.map(path => new URL(path, self.registration.scope).href));

function validAsset(response, url) {
  if (!response.ok || response.redirected) return false;
  const type = response.headers.get("content-type") || "";
  if (url.pathname.endsWith(".mp3")) return type.startsWith("audio/") || type.includes("octet-stream");
  if (/\.(js|css)$/.test(url.pathname)) return !type.includes("text/html");
  return true;
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    for (const path of config.shell) {
      const url = new URL(path, self.registration.scope);
      const response = await fetch(url, { cache: "reload", credentials: "same-origin" });
      if (!validAsset(response, url)) throw new Error(`Cannot cache ${url.pathname}`);
      await cache.put(url, response);
    }
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith("scenestudy-shell-") && name !== SHELL_CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("message", event => {
  if (event.data?.type === "ACTIVATE_UPDATE") self.skipWaiting();
});

async function audioResponse(request) {
  const cache = await caches.open(config.audioCache);
  const url = new URL(request.url);
  let response = await cache.match(url.href);
  if (!response) {
    // Fetch the full clip even when Safari requests only its first few bytes.
    response = await fetch(url, { credentials:"same-origin" });
    if (validAsset(response, url) && response.status === 200) await cache.put(url.href, response.clone());
    else return response;
  }
  const range = request.headers.get("range");
  if (!range) return response;
  const bytes = await response.arrayBuffer();
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  let start = match?.[1] ? Number(match[1]) : 0;
  let end = match?.[2] ? Number(match[2]) : bytes.byteLength - 1;
  if (match && !match[1] && match[2]) {
    start = Math.max(0, bytes.byteLength - Number(match[2]));
    end = bytes.byteLength - 1;
  }
  if (!match || start > end || start >= bytes.byteLength) {
    return new Response(null, {status:416, headers:{"Content-Range":`bytes */${bytes.byteLength}`}});
  }
  end = Math.min(end, bytes.byteLength - 1);
  return new Response(bytes.slice(start, end + 1), { status:206, headers:{
    "Content-Type": response.headers.get("content-type") || "audio/mpeg",
    "Content-Range":`bytes ${start}-${end}/${bytes.byteLength}`,
    "Content-Length":String(end - start + 1), "Accept-Ranges":"bytes"
  }});
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || /signin|signout|callback/.test(url.pathname)) return;
  if (url.pathname.endsWith(".mp3")) {
    event.respondWith(audioResponse(request));
  } else if (request.mode === "navigate") {
    // Serve only our explicitly cached app document, never an authentication page.
    event.respondWith(caches.open(SHELL_CACHE).then(async cache => {
      const page = shellURLs.has(url.href) ? url.href : new URL("index.html", self.registration.scope).href;
      return await cache.match(page) || fetch(request);
    }));
  } else if (shellURLs.has(url.href)) {
    event.respondWith(caches.open(SHELL_CACHE).then(cache => cache.match(request)).then(cached => cached || fetch(request)));
  }
});
