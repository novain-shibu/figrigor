// SPDX-License-Identifier: GPL-3.0-or-later
// Offline support. Network first (so updates arrive at once), with a copy kept in this browser's cache for when
// there is no connection. Only this app's own files are cached; no data you type is ever stored here or sent anywhere.
const CACHE = "figrigor-v2";
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(["./", "./index.html", "./manifest.webmanifest", "./icon.svg"].map(u => new Request(u, { cache: "reload" }))))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  // "no-cache" = always ask the server whether the file changed (a tiny check), so a new version is never hidden by
  // the browser's ordinary cache; when offline the request fails and the copy below is used
  e.respondWith(fetch(r, { cache: "no-cache" }).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); } return res; })
    .catch(() => caches.match(r).then(m => m || (r.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});
