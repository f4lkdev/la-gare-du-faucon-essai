// Tableau des projets : ce qui attend David, urgence, groupes et historique. Calculs seuls, sans page ni réseau.
export const GROUPES = [["Actifs", ["🛠️ Développement", "🎁 Vitrine", "💰 Économique"]], ["À l'étude", ["🔎 Étude"]], ["Idées", ["💡 Idée"]], ["Gelés", ["🧊 Gelé"]]];
export const nomStatut = (s) => s.replace(/^[^\p{L}]+/u, "");
export const compter = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

// Les dates sont au format AAAA-MM-JJ, à l'heure de Paris : elles se comparent comme du texte.
export const aujourdhui = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const enRetard = (t, jour) => Boolean(t.echeance) && t.echeance < jour;

const RANGS = ["🔴 Urgent", "🟠 Normal", "", "⚪ Plus tard"];
const rang = (t) => (RANGS.includes(t.priorite) ? RANGS.indexOf(t.priorite) : 2);
// Retards d'abord, du plus ancien au plus récent, puis la priorité, puis l'échéance la plus proche.
export const trierTaches = (taches, jour) => [...taches].sort((a, b) =>
  enRetard(b, jour) - enRetard(a, jour) || (enRetard(a, jour) ? a.echeance.localeCompare(b.echeance) : 0)
  || rang(a) - rang(b) || (a.echeance || "9").localeCompare(b.echeance || "9") || a.nom.localeCompare(b.nom, "fr"));

// Une tâche sans personne indiquée attend David : mieux vaut la montrer que l'oublier.
const POUR_DAVID = ["", "David", "David puis IA"];
export function attendDavid(taches, jour) {
  const siennes = trierTaches(taches.filter((t) => POUR_DAVID.includes(t.qui) || t.statut === "En attente de validation"), jour);
  const plusTard = (t) => t.priorite === "⚪ Plus tard" && !enRetard(t, jour);
  return { maintenant: siennes.filter((t) => !plusTard(t)), plusTard: siennes.filter(plusTard), retards: siennes.filter((t) => enRetard(t, jour)).length };
}

// Ce que David attend d'une IA ou de quelqu'un d'autre.
export const attendAutres = (taches, jour) => trierTaches(taches.filter((t) => !POUR_DAVID.includes(t.qui) && t.statut !== "En attente de validation"), jour);

// Repères d'urgence, du plus pressé au plus tranquille. La couleur est toujours doublée d'un mot.
export const NIVEAUX = [["retard", "En retard"], ["urgent", "Urgent"], ["semaine", "Sous 7 jours"], ["normal", "Tranquille"], ["tard", "Plus tard"]];
export const plusJours = (jour, n) => new Date(Date.parse(jour) + n * 864e5).toISOString().slice(0, 10);
export function niveau(t, jour) {
  if (enRetard(t, jour)) return "retard";
  if (t.priorite === "🔴 Urgent") return "urgent";
  if (t.echeance && t.echeance <= plusJours(jour, 7)) return "semaine";
  return t.priorite === "⚪ Plus tard" ? "tard" : "normal";
}
export const compterNiveaux = (taches, jour) => NIVEAUX.map(([cle, nom]) => ({ cle, nom, nombre: taches.filter((t) => niveau(t, jour) === cle).length })).filter((n) => n.nombre);
// Un projet prend la couleur de sa tâche ouverte la plus pressée.
export const niveauProjet = (taches, jour) => compterNiveaux(taches, jour)[0]?.cle || "";
export const endormi = (p, jour) => !p.bouge || p.bouge < plusJours(jour, -30);

// Tâches faites et étapes passées, de la plus récente à la plus ancienne. Sans date connue, elles vont à la fin : rien n'est deviné.
export const journal = (faites, etapes) => [...(faites || []).map((t) => ({ genre: "tache", date: t.fait, ...t })), ...(etapes || []).map((e) => ({ genre: "etape", ...e }))].sort((a, b) => b.date.localeCompare(a.date) || a.nom.localeCompare(b.nom, "fr"));
export const parJour = (entrees) => [...new Set(entrees.map((e) => e.date))].map((jour) => [jour, entrees.filter((e) => e.date === jour)]);
// À vérifier : une tâche marquée faite sans date, ou sans lien ni note qui le montre.
export const aVerifier = (e) => e.genre === "tache" && (!e.date || !e.preuve);

// Dans chaque groupe, le projet qui a bougé en dernier est en tête. Un statut inconnu reste visible.
export function ranger(projets) {
  const connus = GROUPES.flatMap(([, statuts]) => statuts), recents = [...projets].sort((a, b) => b.bouge.localeCompare(a.bouge) || a.nom.localeCompare(b.nom, "fr"));
  return [...GROUPES.map(([nom, statuts]) => [nom, recents.filter((p) => statuts.includes(p.statut))]), ["Autres", recents.filter((p) => !connus.includes(p.statut))]].filter(([, l]) => l.length);
}
export const actifs = (projets) => ranger(projets).find(([nom]) => nom === "Actifs")?.[1] || [];
