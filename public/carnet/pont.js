// Pont entre les écrans du carnet et le serveur de La Gare.
// carnet.js ne connaît que ce qui est exposé ici : on peut brancher un autre stockage sans le modifier.
import { hoteItineraire, lireItineraire } from "./itineraire.js";
import { analyser, dessiner, kmVehicule, lireGpx } from "./trace.js";
import { habituels, lirePhrase, refaire, usage } from "./phrase.js";
import { lirePartage } from "../partage.js";

const recherche = location.search, arrivee = new URLSearchParams(recherche);
history.replaceState(null, "", location.pathname + location.hash); // le partage ne reste pas dans l'adresse

async function api(chemin, corps) {
  const photo = corps instanceof Blob;
  let r;
  try {
    r = await fetch("/api/carnet/" + chemin, corps && { method: "POST", headers: { "Content-Type": photo ? "image/jpeg" : "application/json" }, body: photo ? corps : JSON.stringify(corps) });
  } catch { throw new Error("pas de connexion. Rien n’est perdu, réessaie"); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error("entre d’abord ton code dans La Gare, puis rouvre le carnet");
  if (!r.ok) throw Object.assign(new Error((d.erreur || "erreur " + r.status).replace(/\.$/, "")), { statut: r.status });
  return d;
}
async function tout(chemin, cle) {
  const lignes = []; let suite = "", d, bilan;
  do {
    d = await api(chemin + (suite ? "?suite=" + encodeURIComponent(suite) : ""));
    lignes.push(...d[cle]); suite = d.suite; bilan ??= d.bilan;
  } while (suite && lignes.length < 2000);
  return { ...d, bilan, lignes };
}

// --- Photos en attente : gardées sur l'appareil jusqu'à ce que la note soit dans Notion ---

const attente = new Map(), pages = new Map(); // photo → fichier local ; photo → page Notion
const base = await new Promise((ok) => {
  try {
    const o = indexedDB.open("carnet", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("photos");
    o.onsuccess = () => ok(o.result); o.onerror = () => ok(null);
  } catch { ok(null); }
});
const magasin = (mode) => base?.transaction("photos", mode).objectStore("photos");
const ranger = (id, f) => new Promise((ok) => { const m = magasin("readwrite"); if (!m) return ok(); const q = m.put(f, id); q.onsuccess = q.onerror = () => ok(); });
const jeter = (id) => { try { magasin("readwrite")?.delete(id); } catch { /* sera ignorée */ } };
await new Promise((ok) => {
  const q = magasin("readonly")?.openCursor();
  if (!q) return ok();
  q.onerror = () => ok();
  q.onsuccess = () => { const c = q.result; if (!c) return ok(); attente.set(c.key, { fichier: c.value, url: URL.createObjectURL(c.value) }); c.continue(); };
});
const code = () => crypto.randomUUID();

const assets = {
  async upload(fichier) {
    const id = code();
    attente.set(id, { fichier, url: URL.createObjectURL(fichier) });
    await ranger(id, fichier);
    return { id };
  },
  async delete(id) { const a = attente.get(id); if (a) { URL.revokeObjectURL(a.url); attente.delete(id); jeter(id); } }, // dans Notion, c'est la note qui retire la photo
};
async function deposer(id) {
  const a = attente.get(id);
  if (!a?.fichier) return null;
  // Notion garde un dépôt une heure : on le réutilise si la note est renvoyée tout de suite.
  if (!a.depot || Date.now() - a.quand > 40 * 60000) { a.depot = (await api("photo", a.fichier)).depot; a.quand = Date.now(); }
  return a.depot;
}

// --- Notes ---

const notes = new Map(), abonnes = new Set(), abonnesBilan = new Set();
const hexa = (t) => (String(t || "").replace(/-/g, "").match(/[0-9a-f]{32}$/i) || [""])[0].toLowerCase();
const adresseNotion = (id) => (id ? "https://app.notion.com/p/" + id : "");
const prevenir = () => {
  const docs = [...notes].map(([id, d]) => ({ id, data: () => d })).sort((a, b) => b.data().at.localeCompare(a.data().at));
  for (const f of abonnes) f.ok({ docs, metadata: { fromCache: false } });
};
let lecture = null, lues = 0, ecritures = 0;
function charger() {
  return (lecture ??= (async () => {
    const avant = ecritures;
    try {
      const { lignes, bilan } = await tout("notes", "notes");
      if (avant !== ecritures) return; // une note vient de partir : la liste reçue est déjà ancienne
      notes.clear(); lues = Date.now();
      for (const n of lignes) { for (const p of n.photos) { pages.set(p.id, n.page); if (p.thumb) pages.set(p.thumb, n.page); } notes.set(n.id, { ...n, trip: adresseNotion(n.trip) }); }
      prevenir();
      for (const f of abonnesBilan) f({ exists: Boolean(bilan), data: () => bilan, metadata: {} });
    } catch (e) { if (!lues) for (const f of abonnes) f.non(e); }
    finally { lecture = null; }
  })());
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - lues > 60000) charger(); });

