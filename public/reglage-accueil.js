// Règles de l'accueil : modules proposés, ordre, taille et tri de la saisie. Calculs seuls, sans page ni réseau.
import { prochainesSoldes } from "./achats/suivi.js";
import { completerLien, extraireLien } from "./partage.js";

// « tailles » : une tuile ouvre le module, un widget montre aussi son contenu.
export const BLOCS = {
  saisie: { nom: "Garder un lien ou une note", icone: "crayon", tailles: ["widget"] },
  biblio: { nom: "Bibliothèque", icone: "📚", tailles: ["tuile", "widget"] },
  notes: { nom: "Notes", icone: "note", tailles: ["tuile", "widget"], page: "notes/" },
  carnet: { nom: "Carnet", icone: "voiture", tailles: ["tuile", "widget"], page: "carnet/" },
  // L'identifiant reste « achats » pour garder les réglages déjà faits. Les articles s'ouvrent dans la Shopping list, qui fait partie de l'équipement.
  achats: { nom: "Équipement", icone: "boite", tailles: ["tuile", "widget"], page: "equipement/", articles: "achats/" },
  robert: { nom: "Petit Robert", icone: "dictionnaire", tailles: ["tuile", "widget"], page: "robert/" },
  projets: { nom: "Projets", icone: "tableau", tailles: ["tuile", "widget"], page: "projets/" },
  ranger: { nom: "Liens", icone: "lien", tailles: ["tuile"] },
  univers: { nom: "Univers", icone: "⭐", tailles: ["widget"] },
};
export const DEPART = [["saisie", "widget"], ["biblio", "tuile"], ["notes", "tuile"], ["carnet", "tuile"], ["achats", "tuile"], ["robert", "tuile"], ["projets", "tuile"], ["ranger", "tuile"], ["univers", "widget"]].map(([id, taille]) => ({ id, taille }));

// Un univers peut aussi avoir sa propre tuile : « u: » suivi de son identifiant.
export const estUnivers = (id) => /^u:[\w-]{1,60}$/.test(id);
export const universDe = (id) => id.slice(2);
const taillesDe = (id) => (estUnivers(id) ? ["tuile"] : Object.hasOwn(BLOCS, id) ? BLOCS[id].tailles : []);
export const reglable = (id) => taillesDe(id).length > 1;

// Un réglage abîmé ou d'une autre version ne bloque jamais l'accueil : ce qui n'est pas reconnu est ignoré.
export function lireReglage(brut) {
  let lu;
  try { lu = JSON.parse(brut); } catch { lu = null; }
  if (!Array.isArray(lu)) return DEPART.map((b) => ({ ...b }));
  const vus = new Set();
  return lu.flatMap((b) => {
    const id = String(b?.id || ""), tailles = taillesDe(id);
    if (!tailles.length || vus.has(id)) return [];
    vus.add(id);
    const bloc = { id, taille: tailles.includes(b.taille) ? b.taille : tailles[0] };
    if (id === "univers" && Array.isArray(b.ordre)) bloc.ordre = b.ordre.filter((u) => typeof u === "string" && estUnivers(u));
    return [bloc];
  });
}
export const absents = (blocs) => Object.keys(BLOCS).filter((id) => !blocs.some((b) => b.id === id));
export const ajouter = (blocs, id) => (taillesDe(id).length && !blocs.some((b) => b.id === id) ? [...blocs, { id, taille: taillesDe(id)[0] }] : blocs);
export const retirer = (blocs, id) => blocs.filter((b) => b.id !== id);
export function deplacer(blocs, id, pas) {
  const i = blocs.findIndex((b) => b.id === id), j = i + pas, ordre = [...blocs];
  if (i < 0 || j < 0 || j >= blocs.length) return blocs;
  [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
  return ordre;
}
// Range selon une liste d'identifiants. Ce qui n'y est pas (univers ajouté depuis, bloc caché) suit, sans être perdu.
export const ordonner = (liste, ids) => [...ids.flatMap((id) => liste.find((b) => b.id === id) || []), ...liste.filter((b) => !ids.includes(b.id))];
export const changerTaille = (blocs, id, taille) => blocs.map((b) => (b.id === id && taillesDe(id).includes(taille) ? { ...b, taille } : b));

// Un seul champ : un lien part vers le rangement, avec le reste du texte en note. Sans lien, tout est une note.
export function trier(saisie) {
  const texte = String(saisie || "").trim(), seul = completerLien(texte);
  if (!texte) return { lien: "", note: "" };
  if (seul && !/\s/.test(texte)) return { lien: seul, note: "" };
  const brut = /https?:\/\/[^\s<>"']+/i.exec(texte)?.[0], lien = brut ? extraireLien([brut]) : "";
  return lien ? { lien, note: texte.replace(brut, " ").replace(/[ \t]+/g, " ").trim() } : { lien: "", note: texte };
}

// Le trajet en cours, sinon le prochain. Un trajet prévu mais passé n'est pas montré.
export function prochainTrajet(trajets, aujourdhui) {
  const debut = (t) => t["date:Dates:start"] || "", fin = (t) => (t["date:Dates:end"] || debut(t)).slice(0, 10);
  return trajets.find((t) => t.Statut === "En cours")
    || trajets.filter((t) => ["Prévu", "Réservé"].includes(t.Statut) && fin(t) >= aujourdhui).sort((a, b) => debut(a).localeCompare(debut(b)))[0] || null;
}

// La ligne « En ce moment » : deux éléments au plus, du plus pressé au moins pressé. Un module déjà en widget n'est pas répété.
const lendemain = (jour) => new Date(Date.parse(jour) + 864e5).toISOString().slice(0, 10);
export function enCeMoment({ trajet = null, notes = 0, aujourdhui, widgets = [] }) {
  const debut = (trajet?.["date:Dates:start"] || "").slice(0, 10), soldes = prochainesSoldes(aujourdhui);
  const quand = trajet?.Statut === "En cours" ? "En cours" : !debut ? "" : debut <= aujourdhui ? "Aujourd'hui" : debut === lendemain(aujourdhui) ? "Demain" : "";
  return [
    quand && { id: "carnet", texte: `${quand} : ${trajet.Trajet || "Trajet sans nom"}` },
    soldes && soldes.avant <= 1 && { id: "achats", texte: soldes.titre },
    notes > 0 && { id: "notes", texte: `${notes} note${notes > 1 ? "s" : ""} à classer` },
  ].filter((x) => x && !widgets.includes(x.id)).slice(0, 2);
}

// À réviser : d'abord ce qui n'est pas su. « sauf » évite de remontrer la même fiche.
export function choisirFiche(fiches, sauf = "", hasard = Math.random) {
  const autres = fiches.filter((f) => f.id !== sauf), aRevoir = autres.filter((f) => f.niveau !== "Je sais"), liste = aRevoir.length ? aRevoir : autres.length ? autres : fiches;
  return liste[Math.floor(hasard() * liste.length)] || null;
}
