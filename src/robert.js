// Petit Robert : réunit quatre bases Notion (fiches, citations, astuces, pitchs) dans une seule liste. Aucune fiche n'est supprimée.
import { GENRES, MAX, NIVEAUX, OCCASIONS } from "../public/robert/fiches.js";
import { cheminListe, enMorceaux, enTexte, texteBrut } from "./univers.js";

const sansTirets = (t) => String(t || "").replaceAll("-", "").toLowerCase();
const aujourdhui = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const MAX_LISTE = 1000;

// « niveau » : colonne qui garde le niveau de révision. Dans les pitchs, « Niveau » veut dire autre chose.
export const BASES_ROBERT = [
  { cle: "FICHES_ID", nom: "Petit Robert — Fiches", titre: "Fiche", niveau: "Niveau", revisee: "Révisée le", colonnes: ["Genre", "Texte", "À retenir", "Auteur", "Source", "Thème", "Sous-thème", "Occasion", "Mots-clés"],
    lire: (c) => ({ genre: c.choix("Genre") || "Mot", texte: c.texte("Texte"), plus: c.texte("À retenir"), auteur: c.texte("Auteur"), source: c.texte("Source"), themes: c.liste("Thème"), sous: c.choix("Sous-thème"), occasions: c.liste("Occasion"), cles: c.texte("Mots-clés") }) },
  { cle: "CITATIONS_ID", nom: "Citations", titre: "Citation", niveau: "Révision", colonnes: ["Auteur", "Attribution", "Pourquoi je la garde", "Source", "Thème"],
    lire: (c) => ({ genre: "Citation", auteur: c.texte("Auteur"), plus: c.texte("Pourquoi je la garde"), source: c.lien("Source"), themes: c.liste("Thème"), etat: c.choix("Attribution") && "Auteur : " + c.choix("Attribution").toLowerCase() }) },
  { cle: "ASTUCES_ID", nom: "Astuces et subtilités", titre: "Astuce", niveau: "Révision", colonnes: ["Domaine", "En bref", "Piège à éviter", "Source", "Statut"],
    lire: (c) => ({ genre: "Astuce", texte: c.texte("En bref"), plus: c.texte("Piège à éviter") && "Piège : " + c.texte("Piège à éviter"), source: c.lien("Source"), themes: ["Numérique et informatique"], sous: c.choix("Domaine"), etat: c.choix("Statut") }) },
  { cle: "PITCHS_ID", nom: "Bibliothèque de pitchs", titre: "Titre", niveau: "Révision", colonnes: ["Version courte (mobile)", "Développement (grand écran)", "Mots-clés", "Contexte d'usage", "Univers", "Statut", "Source principale"],
    lire: (c) => ({ genre: "Speech", texte: c.texte("Version courte (mobile)"), plus: c.texte("Développement (grand écran)"), source: c.lien("Source principale"), themes: ["Projets et présentation"], sous: c.liste("Univers")[0] || "", occasions: c.liste("Contexte d'usage"), cles: c.texte("Mots-clés"), etat: c.choix("Statut") }) },
];

