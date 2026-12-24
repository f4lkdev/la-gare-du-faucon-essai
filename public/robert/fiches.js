// Petit Robert : genres, rangements, recherche, ordre de révision et texte exporté. Sans écran ni réseau, partagé avec le serveur.
export const GENRES = [["Mot", "Mots et définitions"], ["Citation", "Citations"], ["Poème", "Poèmes"], ["Référence littéraire", "Références littéraires"], ["Speech", "Speeches"], ["Astuce", "Astuces"], ["Méthode", "Méthodes"]];
export const OCCASIONS = ["Entretien", "Rendez-vous pro", "Présentation", "Pitch commercial", "Accompagnement"];
export const NIVEAUX = ["À revoir", "Presque", "Je sais"];
export const VUES = [["genre", "Genre"], ["theme", "Thème"], ["occasion", "Occasion"], ["niveau", "Niveau"]];
export const MAX = { titre: 1000, texte: 10000, theme: 60 };

const uniques = (l) => [...new Set(l)];
const alphabet = (a, b) => a.localeCompare(b, "fr");
export const parTitre = (l) => [...l].sort((a, b) => alphabet(a.titre, b.titre));
export const themes = (fiches) => uniques(fiches.flatMap((f) => f.themes)).sort(alphabet);
export const occasions = (fiches) => uniques([...OCCASIONS, ...fiches.flatMap((f) => f.occasions)]);

// Chaque rangement rend une liste de groupes [nom, fiches]. Une fiche sans thème ou jamais révisée reste visible.
export function ranger(fiches, vue) {
  const l = parTitre(fiches);
  if (vue === "theme") {
    const sans = l.filter((f) => !f.themes.length);
    return [...themes(l).map((t) => [t, l.filter((f) => f.themes.includes(t))]), ...(sans.length ? [["Sans thème", sans]] : [])];
  }
  if (vue === "occasion") return occasions(l).map((o) => [o, l.filter((f) => f.occasions.includes(o))]);
  if (vue === "niveau") return [...NIVEAUX.map((n) => [n, l.filter((f) => f.niveau === n)]), ["Jamais révisées", l.filter((f) => !NIVEAUX.includes(f.niveau))]];
  const autres = l.filter((f) => !GENRES.some(([g]) => g === f.genre));
  return [...GENRES.map(([g, nom]) => [nom, l.filter((f) => f.genre === g)]), ...(autres.length ? [["Autres", autres]] : [])];
}

const simple = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'").replace(/œ/gi, "oe").replace(/æ/gi, "ae").toLowerCase();
export function chercher(fiches, demande) {
  const mots = simple(demande).split(/\s+/).filter(Boolean);
  return parTitre(fiches.filter((f) => {
    const tout = simple([f.genre, f.titre, f.texte, f.plus, f.auteur, f.cles, f.sous, ...f.themes, ...f.occasions].join(" "));
    return mots.every((m) => tout.includes(m));
  }));
}

// Les moins sues d'abord ; à niveau égal, l'ordre reçu est gardé.
const rang = (f) => ({ Presque: 1, "Je sais": 2 })[f.niveau] || 0;
export const pourReviser = (fiches) => [...fiches].sort((a, b) => rang(a) - rang(b));
export function melanger(liste, hasard = Math.random) {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(hasard() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}

export const enTexteSimple = (f) => [f.titre, f.auteur, f.texte, f.plus, f.cles && "Mots-clés : " + f.cles].filter(Boolean).join("\n");
export const exporter = (fiches) => fiches.map(enTexteSimple).join("\n\n");
