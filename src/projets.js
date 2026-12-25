// Tableau des projets : réunit trois bases Notion (projets, tâches, étapes). Lecture seule : rien n'est modifié dans Notion.
import { cheminListe, texteBrut } from "./univers.js";

const MAX_LISTE = 1000, MAX_ETAPES = 5;
// Notion donne une date seule ou une date avec heure : dans ce cas, le jour est celui de Paris.
const jourParis = (d) => (!d ? "" : d.length <= 10 ? d : new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d)));

export const BASES_PROJETS = [
  { cle: "PROJETS_ID", nom: "Fiches de veille — Pépinière", titre: "Projet", colonnes: ["Statut", "On en est ici", "Prochaine action", "Page du projet", "Dernière revue"],
    lire: (c) => ({ statut: c.choix("Statut"), ici: c.texte("On en est ici"), action: c.texte("Prochaine action"), page: c.lien("Page du projet"), revue: c.jour("Dernière revue") }) },
  { cle: "TACHES_ID", nom: "Tâches", titre: "Tâche", colonnes: ["Statut", "Qui", "Priorité", "Échéance", "Projet"], filtre: { property: "Statut", status: { does_not_equal: "Fait" } },
    lire: (c) => ({ statut: c.choix("Statut"), qui: c.choix("Qui"), priorite: c.choix("Priorité"), echeance: c.jour("Échéance"), projets: c.liens("Projet") }) },
  { cle: "ETAPES_ID", nom: "Étapes", titre: "Étape", colonnes: ["Date", "État", "Projet"], tri: [{ property: "Date", direction: "descending" }],
    lire: (c) => ({ date: c.jour("Date"), aVenir: c.choix("État") === "À venir", projets: c.liens("Projet") }) },
];

export function creerProjets({ notion, Refus }) {
  function lire(base, page) {
    const p = page.properties || {}, absente = [base.titre, ...base.colonnes].find((c) => !p[c]);
    if (absente) throw new Refus(502, `Base « ${base.nom} » : la colonne « ${absente} » manque ou a changé de nom.`);
    const colonnes = {
      texte: (c) => texteBrut(p[c].rich_text).trim(),
      choix: (c) => (p[c].select || p[c].status)?.name || "",
      jour: (c) => jourParis(p[c].date?.start),
      lien: (c) => p[c].url || "",
      liens: (c) => (p[c].relation || []).map((r) => r.id),
    };
    return { id: page.id, notion: page.url || "", nom: texteBrut(p[base.titre].title).trim() || "Sans nom", ...base.lire(colonnes) };
  }

  async function listerBase(env, base) {
    if (!env[base.cle]) throw new Refus(500, `Configuration : il manque ${base.cle} dans Cloudflare.`);
    const lignes = [];
    let suite;
    do {
      const r = await notion(env, cheminListe(env[base.cle], [base.titre, ...base.colonnes]), { page_size: 100, ...(base.filtre && { filter: base.filtre }), ...(base.tri && { sorts: base.tri }), ...(suite && { start_cursor: suite }) });
      lignes.push(...(r.results || []).map((p) => lire(base, p)));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && lignes.length < MAX_LISTE);
    return { lignes, coupee: Boolean(suite) };
  }

  // Une base en panne ou pas encore connectée ne cache pas les autres. Elle vaut « null », jamais une liste vide : « rien à faire » serait faux.
  async function lister(env) {
    const lues = await Promise.allSettled(BASES_PROJETS.map((b) => listerBase(env, b)));
    const pannes = lues.filter((l) => l.status === "rejected").map((l) => l.reason), imprevue = pannes.find((e) => !(e instanceof Refus));
    if (imprevue) throw imprevue;
    if (pannes.length === BASES_PROJETS.length) throw pannes[0];
    const [projets, taches, etapes] = lues.map((l) => l.value?.lignes || null);
    return {
      projets: projets && projets.map(({ revue, ...p }) => {
        const siennes = (etapes || []).filter((e) => e.projets.includes(p.id)).map(({ nom, date, aVenir }) => ({ nom, date, aVenir }));
        const passees = siennes.filter((e) => !e.aVenir).sort((a, b) => b.date.localeCompare(a.date));
        const prevues = siennes.filter((e) => e.aVenir).sort((a, b) => (a.date || "9").localeCompare(b.date || "9"));
        return { ...p, bouge: [passees[0]?.date || "", revue].sort().at(-1), passees: passees.slice(0, MAX_ETAPES), prevues: prevues.slice(0, MAX_ETAPES), nbPassees: passees.length };
      }),
      taches, soucis: [...pannes.map((e) => e.message), ...BASES_PROJETS.filter((_, i) => lues[i].value?.coupee).map((b) => `Base « ${b.nom} » : seules les ${MAX_LISTE} premières lignes sont affichées.`)],
    };
  }
  return { lister };
}
