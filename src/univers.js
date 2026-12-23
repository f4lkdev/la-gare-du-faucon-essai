// Univers et sous-branches : lus et modifiés dans la base Notion « Univers ».
import { cleNom } from "../public/partage.js";
import { ICONES } from "../public/modeles.js";

const MAX_UNIVERS = 30, MAX_BRANCHES = 40, LOT = 25;
const PAUSE = 700; // ms entre deux groupes de 3 : Notion accepte environ 3 demandes par seconde
const attendre = (ms) => new Promise((fini) => setTimeout(fini, ms));

export const texteBrut = (morceaux) => (morceaux || []).map((m) => m.plain_text || "").join("");
export const enTexte = (t) => (t ? [{ type: "text", text: { content: t } }] : []);

// Depuis la version 2026-12-01 de Notion, une liste ne contient que le titre, sauf si on demande les autres colonnes.
export const cheminListe = (base, colonnes) => `/data_sources/${base}/query?` + new URLSearchParams(colonnes.map((c) => ["filter_properties", c]));
const COLONNES = ["Nom", "Icône", "Ordre", "Rôle", "Sous-branches"];

// Notion limite chaque morceau à 2 000 caractères.
export function enMorceaux(texte) {
  const lettres = Array.from(texte), morceaux = [];
  for (let i = 0; i < lettres.length; i += 900) morceaux.push(lettres.slice(i, i + 900).join(""));
  return morceaux.flatMap(enTexte);
}