async function garder(id, n) {
  const depots = {}, ancienne = notes.get(id), connues = new Set((ancienne?.photos || []).map((p) => p.id));
  for (const p of n.photos) if (!connues.has(p.id)) for (const x of [p.id, p.thumb]) if (x) { const d = await deposer(x); if (d) depots[x] = d; }
  ecritures++;
  const { page } = await api("notes", { id, page: ancienne?.page, note: { ...n, trip: hexa(n.trip) }, depots });
  ecritures++;
  for (const x of Object.keys(depots)) { pages.set(x, page); jeter(x); attente.get(x).fichier = null; } // l'image reste affichée jusqu'à la fermeture
  notes.set(id, { ...n, page }); prevenir();
}
const db = {
  doc(chemin) {
    const id = chemin.split("/")[1];
    if (chemin.startsWith("reglages/")) return { onSnapshot: (f) => { abonnesBilan.add(f); }, set: (bilan) => api("bilan", { bilan }) };
    return {
      id, set: (n) => garder(id, n), update: (d) => garder(id, { ...notes.get(id), ...d }),
      async delete() { const page = notes.get(id)?.page; if (page) { ecritures++; await api("notes/supprimer", { page }); ecritures++; } notes.delete(id); prevenir(); },
    };
  },
  collection() {
    const q = { orderBy: () => q, limit: () => q, doc: () => ({ id: code() }), onSnapshot: (ok, non) => { abonnes.add({ ok, non }); charger(); } };
    return q;
  },
};

// --- Trajets ---

const pont = { adresseTrajets: "" };
const mcp = {
  async callTool(_, outil, d) {
    if (outil === "notion-query-data-sources") {
      const r = await tout("trajets", "trajets");
      pont.adresseTrajets = /^https:\/\/www\.notion\.so\/[0-9a-f]{32}$/.test(r.adresse) ? r.adresse : "";
      return { payload: { results: r.lignes.map((t) => ({ ...t, url: adresseNotion(t.id) })), has_more: false } };
    }
    if (outil === "notion-create-pages") return { payload: { pages: [{ url: adresseNotion((await api("trajets", { proprietes: d.pages[0].properties })).id) }] } };
    if (outil === "notion-update-page") { await api("trajets", { id: d.page_id, proprietes: d.properties }); return { payload: {} }; }
    throw new Error("action inconnue");
  },
};

// --- Téléchargement et dictée du navigateur ---

