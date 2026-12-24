// Bibliothèque : lit les fiches de Sources par paquets et gère les notes. Seules celles de David peuvent être modifiées ou supprimées.
import { identifier } from "../public/partage.js";
import { cheminListe, enMorceaux, enTexte, texteBrut } from "./univers.js";

const PAQUET = 100, MAX_NOTE = 10000, MAX_COPIE = 20000;
const COLONNES = ["Titre", "URL", "Statut", "Plateforme", "ID source", "Chaîne / auteur", "Résumé", "Domaine", "Étiquettes", "Playlist"];
const TITRE_NOTE = /^📝 Note de (.+?) \((.+)\)$/;
// Une note modifiée dans Notion peut contenir des listes ou des citations. Tout autre bloc marque sa fin.
const PUCES = ["bulleted_list_item", "numbered_list_item", "to_do"], DANS_NOTE = ["paragraph", "quote", ...PUCES];
const sansTirets = (t) => String(t || "").replaceAll("-", "").toLowerCase();
const heure = () => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }).format(Date.now());

export const blocsNote = (qui, date, texte) => [
  { type: "heading_3", heading_3: { rich_text: enTexte(`📝 Note de ${qui} (${date})`) } },
  { type: "paragraph", paragraph: { rich_text: enMorceaux(texte) } },
];