export function creerGestionUnivers({ notion, Refus }) {
  const lire = (page) => {
    // Une colonne absente n'est pas une colonne vide : mieux vaut s'arrêter que d'afficher des univers incomplets.
    if (COLONNES.some((c) => !page.properties?.[c])) throw new Refus(502, "La base Univers est incomplète : une colonne manque ou a changé de nom.");
    return {
      id: page.id,
      nom: texteBrut(page.properties?.Nom?.title).trim(),
      icone: texteBrut(page.properties?.["Icône"]?.rich_text).trim() || ICONES[0],
      ordre: page.properties?.Ordre?.number ?? 999,
      playlist: page.properties?.["Rôle"]?.select?.name === "Playlist",
      branches: [...new Set(texteBrut(page.properties?.["Sous-branches"]?.rich_text).split("\n").map((b) => b.trim()).filter(Boolean))],
    };
  };
  const public_ = ({ id, nom, icone, branches, playlist }) => ({ id, nom, icone, branches, playlist });

  function verifierNom(valeur) {
    const nom = typeof valeur === "string" ? valeur.replace(/,/g, " ").replace(/\s+/g, " ").trim() : "";
    if (!nom || nom.length > 60) throw new Refus(400, "Donne un nom de 1 à 60 caractères.");
    if (cleNom(nom) === "general") throw new Refus(400, "« Général » est déjà proposé dans chaque univers.");
    return nom;
  }
  const verifierIcone = (icone) => { if (!ICONES.includes(icone)) throw new Refus(400, "Icône inconnue."); return icone; };
  function verifierId(id) {
    if (typeof id !== "string" || !/^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i.test(id)) throw new Refus(400, "Univers inconnu.");
    return id;
  }

  async function lister(env) {
    const lignes = [];
    let suite;
    do {
      const r = await notion(env, cheminListe(env.UNIVERS_ID, COLONNES), { sorts: [{ property: "Ordre", direction: "ascending" }], page_size: 100, ...(suite && { start_cursor: suite }) });
      lignes.push(...(r.results || []));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && lignes.length < 500);
    return lignes.map(lire).filter((u) => u.nom).sort((a, b) => a.ordre - b.ordre);
  }

  // Lecture directe : une recherche Notion peut avoir quelques secondes de retard.
  async function trouver(env, id, corbeille = false) {
    const page = await notion(env, "/pages/" + verifierId(id));
    const sansTirets = (t) => String(t || "").replaceAll("-", "").toLowerCase();
    if ((page.in_trash && !corbeille) || sansTirets(page.parent?.data_source_id) !== sansTirets(env.UNIVERS_ID)) throw new Refus(404, "Cet univers n'existe plus. Rouvre La Gare.");
    return lire(page);
  }

  // Un nom ne sert qu'une fois par colonne : un renommage ne touche ainsi que les bonnes fiches.
  function verifierLibre(liste, nom, colonne, ignore) {
    const cle = cleNom(nom);
    for (const u of liste) {
      const pris = colonne === "Playlist" ? (u.playlist ? u.branches : []) : [u.nom, ...(u.playlist ? [] : u.branches)];
      if (pris.some((n) => n !== ignore && cleNom(n) === cle)) throw new Refus(409, `« ${nom} » existe déjà dans « ${u.nom} ».`);
    }
  }

  const enregistrer = (env, id, properties) => notion(env, "/pages/" + id, { properties }, "PATCH");
  const colonneBranches = (branches) => ({ "Sous-branches": { rich_text: enMorceaux(branches.join("\n")) } });

  // Par groupes de 3. En cas d'échec, le groupe en cours se termine avant de signaler l'erreur.
  async function parGroupes(liste, action) {
    for (let i = 0; i < liste.length; i += 3) {
      if (i) await attendre(PAUSE);
      const resultats = await Promise.allSettled(liste.slice(i, i + 3).map(action));
      const echec = resultats.find((r) => r.status === "rejected");
      if (echec) throw echec.reason;
    }
  }

  // Notion ne sait pas renommer une étiquette : on la remplace sur chaque fiche, par lots.
  async function remplacerDansSources(env, colonne, ancien, nouveau) {
    const { results, has_more } = await notion(env, cheminListe(env.SOURCES_ID, [colonne]), { filter: { property: colonne, multi_select: { contains: ancien } }, page_size: LOT });
    if ((results || []).some((p) => !p.properties?.[colonne])) throw new Refus(502, `La colonne ${colonne} de Sources est introuvable. Rien n'a été renommé.`);
    const fiches = (results || []).filter((p) => p.properties?.[colonne]?.multi_select?.some((o) => o.name === ancien));
    await parGroupes(fiches, async (p) => {
      const noms = [...new Set(p.properties[colonne].multi_select.map((o) => (o.name === ancien ? nouveau : o.name)))];
      const apres = await enregistrer(env, p.id, { [colonne]: { multi_select: noms.map((name) => ({ name })) } });
      // Notion peut confondre deux noms très proches et garder l'ancien : on s'arrête au lieu de croire que c'est fait.
      if (apres.properties?.[colonne]?.multi_select?.some((o) => o.name === ancien)) throw new Refus(409, "Notion confond ces deux noms. Choisis un nom plus différent.");
    });
    return { faites: fiches.length, reste: Boolean(has_more) };
  }

  async function creer(env, corps) {
    const nom = verifierNom(corps.nom), icone = verifierIcone(corps.icone);
    if (corps.branches !== undefined && (!Array.isArray(corps.branches) || corps.branches.length > MAX_BRANCHES)) throw new Refus(400, "Trop de sous-branches.");
    const liste = await lister(env);
    if (liste.length >= MAX_UNIVERS) throw new Refus(400, `La Gare accepte ${MAX_UNIVERS} univers au maximum.`);
    verifierLibre(liste, nom, "Domaine");
    // Un modèle peut contenir un nom déjà pris ailleurs : on le laisse de côté au lieu de tout refuser.
    const branches = [];
    for (const brute of corps.branches || []) {
      const b = verifierNom(brute);
      try { verifierLibre([...liste, { nom, branches, playlist: false }], b, "Domaine"); branches.push(b); } catch (e) { if (!(e instanceof Refus)) throw e; }
    }
    const page = await notion(env, "/pages", {
      parent: { type: "data_source_id", data_source_id: env.UNIVERS_ID },
      properties: {
        Nom: { title: enTexte(nom) }, "Icône": { rich_text: enTexte(icone) },
        Ordre: { number: Math.max(0, ...liste.map((u) => (u.ordre === 999 ? 0 : u.ordre))) + 1 },
        ...colonneBranches(branches),
      },
    });
    return { univers: { id: page.id, nom, icone, branches, playlist: false } };
  }

  async function ordonner(env, ids) {
    const liste = await lister(env);
    if (!Array.isArray(ids) || ids.length !== liste.length || new Set(ids).size !== ids.length || !ids.every((id) => liste.some((u) => u.id === id))) {
      throw new Refus(409, "La liste a changé. Rouvre La Gare puis recommence.");
    }
    const aChanger = ids.map((id, i) => ({ id, ordre: i + 1 })).filter(({ id, ordre }) => liste.find((u) => u.id === id).ordre !== ordre);
    await parGroupes(aChanger, ({ id, ordre }) => enregistrer(env, id, { Ordre: { number: ordre } }));
    return { ok: true };
  }

  // Sort un univers de la corbeille Notion, si ses noms n'ont pas été repris entre-temps.
  async function restaurer(env, id) {
    const u = await trouver(env, id, true), autres = (await lister(env)).filter((x) => x.id !== u.id);
    if (autres.length >= MAX_UNIVERS) throw new Refus(400, `La Gare accepte ${MAX_UNIVERS} univers au maximum.`);
    verifierLibre(autres, u.nom, "Domaine");
    for (const b of u.branches) verifierLibre(autres, b, u.playlist ? "Playlist" : "Domaine");
    await notion(env, "/pages/" + u.id, { in_trash: false }, "PATCH");
    return { univers: public_(u) };
  }

  async function modifier(env, corps) {
    if (corps.action === "ordonner") return ordonner(env, corps.ids);
    if (corps.action === "restaurer") return restaurer(env, corps.id);
    const u = await trouver(env, corps.id);
    const colonne = u.playlist ? "Playlist" : "Domaine";
    const connue = (b) => { if (!u.branches.includes(b)) throw new Refus(404, "Cette sous-branche n'existe plus. Rouvre La Gare."); return b; };
    // La version lue directement remplace celle de la liste, qui peut être en retard.
    const autres = async () => [...(await lister(env)).filter((x) => x.id !== u.id), u];
    const renommage = async (col, ancien, nouveau) => {
      if (ancien.toLowerCase() === nouveau.toLowerCase()) throw new Refus(400, "Notion ne distingue pas les majuscules : choisis un nom différent.");
      verifierLibre(await autres(), nouveau, col, ancien);
      return remplacerDansSources(env, col, ancien, nouveau);
    };

    switch (corps.action) {
      case "ajouter-branche": {
        const b = verifierNom(corps.nom);
        if (u.branches.length >= MAX_BRANCHES) throw new Refus(400, `${MAX_BRANCHES} sous-branches au maximum.`);
        verifierLibre(await autres(), b, colonne);
        // « position » sert à remettre une sous-branche à sa place.
        const place = Number.isInteger(corps.position) && corps.position >= 0 ? corps.position : u.branches.length;
        u.branches.splice(place, 0, b);
        await enregistrer(env, u.id, colonneBranches(u.branches));
        break;
      }
      case "retirer-branche": {
        const b = connue(corps.branche);
        u.branches = u.branches.filter((x) => x !== b);
        await enregistrer(env, u.id, colonneBranches(u.branches));
        break;
      }
      case "renommer-branche": {
        const ancien = connue(corps.branche), nouveau = verifierNom(corps.nom);
        const avancee = await renommage(colonne, ancien, nouveau);
        if (avancee.reste) return avancee; // la page redemande jusqu'à la dernière fiche
        u.branches = u.branches.map((x) => (x === ancien ? nouveau : x));
        await enregistrer(env, u.id, colonneBranches(u.branches));
        return { ...avancee, univers: public_(u) };
      }
      case "renommer": {
        const nouveau = verifierNom(corps.nom);
        const avancee = await renommage("Domaine", u.nom, nouveau);
        if (avancee.reste) return avancee;
        u.nom = nouveau;
        await enregistrer(env, u.id, { Nom: { title: enTexte(nouveau) } });
        return { ...avancee, univers: public_(u) };
      }
      case "icone": {
        u.icone = verifierIcone(corps.icone);
        await enregistrer(env, u.id, { "Icône": { rich_text: enTexte(u.icone) } });
        break;
      }
      case "supprimer":
        // Mise à la corbeille Notion, donc récupérable. Les fiches de Sources ne changent pas.
        await notion(env, "/pages/" + u.id, { in_trash: true }, "PATCH");
        return { supprime: true };
      default: throw new Refus(400, "Action inconnue.");
    }
    return { univers: public_(u) };
  }

  // Transforme les choix de la page en étiquettes pour Sources.
  async function classer(env, choix) {
    // Liste vide : la source est gardée sans classement.
    if (!Array.isArray(choix)) throw new Refus(400, "Choix des univers illisible.");
    if (choix.length > 10 || new Set(choix.map((c) => c?.id)).size !== choix.length) throw new Refus(400, "Trop d'univers sélectionnés.");
    const domaines = [], playlists = [];
    const univers = await Promise.all(choix.map((c) => trouver(env, c?.id)));
    univers.forEach((u, i) => {
      const branches = choix[i].branches;
      if (!Array.isArray(branches) || branches.some((b) => !u.branches.includes(b))) throw new Refus(409, `Les sous-branches de « ${u.nom} » ont changé. Rouvre La Gare.`);
      domaines.push(u.nom);
      (u.playlist ? playlists : domaines).push(...branches);
    });
    return { domaines: [...new Set(domaines)], playlists: [...new Set(playlists)] };
  }

  return { lister: async (env) => (await lister(env)).map(public_), creer, modifier, classer };
}
