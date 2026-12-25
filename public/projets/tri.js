// Tableau des projets : ce qui attend David, retards et groupes. Calculs seuls, sans page ni réseau.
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

// Dans chaque groupe, le projet qui a bougé en dernier est en tête. Un statut inconnu reste visible.
export function ranger(projets) {
  const connus = GROUPES.flatMap(([, statuts]) => statuts), recents = [...projets].sort((a, b) => b.bouge.localeCompare(a.bouge) || a.nom.localeCompare(b.nom, "fr"));
  return [...GROUPES.map(([nom, statuts]) => [nom, recents.filter((p) => statuts.includes(p.statut))]), ["Autres", recents.filter((p) => !connus.includes(p.statut))]].filter(([, l]) => l.length);
}
export const actifs = (projets) => ranger(projets).find(([nom]) => nom === "Actifs")?.[1] || [];
