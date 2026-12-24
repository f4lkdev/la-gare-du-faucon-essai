// Lecture d'un trajet partagé depuis Google Maps, Waze ou un message. Utilisé par la page et par le serveur.
const MOI = /^(ma position|votre position|your location|my location|position actuelle)$/i;

// « maps », « waze » ou rien.
export function hoteItineraire(lien) {
  let u;
  try { u = new URL(lien); } catch { return ""; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "";
  const h = u.hostname.toLowerCase().replace(/^www\./, "");
  if (h === "waze.com" || h === "ul.waze.com") return "waze";
  if (h === "maps.app.goo.gl" || (h === "goo.gl" && u.pathname.startsWith("/maps"))) return "maps";
  if (/^maps\.google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(h)) return "maps";
  if (/^google\.(com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(h) && /^\/maps(\/|$)/.test(u.pathname)) return "maps";
  return "";
}

const propre = (t) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return MOI.test(s) ? "" : s.slice(0, 200); };
const decoder = (t) => { try { return decodeURIComponent(t.replace(/\+/g, " ")); } catch { return t; } };

// Départ et arrivée écrits dans un lien complet.
export function lireLien(lien) {
  const vide = { depart: "", arrivee: "" }, hote = hoteItineraire(lien);
  if (!hote) return vide;
  const u = new URL(lien), q = u.searchParams;
  if (hote === "waze") return { depart: "", arrivee: propre(q.get("q") || q.get("ll") || /^ll\.(.+)/.exec(q.get("to") || "")?.[1]) };
  const morceaux = (nom) => (u.pathname.split(`/${nom}/`)[1] || "").split("/").filter((x) => !x.startsWith("@") && !x.startsWith("data=")).map(decoder);
  const etapes = morceaux("dir");
  while (etapes.length > 2 && !etapes.at(-1)) etapes.pop(); // barre finale de l'adresse
  if (etapes.length > 1) return { depart: propre(etapes[0]), arrivee: propre(etapes.at(-1)) };
  return {
    depart: propre(q.get("origin") || q.get("saddr")),
    arrivee: propre(q.get("destination") || q.get("daddr") || q.get("query") || q.get("q") || morceaux("place")[0]),
  };
}

// Kilomètres, durée et lieux écrits dans le texte partagé. Rien n'est deviné : absent, le champ reste vide.
export function lireTexte(texte) {
  const t = String(texte || "").replace(/https?:\/\/\S+/g, " ").replace(/[\u00a0\u202f]/g, " ");
  const km = /(?:^|[^\d.,])(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d+))? ?km(?![\p{L}/])/iu.exec(t);
  const h = /(?:^|[^\d:])(\d{1,2}) ?(?:h|heures?|hr)(?![\p{L}])(?: ?(\d{1,2}) ?(?:min|mn|m)?(?![\p{L}\d]))?/iu.exec(t), m = /(?:^|\D)(\d{1,3}) ?(?:min|mn|minutes?)(?!\p{L})/iu.exec(t);
  const lieux = /(?:itinéraire|trajet|directions)\s+(?:de|from)\s+(.+?)\s+(?:à|vers|to)\s+([^\n(]+)/iu.exec(t) || /(?:itinéraire|trajet|directions|en route)\s+(?:vers|to|pour|jusqu'à)()\s+([^\n(]+)/iu.exec(t);
  return {
    km: km ? Number(km[1].replaceAll(" ", "") + (km[2] ? "." + km[2] : "")) : null,
    // « 14 h 32 » peut être une heure d'arrivée : au-delà de 12 h, on ne retient rien.
    minutes: h ? (Number(h[1]) <= 12 && !/(?:à|at|vers|arriv\S*) ?$/iu.test(t.slice(0, h.index + (h[0].match(/^\D/) ? 1 : 0))) ? Number(h[1]) * 60 + Number(h[2] || 0) : null) : m ? Number(m[1]) : null,
    depart: lieux ? propre(lieux[1]) : "", arrivee: lieux ? propre(lieux[2].replace(/[.,;:]$/, "")) : "",
  };
}

// Réunit le lien, le texte et le titre d'un partage. `complet` est le lien après redirections, s'il est connu.
export function lireItineraire({ lien = "", complet = "", texte = "", titre = "" }) {
  const u = lireLien(complet || lien), t = lireTexte([titre, texte].join("\n"));
  let arrivee = u.arrivee || t.arrivee;
  // Google Maps partage un lieu sous la forme : nom, adresse, puis lien.
  const lignes = String(texte).split("\n").map((l) => l.replace(/https?:\/\/\S+/g, "").trim()).filter(Boolean);
  if (!arrivee && hoteItineraire(lien) === "maps" && lignes.length && lignes.length < 4 && lignes[0].length < 100 && t.km == null && t.minutes == null) arrivee = propre(lignes.slice(0, 2).join(", "));
  return { depart: u.depart || t.depart, arrivee, km: t.km, minutes: t.minutes };
}