export function creerBibliotheque({ notion, Refus }) {
  function enFiche(page) {
    const p = page.properties || {};
    if (COLONNES.some((c) => !p[c])) throw new Refus(502, "La base Sources est incomplète : une colonne manque ou a changé de nom.");
    const noms = (c) => (p[c].multi_select || []).map((o) => o.name);
    const lien = /^https?:\/\//i.test(p.URL.url || "") ? p.URL.url : "", source = texteBrut(p["ID source"].rich_text).trim();
    const plateforme = p.Plateforme.select?.name || identifier(lien).plateforme;
    const video = plateforme !== "YouTube" ? "" : /^[\w-]{11}$/.test(source) ? source : identifier(lien).video;
    return {
      id: page.id, titre: texteBrut(p.Titre.title) || "Sans titre", lien, notion: page.url, plateforme, video,
      chaine: texteBrut(p["Chaîne / auteur"].rich_text), resume: texteBrut(p["Résumé"].rich_text), notes: texteBrut(p.Notes?.rich_text),
      domaines: noms("Domaine"), playlists: noms("Playlist"), intentions: noms("Étiquettes"), ajout: page.created_time,
    };
  }

  async function lister(env, suite) {
    if (suite && !/^[\x21-\x7e]{1,500}$/.test(suite)) throw new Refus(400, "Suite de la liste illisible.");
    const demander = (colonnes) => notion(env, cheminListe(env.SOURCES_ID, colonnes), { sorts: [{ timestamp: "created_time", direction: "descending" }], page_size: PAQUET, ...(suite && { start_cursor: suite }) });
    let r;
    try { r = await demander([...COLONNES, "Notes"]); }
    catch (e) {
      // Colonne « Notes » absente : seule la recherche dans les notes est perdue.
      if (!(e instanceof Refus) || !e.message.includes("validation_error")) throw e;
      r = await demander(COLONNES);
    }
    const gardees = (r.results || []).filter((p) => p.properties?.Statut?.select?.name !== "Écarté");
    return { fiches: gardees.map(enFiche), suite: r.has_more ? r.next_cursor : null };
  }

  // Seules les fiches de Sources, hors corbeille, sont acceptées.
  async function trouver(env, id) {
    if (typeof id !== "string" || !/^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i.test(id)) throw new Refus(400, "Fiche inconnue.");
    const page = await notion(env, "/pages/" + id);
    if (page.in_trash || sansTirets(page.parent?.data_source_id) !== sansTirets(env.SOURCES_ID)) throw new Refus(404, "Cette fiche n'est plus dans Sources.");
    return page;
  }

  // « blocs » : les blocs Notion qui contiennent le texte de la note, sans son titre.
  async function relever(env, page) {
    const notes = [];
    let suite = "", note = null;
    do {
      const r = await notion(env, `/blocks/${page.id}/children?` + new URLSearchParams({ page_size: "100", ...(suite && { start_cursor: suite }) }));
      for (const b of r.results || []) {
        const texte = texteBrut(b[b.type]?.rich_text), titre = b.type === "heading_3" && TITRE_NOTE.exec(texte.trim());
        if (titre) notes.push(note = { id: b.id, qui: titre[1], date: titre[2], texte: "", blocs: [] });
        else if (!DANS_NOTE.includes(b.type)) note = null;
        else if (note) { note.blocs.push(b.id); note.imbrique ||= Boolean(b.has_children); }
        if (!titre && note && texte) note.texte += (note.texte && "\n") + (PUCES.includes(b.type) ? "• " : "") + texte;
      }
      suite = r.has_more ? r.next_cursor : "";
    } while (suite);
    return notes.filter((n) => n.texte);
  }
  const visibles = (notes) => notes.map(({ blocs, imbrique, ...n }) => n);
  const lireNotes = async (env, id) => ({ notes: visibles(await relever(env, await trouver(env, id))) });

  // La fiche fait foi ; la colonne n'est qu'une copie pour la recherche.
  async function copier(env, id, textes) {
    const tout = textes.filter(Boolean).join("\n\n").slice(-MAX_COPIE);
    try { await notion(env, "/pages/" + id, { properties: { Notes: { rich_text: enMorceaux(tout) } } }, "PATCH"); return true; } catch { return false; }
  }
  function verifierTexte(valeur) {
    const texte = typeof valeur === "string" ? valeur.trim() : "";
    if (!texte) throw new Refus(400, "La note est vide.");
    if (texte.length > MAX_NOTE) throw new Refus(400, "La note est trop longue.");
    return texte;
  }

  async function ajouterNote(env, corps) {
    const texte = verifierTexte(corps.texte), page = await trouver(env, corps.id), note = { qui: "David", date: heure(), texte };
    try { note.id = (await notion(env, `/blocks/${page.id}/children`, { children: blocsNote(note.qui, note.date, texte) }, "PATCH")).results?.[0]?.id; }
    catch (e) {
      if (e.statut === 504) throw new Refus(504, "Notion n'a pas confirmé. Ouvre la fiche pour vérifier avant de renvoyer.");
      throw e;
    }
    return { note, copie: await copier(env, page.id, [texteBrut(page.properties?.Notes?.rich_text), texte]) };
  }

  // Le nouveau texte est écrit avant d'effacer l'ancien : une coupure laisse les deux, jamais aucun.
  async function modifierNote(env, corps) {
    const texte = corps.supprimer === true ? "" : verifierTexte(corps.texte), page = await trouver(env, corps.id);
    const notes = await relever(env, page), n = notes.find((x) => x.id === corps.note);
    if (!n) throw new Refus(404, "Cette note n'existe plus. Rouvre la vidéo.");
    if (n.qui !== "David") throw new Refus(403, "Seules tes notes peuvent être changées ici.");
    if (n.texte !== corps.avant) throw new Refus(409, "Cette note a changé entre-temps. Rouvre la vidéo.");
    if (n.imbrique) throw new Refus(409, "Cette note contient des éléments que La Gare n'affiche pas. Change-la dans Notion.");
    if (texte) await notion(env, `/blocks/${page.id}/children`, { children: blocsNote(n.qui, n.date, texte).slice(1), position: { type: "after_block", after_block: { id: n.id } } }, "PATCH");
    try { for (const b of texte ? n.blocs : [...n.blocs, n.id]) await notion(env, "/blocks/" + b, undefined, "DELETE"); }
    catch (e) {
      if (!texte || !(e instanceof Refus)) throw e;
      throw new Refus(e.statut, "Le nouveau texte est écrit, mais l'ancien n'a pas pu être effacé. Les deux sont dans la note : corrige-la à nouveau.");
    }
    n.texte = texte;
    const restantes = notes.filter((x) => x.texte);
    return { notes: visibles(restantes), copie: await copier(env, page.id, restantes.map((x) => x.texte)) };
  }

  return { lister, lireNotes, ajouterNote, modifierNote };
}
