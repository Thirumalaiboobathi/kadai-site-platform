/* global self, fetch, Response */
// Minimal service worker so the app can be installed. It caches nothing: every request goes to the network,
// so the owner never sees stale data. Only when she is offline does a page navigation show a short message.
const OFFLINE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><body style="font-family:system-ui,sans-serif;padding:32px;text-align:center;background:#fffaf5;color:#2b1b1f"><h1 style="color:#7a1f3d">No internet</h1><p>Please check your connection and open Kadai Site again.</p><p lang="ta">இணைய இணைப்பை சரிபார்த்து மீண்டும் திறக்கவும்.</p>`;
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { "content-type": "text/html; charset=utf-8" } })));
  }
});