const downloads = {
  async save({ filename, data }) {
    const a = document.createElement("a"), url = URL.createObjectURL(data);
    a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};
const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
const dictation = Reconnaissance && (() => {
  let r = null; const suivi = { partiel() {}, fini() {}, etat() {} };
  return {
    onPartial: (f) => { suivi.partiel = f; }, onFinal: (f) => { suivi.fini = f; }, onState: (f) => { suivi.etat = f; },
    start: () => new Promise((ok, non) => {
      r = new Reconnaissance(); r.lang = "fr-FR"; r.interimResults = true;
      r.onstart = () => { suivi.etat({ state: "listening" }); ok(); };
      r.onresult = (e) => { const t = Array.from(e.results).map((x) => x[0].transcript.trim()).join(" "); if (e.results[e.results.length - 1].isFinal) suivi.fini({ text: t }); else suivi.partiel({ text: t }); };
      r.onerror = (e) => non(new Error(e.error)); r.onend = () => suivi.etat({ state: "idle" });
      r.start();
    }),
    stop: async () => r?.stop(),
  };
})();

// --- Partage reçu par le menu d'Android ---

async function partage() {
  if (arrivee.has("perdu")) return { perdu: true };
  const t = Math.min(Number(arrivee.get("traces")) || 0, 10);
  if (t) {
    const c = await caches.open("partage").catch(() => null), traces = [];
    for (let i = 0; i < t; i++) { const r = await c?.match("/partage/trace-" + i); if (r) traces.push(await r.blob()); }
    return traces.length ? { traces } : { perdu: true };
  }
  const n = Math.min(Number(arrivee.get("images")) || 0, 10), images = [];
  if (n) {
    const c = await caches.open("partage").catch(() => null);
    for (let i = 0; i < n; i++) { const r = await c?.match("/partage/" + i); if (r) images.push(await r.blob()); }
    if (!images.length) return { perdu: true };
  }
  const p = lirePartage(recherche), texte = arrivee.get("text") || "", titre = arrivee.get("title") || "";
  if (!p.recu && !images.length) return null;
  const retour = new URLSearchParams({ title: titre, text: texte, url: arrivee.get("url") || "", sources: "1" });
  return { images, lien: p.lien, texte: texte.trim(), titre, sources: p.lien ? "../?" + retour : "" };
}
async function itineraire({ lien = "", texte = "", titre = "" }) {
  let complet = "", panne = false;
  if (hoteItineraire(lien)) try { complet = (await api("lien?u=" + encodeURIComponent(lien))).lien; } catch { panne = true; }
  return { ...lireItineraire({ lien, complet, texte, titre }), panne };
}

// Même réduction que pour les photos : une capture reste lisible et pèse peu.
async function reduire(f) {
  const image = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(image.width, image.height)), c = document.createElement("canvas");
  c.width = Math.round(image.width * k); c.height = Math.round(image.height * k);
  c.getContext("2d").drawImage(image, 0, 0, c.width, c.height); image.close();
  return new Promise((ok, non) => c.toBlob((b) => (b ? ok(b) : non(new Error("capture illisible"))), "image/jpeg", 0.88));
}
async function capturer(trajet, images) {
  for (const p of images) {
    p.nom ||= code();
    if (!p.depot || Date.now() - p.quand > 40 * 60000) { p.depot = (await api("photo", await reduire(p.file))).depot; p.quand = Date.now(); }
  }
  await api("captures", { trajet, captures: images.map((p) => ({ id: p.nom, depot: p.depot })) });
}

// Plusieurs fichiers partagés ensemble ne font qu'un tracé.
async function lireTraces(fichiers) {
  const morceaux = [];
  for (const f of fichiers) { if (f.size > 40e6) throw new Error("ce fichier est trop lourd"); morceaux.push(...lireGpx(await f.text())); }
  return analyser(morceaux.sort((a, b) => a[0][2] - b[0][2]));
}
const traces = {
  lire: lireTraces, dessiner, km: kmVehicule,
  ouvrir: async (trajet) => (await api("trace?trajet=" + trajet)).trace,
  garder: async (trajet, trace) => (await api("trace", { trajet, trace })).km,
};

window.carnetPont = Object.assign(pont, {
  use: async (nom) => ({ db, assets, mcp, downloads, dictation })[nom] || null,
  photo: (id) => attente.get(id)?.url || (pages.has(id) ? `/api/carnet/photo/${pages.get(id)}/${encodeURIComponent(id)}` : ""),
  phrase: { habituels, lirePhrase, refaire, usage }, traces, partage, itineraire, capturer, oublierPartage: () => { caches.delete("partage").catch(() => {}); },
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {});
const ecrans = document.createElement("script");
ecrans.src = "carnet.js";
document.body.append(ecrans);
