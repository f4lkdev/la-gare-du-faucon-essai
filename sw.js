"use strict";
// Volontairement minimal : aucune mise en cache, aucune donnée gardée.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
