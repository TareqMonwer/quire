// Keeps the app itself available offline. Book content is cached by source.js.
const SHELL = ["./", "read.html", "style.css", "config.js", "source.js", "library.js", "reader.js"];
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open("quire-shell").then((c) => c.addAll(SHELL)));
});
self.addEventListener("fetch", (e) => {
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    if (res.ok) caches.open("quire-shell").then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
