// Tableau des projets : réunit trois bases Notion (projets, tâches, étapes). Une seule écriture possible : marquer une tâche faite, ou la remettre à faire.
import { cheminListe, texteBrut } from "./univers.js";

const MAX_LISTE = 1000, MAX_FAITES = 300, MAX_ETAPES = 5, MAX_IMAGE = 8e6;
const FAIT = "Fait", OUVERTS = ["À faire", "En cours", "En attente de validation"], IMAGES = ["image/webp", "image/png", "image/jpeg", "image/avif", "image/gif"];
// Notion donne une date seule ou une date avec heure : dans ce cas, le jour est celui de Paris.
const jourParis = (d) => (!d ? "" : d.length <= 10 ? d : new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d)));
// « 2026-02-31 » ressemble à une date mais n'existe pas : la date relue doit être la même.
const estJour = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const sansTirets = (id) => String(id || "").replaceAll("-", "").toLowerCase();

export const BASES_PROJETS = [
  { cle: "PROJETS_ID", nom: "Fiches de veille — Pépinière", titre: "Projet", colonnes: ["Statut", "On en est ici", "Prochaine action", "Page du projet", "Dernière revue"],
    lire: (c) => ({ statut: c.choix("Statut"), ici: c.texte("On en est ici"), action: c.texte("Prochaine action"), page: c.lien("Page du projet"), revue: c.jour("Dernière revue") }) },
  { cle: "TACHES_ID", nom: "Tâches", titre: "Tâche", colonnes: ["Statut", "Qui", "Priorité", "Échéance", "Projet", "Fait le", "Notes", "Lien"], filtre: { property: "Statut", status: { does_not_equal: FAIT } },
    lire: (c) => ({ statut: c.choix("Statut"), qui: c.choix("Qui"), priorite: c.choix("Priorité"), echeance: c.jour("Échéance"), projets: c.liens("Projet"), fait: c.jour("Fait le"), preuve: Boolean(c.lien("Lien") || c.texte("Notes")) }) },
  { cle: "ETAPES_ID", nom: "Étapes", titre: "Étape", colonnes: ["Date", "État", "Projet"], tri: [{ property: "Date", direction: "descending" }],
    lire: (c) => ({ date: c.jour("Date"), aVenir: c.choix("État") === "À venir", projets: c.liens("Projet") }) },
];
const TACHES = BASES_PROJETS[1];
// Les tâches faites, à part : les dernières modifiées d'abord, pour que l'historique coupe les plus anciennes.
const FAITES = { ...TACHES, nom: "Tâches faites", maximum: MAX_FAITES, filtre: { property: "Statut", status: { equals: FAIT } }, tri: [{ timestamp: "last_edited_time", direction: "descending" }] };
const LECTURES = [...BASES_PROJETS, FAITES];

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
    return { id: page.id, notion: page.url || "", nom: texteBrut(p[base.titre].title).trim() || "Sans nom", ...base.lire(colonnes), ...(base.cle === "PROJETS_ID" && page.cover?.type === "file" && { visuel: page.last_edited_time || "1" }) };
  }

  async function listerBase(env, base) {
    if (!env[base.cle]) throw new Refus(500, `Configuration : il manque ${base.cle} dans Cloudflare.`);
    const lignes = [], maximum = base.maximum || MAX_LISTE;
    let suite;
    do {
      const r = await notion(env, cheminListe(env[base.cle], [base.titre, ...base.colonnes]), { page_size: 100, ...(base.filtre && { filter: base.filtre }), ...(base.tri && { sorts: base.tri }), ...(suite && { start_cursor: suite }) });
      lignes.push(...(r.results || []).map((p) => lire(base, p)));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && lignes.length < maximum);
    return { lignes, coupee: Boolean(suite) };
  }

  // Une base en panne ou pas encore connectée ne cache pas les autres. Elle vaut « null », jamais une liste vide : « rien à faire » serait faux.
  async function lister(env) {
    const lues = await Promise.allSettled(LECTURES.map((b) => listerBase(env, b)));
    const pannes = lues.filter((l) => l.status === "rejected").map((l) => l.reason), imprevue = pannes.find((e) => !(e instanceof Refus));
    if (imprevue) throw imprevue;
    if (pannes.length === LECTURES.length) throw pannes[0];
    const [projets, taches, etapes, faites] = lues.map((l) => l.value?.lignes || null);
    return {
      projets: projets && projets.map(({ revue, ...p }) => {
        const siennes = (etapes || []).filter((e) => e.projets.includes(p.id)).map(({ nom, date, aVenir }) => ({ nom, date, aVenir }));
        const passees = siennes.filter((e) => !e.aVenir).sort((a, b) => b.date.localeCompare(a.date));
        const prevues = siennes.filter((e) => e.aVenir).sort((a, b) => (a.date || "9").localeCompare(b.date || "9"));
        const terminees = (faites || []).filter((t) => t.projets.includes(p.id)).map((t) => t.fait);
        return { ...p, bouge: [passees[0]?.date || "", revue, ...terminees].sort().at(-1), passees: passees.slice(0, MAX_ETAPES), prevues: prevues.slice(0, MAX_ETAPES), nbPassees: passees.length };
      }),
      taches, faites, etapes: etapes && etapes.filter((e) => !e.aVenir).map(({ aVenir, ...e }) => e),
      soucis: [...new Set(pannes.map((e) => e.message)), ...LECTURES.filter((_, i) => lues[i].value?.coupee).map((b) => `Base « ${b.nom} » : seules les ${b.maximum || MAX_LISTE} premières lignes sont affichées.`)],
    };
  }

  // Ouvre une page seulement si elle est bien dans la base attendue : l'appli ne touche à rien d'autre dans Notion.
  async function trouver(env, base, id) {
    if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(sansTirets(id))) throw new Refus(400, "Élément inconnu.");
    if (!env[base.cle]) throw new Refus(500, `Configuration : il manque ${base.cle} dans Cloudflare.`);
    const page = await notion(env, "/pages/" + sansTirets(id));
    if (page.in_trash || sansTirets(page.parent?.data_source_id) !== sansTirets(env[base.cle])) throw new Refus(404, `Cet élément n'est plus dans la base « ${base.nom} ».`);
    return page;
  }

  // Le statut et la date changent ensemble. Si la tâche est déjà dans l'état demandé, rien n'est écrit : la date d'origine reste.
  async function marquer(env, corps) {
    if (typeof corps.fait !== "boolean") throw new Refus(400, "Dis si la tâche est faite ou non.");
    if (corps.statut !== undefined && !OUVERTS.includes(corps.statut)) throw new Refus(400, "Statut inconnu.");
    // « le » sert à annuler une correction : la tâche retrouve sa date d'origine, ou aucune si elle n'en avait pas.
    if (corps.le !== undefined && corps.le !== null && (!estJour(corps.le) || corps.le > jourParis(new Date().toISOString()))) throw new Refus(400, "Date refusée.");
    const page = await trouver(env, TACHES, corps.id), tache = lire(TACHES, page);
    if ((tache.statut === FAIT) === corps.fait) return { tache };
    const jour = corps.le === undefined ? jourParis(new Date().toISOString()) : corps.le;
    const properties = { Statut: { status: { name: corps.fait ? FAIT : corps.statut || OUVERTS[0] } }, "Fait le": { date: corps.fait && jour ? { start: jour } : null } };
    return { tache: lire(TACHES, await notion(env, "/pages/" + page.id, { properties }, "PATCH")) };
  }

  // Le visuel d'un projet est la couverture de sa fiche. L'adresse donnée par Notion expire : La Gare relit l'image à chaque fois et la garde un jour sur l'appareil.
  // Seulement une image déposée dans Notion : un lien vers un autre site n'est jamais ouvert, et une redirection non plus.
  async function visuel(env, id) {
    const { cover } = await trouver(env, BASES_PROJETS[0], id), adresse = (cover?.type === "file" && cover.file?.url) || "";
    if (!adresse.startsWith("https://")) throw new Refus(404, "Pas encore de visuel.");
    let r;
    try { r = await fetch(adresse, { redirect: "manual", signal: AbortSignal.timeout(15000) }); } catch { throw new Refus(504, "Le visuel ne répond pas."); }
    const type = (r.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (!r.ok || !IMAGES.includes(type) || Number(r.headers.get("Content-Length")) > MAX_IMAGE) throw new Refus(502, "Visuel illisible.");
    const morceaux = []; let taille = 0;
    try {
      for await (const m of r.body || []) { taille += m.byteLength; if (taille > MAX_IMAGE) break; morceaux.push(m); } // la taille annoncée peut manquer : on compte
    } catch { throw new Refus(504, "Le visuel ne répond pas."); }
    if (!taille || taille > MAX_IMAGE) throw new Refus(502, "Visuel illisible.");
    return new Response(new Blob(morceaux), { headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
  }
  return { lister, marquer, visuel };
}
