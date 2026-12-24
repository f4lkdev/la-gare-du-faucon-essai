// Lit un trajet dit en une phrase : « formation hier, 24 km aller-retour en scooter ».
// Ne devine rien : ce qui n'est pas dit reste vide, ou vient du trajet habituel reconnu.
const plat = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ").replace(/\s+/g, " ").trim();
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const VIDES = new Set(["trajet", "pour", "avec", "dans", "chez", "vers", "retour", "aller", "habituel", "paris", "rue", "avenue", "gare"]);
export const TYPES_DEPLACEMENT = ["Mission", "Prospection", "Formation", "Perso"];

const jourIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Un trajet noté après coup est passé : « lundi » est le dernier lundi.
function lireJour(p, maintenant) {
  const jour = (n) => new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + n);
  if (/\bapres[- ]demain\b/.test(p)) return jour(2);
  if (/\bdemain\b/.test(p)) return jour(1);
  if (/\bavant[- ]hier\b/.test(p)) return jour(-2);
  if (/\bhier\b/.test(p)) return jour(-1);
  const m = new RegExp(`\\b(1er|\\d{1,2}) (${MOIS.join("|")})\\b(?: (20\\d\\d))?`).exec(p);
  if (m) {
    const q = parseInt(m[1], 10), mois = MOIS.indexOf(m[2]);
    let d = new Date(m[3] ? Number(m[3]) : maintenant.getFullYear(), mois, q);
    if (d.getDate() !== q) return null;
    if (!m[3] && d > jour(1)) d = new Date(d.getFullYear() - 1, mois, q);
    return d;
  }
  const s = JOURS.findIndex((j) => new RegExp(`\\b${j}\\b`).test(p));
  if (s >= 0 && /\bprochaine?\b/.test(p)) return jour((s - maintenant.getDay() + 6) % 7 + 1);
  if (s >= 0) return jour(-((maintenant.getDay() - s + 7) % 7));
  return jour(0);
}

const mots = (t) => plat(t).split(/[^a-z0-9]+/).filter((m) => m.length > 3 && !VIDES.has(m));
// Le trajet habituel dont le plus de mots sont dits. Une égalité ne choisit pas.
function reconnaitre(p, habituels) {
  const dits = new Set(p.split(/[^a-z0-9]+/));
  const notes = habituels.map((h) => ({ h, n: [...new Set([...mots(h.Trajet), ...mots(h["Lieu d'arrivée"])])].filter((m) => dits.has(m)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
  if (notes.length && notes[0].n !== notes[1]?.n) return notes[0].h;
  return habituels.length === 1 && /\b(trajet habituel|comme d habitude|meme trajet)\b/.test(p) ? habituels[0] : null;
}

export function lirePhrase(texte, { maintenant = new Date(), habituels = [] } = {}) {
  const dit = String(texte || "").replace(/\s+/g, " ").trim(), p = plat(dit);
  if (!p) return null;
  const v = {}; let habituel = reconnaitre(p, habituels); const jour = lireJour(p, maintenant);
  if (!jour) return null;
  const km = /(\d+(?: \d{3})*(?:[.,]\d+)?) ?(?:km|kilometres?)\b(?! ?\/ ?h)/.exec(p);
  if (km) v["Km prévus"] = Number(km[1].replace(/ /g, "").replace(",", "."));
  const type = [["Prospection", /\b(prospection|prospect|futur client)\b/], ["Mission", /\b(mission|client)\b/], ["Formation", /\b(formation|cours|stage)\b/], ["Perso", /\b(perso|personnel|personnelle|prive)\b/]].find(([, r]) => r.test(p));
  if (type) v["Type de déplacement"] = type[0];
  const moyen = [["Scooter", /\bscooter\b/], ["Autopartage", /\b(autopartage|auto partage|communauto)\b/], ["Autre voiture", /\b(voiture|taxi|vtc)\b/], ["Autre", /\b(train|metro|bus|rer|tram|velo|a pied)\b/]].find(([, r]) => r.test(p));
  if (moyen) v["Moyen de transport"] = moyen[0];
  const FIN = String.raw`(?=\s*(?:[,.;]|\d|$)|\s+(?:en|avec|hier|avant[- ]hier|demain|après[- ]demain|aujourd|ce|cet|cette|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|le|pour|aller|à|vers|jusqu)(?![\p{L}]))`;
  const lire = (debut) => new RegExp(`(?:^|\\s)${debut}\\s+(.{2,60}?)${FIN}`, "iu").exec(dit)?.[1].trim() || "";
  {
    const depart = lire("de"), arrivee = lire("(?:à|vers|jusqu['’]à)");
    if (arrivee && /^\p{Lu}/u.test(arrivee)) {
      // Une autre destination que celle du trajet habituel : ce n'est pas lui.
      const connus = habituel ? [...mots(habituel.Trajet), ...mots(habituel["Lieu d'arrivée"])] : [];
      if (habituel && !mots(arrivee).some((m) => connus.includes(m))) habituel = null;
      if (!habituel) { v["Lieu d'arrivée"] = arrivee; if (depart && /^\p{Lu}/u.test(depart)) v["Lieu de départ"] = depart; }
    } else if (!habituel && v["Type de déplacement"] === "Formation") {
      const f = habituels.filter((h) => h["Type de déplacement"] === "Formation");
      if (f.length === 1) habituel = f[0];
    }
  }
  const client = v["Type de déplacement"] === "Mission" ? lire("(?:chez|client)") : "";
  if (client) v.Client = client;
  const genre = v["Type de déplacement"], arrivee = v["Lieu d'arrivée"];
  const nom = habituel?.Trajet || v.Client || (arrivee && genre && genre !== "Perso" ? `${genre} à ${arrivee}` : arrivee) || genre || "";
  return { habituel, jour: jourIso(jour), avenir: jourIso(jour) > jourIso(maintenant), valeurs: { ...v, Trajet: nom } };
}

const REPRIS = ["Trajet", "Type de déplacement", "Client", "Usage", "Moyen de transport", "Motif", "Lieu de départ", "Lieu d'arrivée", "Km prévus", "Durée prévue (min)", "Itinéraire", "Énergie"];
// Un nouveau trajet, déjà terminé, repris d'un trajet habituel et complété par ce qui vient d'être dit.
export function refaire(modele, jour, valeurs = {}) {
  const t = Object.fromEntries(REPRIS.map((c) => [c, modele?.[c]]).filter(([, v]) => v != null && v !== ""));
  Object.assign(t, valeurs, { Statut: "Terminé", "date:Dates:start": jour });
  if (t["Type de déplacement"] !== "Mission") delete t.Client;
  if (t["Moyen de transport"] && t["Moyen de transport"] !== "Autopartage") delete t["Énergie"];
  if (t["Type de déplacement"]) t.Usage = usage(t["Type de déplacement"]);
  return t;
}
export const usage = (type) => (type && type !== "Perso" ? "Professionnel" : "Personnel");
// Les trajets cochés « Habituel » servent de modèles. Un seul par nom : le plus récent.
export function habituels(trajets) {
  const vus = new Set();
  return [...trajets].filter((t) => t.Habituel && t.Statut !== "Annulé" && t.Trajet).sort((a, b) => (b.start || "").localeCompare(a.start || "") || (b["Ajouté le"] || "").localeCompare(a["Ajouté le"] || ""))
    .filter((t) => { const c = plat(t.Trajet); if (vus.has(c)) return false; vus.add(c); return true; });
}
