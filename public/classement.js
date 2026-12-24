// Classement et recherche de la Bibliothèque : calculs seuls, sans page ni réseau.
import { cleNom } from "./partage.js";

export const SANS = "sans"; // vidéos qui n'appartiennent à aucun univers
export const GENERAL = "";  // l'univers seul, sans sous-branche

// Les anciennes fiches portent souvent la sous-branche sans le nom de l'univers : l'un des deux suffit.
export function branchesDe(fiche, univers) {
  const etiquettes = univers.playlist ? fiche.playlists : fiche.domaines;
  const branches = univers.branches.filter((b) => etiquettes.includes(b));
  if (branches.length) return branches;
  return univers.id === SANS || fiche.domaines.includes(univers.nom) ? [GENERAL] : null;
}

// Regroupe les vidéos sans univers par leurs anciennes étiquettes (« Autre », « Musique »…).
export const universSans = (fiches) => ({ id: SANS, nom: "Sans univers", playlist: false, branches: [...new Set(fiches.flatMap((f) => f.domaines))] });

export function fichesDe(fiches, liste, id) {
  if (id === SANS) return fiches.filter((f) => liste.every((u) => !branchesDe(f, u)));
  const univers = liste.find((u) => u.id === id);
  return univers ? fiches.filter((f) => branchesDe(f, univers)) : [];
}

export function stations(fiches, univers) {
  const de = (nom) => ({ nom, fiches: fiches.filter((f) => branchesDe(f, univers)?.includes(nom)) });
  const general = de(GENERAL);
  return [...univers.branches.map(de), ...(general.fiches.length ? [general] : [])];
}

// Le texte nettoyé est gardé : la recherche reste immédiate à chaque lettre.
const nettoyes = new WeakMap();
function texteDe(f) {
  if (!nettoyes.has(f)) nettoyes.set(f, cleNom([f.titre, f.chaine, f.resume, f.notes].join(" ")));
  return nettoyes.get(f);
}
export function chercher(fiches, texte) {
  const mots = cleNom(texte).split(" ").filter(Boolean);
  return mots.length ? fiches.filter((f) => mots.every((m) => texteDe(f).includes(m))) : fiches;
}
