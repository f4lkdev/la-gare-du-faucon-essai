// Texte d'une note rapide : titre, corps et liens. Utilisé par la page et par le serveur.
import { nettoyer } from "../partage.js";

export const MAX_NOTE = 10000;
const MAX_TITRE = 150;

// Une note courte tient dans le titre Notion. Une note longue garde son début en titre et son texte entier dans la page.
export function decouper(texte) {
  const propre = texte.trim(), premiere = propre.split("\n")[0].trimEnd(), lettres = Array.from(premiere);
  if (premiere === propre && lettres.length <= MAX_TITRE) return { titre: propre, corps: "" };
  return { titre: (lettres.length <= MAX_TITRE ? premiere : lettres.slice(0, MAX_TITRE - 1).join("").trimEnd()) + "…", corps: propre };
}

// L'inverse. Une note écrite dans Notion peut avoir un titre qui n'est pas repris dans la page : il est gardé.
export function recomposer(titre, corps) {
  if (!corps.trim()) return titre.trim();
  return corps.startsWith(titre.trim().replace(/…$/, "")) ? corps.trim() : (titre.trim() + "\n" + corps).trim();
}

// Découpe un texte pour rendre ses liens cliquables, avec ou sans « https:// ».
export function segments(texte) {
  const liste = [];
  let fin = 0;
  for (const m of texte.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi)) {
    const brut = nettoyer(m[0]);
    let lien;
    try { lien = new URL(/^www\./i.test(brut) ? "https://" + brut : brut).href; } catch { continue; }
    if (m.index > fin) liste.push({ texte: texte.slice(fin, m.index) });
    liste.push({ texte: brut, lien });
    fin = m.index + brut.length;
  }
  if (fin < texte.length) liste.push({ texte: texte.slice(fin) });
  return liste;
}