export function creerRobert({ notion, Refus }) {
  const toutes = (b) => [b.titre, b.niveau, ...b.colonnes];
  function lire(base, page) {
    const p = page.properties || {}, absente = toutes(base).find((c) => !p[c]);
    if (absente) throw new Refus(502, `Base « ${base.nom} » : la colonne « ${absente} » manque ou a changé de nom.`);
    const colonnes = {
      texte: (c) => texteBrut(p[c].rich_text).trim(),
      choix: (c) => (p[c].select || p[c].status)?.name || "",
      liste: (c) => (p[c].multi_select || [p[c].select]).filter(Boolean).map((x) => x.name),
      lien: (c) => p[c].url || "",
    };
    return { id: page.id, notion: page.url || "", titre: texteBrut(p[base.titre].title).trim() || "Sans titre", niveau: p[base.niveau].select?.name || "", texte: "", plus: "", auteur: "", source: "", themes: [], occasions: [], cles: "", sous: "", etat: "", ...base.lire(colonnes) };
  }

  async function listerBase(env, base) {
    if (!env[base.cle]) throw new Refus(500, `Configuration : il manque ${base.cle} dans Cloudflare.`);
    const fiches = [];
    let suite;
    do {
      const r = await notion(env, cheminListe(env[base.cle], toutes(base)), { page_size: 100, ...(suite && { start_cursor: suite }) });
      fiches.push(...(r.results || []).map((p) => lire(base, p)));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && fiches.length < MAX_LISTE);
    return fiches.filter((f) => f.etat !== "Archivé");
  }

  // Une base en panne ou pas encore connectée ne cache pas les autres : elle est signalée.
  async function lister(env) {
    const lues = await Promise.allSettled(BASES_ROBERT.map((b) => listerBase(env, b)));
    const pannes = lues.filter((l) => l.status === "rejected").map((l) => l.reason), imprevue = pannes.find((e) => !(e instanceof Refus));
    if (imprevue) throw imprevue;
    if (pannes.length === BASES_ROBERT.length) throw pannes[0];
    return { fiches: lues.flatMap((l) => l.value || []), soucis: pannes.map((e) => e.message) };
  }

  // Seules les fiches de ces quatre bases, hors corbeille, sont acceptées.
  async function trouver(env, id) {
    if (typeof id !== "string" || !/^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i.test(id)) throw new Refus(400, "Fiche inconnue.");
    const page = await notion(env, "/pages/" + id), parent = sansTirets(page.parent?.data_source_id);
    const base = !page.in_trash && parent && BASES_ROBERT.find((b) => sansTirets(env[b.cle]) === parent);
    if (!base) throw new Refus(404, "Cette fiche n'est plus dans le Petit Robert.");
    return { page, base };
  }

  // Texte écrit dans la page elle-même : la version longue d'un speech, par exemple.
  async function ouvrir(env, id) {
    const { page } = await trouver(env, id), blocs = [];
    let suite = "", tours = 0;
    do {
      const r = await notion(env, `/blocks/${page.id}/children?` + new URLSearchParams({ page_size: "100", ...(suite && { start_cursor: suite }) }));
      blocs.push(...(r.results || []));
      suite = r.has_more ? r.next_cursor : "";
    } while (suite && ++tours < 5);
    const lisible = (b) => Array.isArray(b[b.type]?.rich_text);
    return { long: blocs.filter(lisible).map((b) => texteBrut(b[b.type].rich_text)).join("\n").trim(), incomplet: Boolean(suite) || blocs.some((b) => b.has_children || (!lisible(b) && b.type !== "divider")) };
  }

  function verifierTexte(valeur, maximum, quoi) {
    const t = typeof valeur === "string" ? valeur.replace(/\r\n?/g, "\n").trim() : "";
    if (t.length > maximum) throw new Refus(400, `${quoi} : ${maximum} caractères au maximum.`);
    return t;
  }

  async function creer(env, corps) {
    if (!GENRES.some(([g]) => g === corps.genre)) throw new Refus(400, "Genre inconnu.");
    if (corps.occasion && !OCCASIONS.includes(corps.occasion)) throw new Refus(400, "Occasion inconnue.");
    const titre = verifierTexte(corps.titre, MAX.titre, "Titre").replace(/\s+/g, " "), texte = verifierTexte(corps.texte, MAX.texte, "Texte"), auteur = verifierTexte(corps.auteur, 200, "Auteur");
    const theme = verifierTexte(corps.theme, MAX.theme, "Thème").replace(/[,\s]+/g, " ").trim(); // Notion refuse la virgule dans un choix
    if (!titre) throw new Refus(400, "Donne un titre à la fiche.");
    const base = BASES_ROBERT.find((b) => b.cle === ({ Citation: "CITATIONS_ID", Speech: "PITCHS_ID" }[corps.genre] || "FICHES_ID"));
    if (!env[base.cle]) throw new Refus(500, `Configuration : il manque ${base.cle} dans Cloudflare.`);
    const occasion = corps.occasion ? [{ name: corps.occasion }] : [], long = { rich_text: enMorceaux(texte) };
    const properties = {
      [base.titre]: { title: enMorceaux(titre) },
      ...(base.cle === "FICHES_ID" && { Genre: { select: { name: corps.genre } }, Texte: long, Auteur: { rich_text: enTexte(auteur) }, Occasion: { multi_select: occasion }, "Ajoutée le": { date: { start: aujourdhui() } }, ...(theme && { "Thème": { select: { name: theme } } }) }),
      // L'auteur d'une citation reste à vérifier : c'est la règle de la base.
      ...(base.cle === "CITATIONS_ID" && { Auteur: { rich_text: enTexte(auteur) }, Attribution: { select: { name: "À vérifier" } }, "Pourquoi je la garde": long, "Thème": { multi_select: theme ? [{ name: theme }] : [] } }),
      ...(base.cle === "PITCHS_ID" && { "Version courte (mobile)": long, "Contexte d'usage": { multi_select: occasion }, Statut: { status: { name: "Brouillon" } } }),
    };
    try { return { fiche: lire(base, await notion(env, "/pages", { parent: { type: "data_source_id", data_source_id: env[base.cle] }, properties })) }; }
    catch (e) {
      if (e.statut === 504) throw new Refus(504, "Notion n'a pas confirmé. Regarde dans tes fiches avant de renvoyer.");
      throw e;
    }
  }

  async function noter(env, corps) {
    if (!NIVEAUX.includes(corps.niveau)) throw new Refus(400, "Niveau inconnu.");
    const { page, base } = await trouver(env, corps.id);
    const properties = { [base.niveau]: { select: { name: corps.niveau } }, ...(base.revisee && { [base.revisee]: { date: { start: aujourdhui() } } }) };
    return { fiche: lire(base, await notion(env, "/pages/" + page.id, { properties }, "PATCH")) };
  }

  return { lister, ouvrir, creer, noter };
}
