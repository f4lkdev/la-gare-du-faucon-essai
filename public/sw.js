"use strict";
// Volontairement minimal : aucune page mise en cache. Seules les images partagées sont gardées, le temps que le carnet les prenne.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.method === "POST" && new URL(e.request.url).pathname === "/partager") e.respondWith(recevoir(e.request));
});

async function recevoir(requete) {
  const vers = (chemin, champs) => Response.redirect(chemin + "?" + new URLSearchParams(champs), 303);
  try {
    const f = await requete.formData(), champs = Object.fromEntries(["title", "text", "url"].map((c) => [c, String(f.get(c) || "").slice(0, 4000)]));
    const images = f.getAll("images").filter((x) => typeof x !== "string" && x.size && x.type.startsWith("image/")).slice(0, 10);
    if (!images.length) return vers("/", champs);
    await caches.delete("partage");
    const c = await caches.open("partage");
    await Promise.all(images.map((x, i) => c.put("/partage/" + i, new Response(x, { headers: { "Content-Type": x.type } }))));
    return vers("/carnet/", { ...champs, images: String(images.length) });
  } catch { return vers("/carnet/", { perdu: "1" }); }
}
