// Notes rapides : lit et écrit dans la base Notion « Notes rapides (à classer) ». Une note supprimée part à la corbeille de Notion.
import { decouper, MAX_NOTE, recomposer, segments } from "../public/notes/texte.js";
import { cheminListe, enMorceaux, enTexte, texteBrut } from "./univers.js";

const COLONNES = ["Note", "Statut", "Destination proposée"], MAX_LISTE = 500;
const sansTirets = (t) => String(t || "").replaceAll("-", "").toLowerCase();

// Notion limite un paragraphe à 100 morceaux de 2 000 caractères : au-delà, les liens restent du simple texte.
function paragraphe(texte) {
  const morceaux = segments(texte).flatMap((s) => (s.lien && s.texte.length <= 2000 && s.lien.length <= 2000 ? [{ type: "text", text: { content: s.texte, link: { url: s.lien } } }] : enMorceaux(s.texte)));
  return [{ type: "paragraph", paragraph: { rich_text: morceaux.length <= 100 ? morceaux : enMorceaux(texte) } }];
}

export function creerNotesRapides({ notion, Refus }) {
  const base = (env) => { if (!env.NOTES_ID) throw new Refus(500, "Configuration : il manque NOTES_ID dans Cloudflare."); return env.NOTES_ID; };
  function lire(page) {
    const p = page.properties || {}, absente = COLONNES.find((c) => !p[c]);
    if (absente) throw new Refus(502, `La base des notes est incomplète : la colonne « ${absente} » manque ou a changé de nom.`);
    return { id: page.id, notion: page.url || "", titre: texteBrut(p.Note.title).trim() || "Sans titre", statut: p.Statut.status?.name || "", destination: texteBrut(p["Destination proposée"].rich_text).trim(), date: page.created_time };
  }
  function verifierTexte(valeur) {
    const texte = typeof valeur === "string" ? valeur.replace(/\r\n?/g, "\n").trim() : "";
    if (!texte) throw new Refus(400, "La note est vide.");
    if (texte.length > MAX_NOTE) throw new Refus(400, "La note est trop longue.");
    return texte;
  }

  // Seules les notes de cette base, hors corbeille, sont acceptées.
  async function trouver(env, id) {
    if (typeof id !== "string" || !/^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i.test(id)) throw new Refus(400, "Note inconnue.");
    const page = await notion(env, "/pages/" + id);
    if (page.in_trash || sansTirets(page.parent?.data_source_id) !== sansTirets(base(env))) throw new Refus(404, "Cette note n'est plus dans tes notes rapides.");
    return page;
  }
  async function completer(env, page) {
    const blocs = [];
    let suite = "";
    do {
      const r = await notion(env, `/blocks/${page.id}/children?` + new URLSearchParams({ page_size: "100", ...(suite && { start_cursor: suite }) }));
      blocs.push(...(r.results || []));
      suite = r.has_more ? r.next_cursor : "";
    } while (suite);
    const corps = blocs.map((b) => texteBrut(b[b.type]?.rich_text)).join("\n");
    // Une image, un dessin ou une liste ajoutés dans Notion seraient perdus par une réécriture.
    const modifiable = blocs.every((b) => b.type === "paragraph" && !b.has_children);
    return { blocs, note: { ...lire(page), texte: recomposer(texteBrut(page.properties.Note?.title), corps), modifiable } };
  }

  async function lister(env) {
    const notes = [];
    let suite;
    do {
      const r = await notion(env, cheminListe(base(env), COLONNES), { page_size: 100, filter: { property: "Statut", status: { does_not_equal: "Classée" } }, sorts: [{ timestamp: "created_time", direction: "descending" }], ...(suite && { start_cursor: suite }) });
      notes.push(...(r.results || []).map(lire));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && notes.length < MAX_LISTE);
    return { notes };
  }
  const ouvrir = async (env, id) => ({ note: (await completer(env, await trouver(env, id))).note });

  async function creer(env, recu) {
    const texte = verifierTexte(recu.texte), { titre, corps } = decouper(texte);
    try {
      const page = await notion(env, "/pages", {
        parent: { type: "data_source_id", data_source_id: base(env) },
        properties: { Note: { title: enTexte(titre) }, Statut: { status: { name: "À classer" } } },
        children: corps ? paragraphe(corps) : [],
      });
      return { note: { ...lire(page), texte, modifiable: true } };
    } catch (e) {
      if (e.statut === 504) throw new Refus(504, "Notion n'a pas confirmé. Regarde dans tes notes avant de renvoyer.");
      throw e;
    }
  }

  // Le nouveau texte est écrit avant d'effacer l'ancien : une coupure laisse les deux, jamais aucun.
  async function modifier(env, recu) {
    const page = await trouver(env, recu.id);
    if (recu.supprimer === true) { await notion(env, "/pages/" + page.id, { in_trash: true }, "PATCH"); return { supprimee: page.id }; }
    const texte = verifierTexte(recu.texte), { blocs, note } = await completer(env, page);
    if (!note.modifiable) throw new Refus(409, "Cette note contient des éléments que La Gare n'affiche pas. Change-la dans Notion.");
    if (note.texte !== recu.avant) throw new Refus(409, "Cette note a changé entre-temps. Copie ton texte, puis rouvre-la.");
    const { titre, corps } = decouper(texte);
    if (corps) await notion(env, `/blocks/${page.id}/children`, { children: paragraphe(corps) }, "PATCH");
    const neuve = lire(await notion(env, "/pages/" + page.id, { properties: { Note: { title: enTexte(titre) } } }, "PATCH"));
    try { for (const b of blocs) await notion(env, "/blocks/" + b.id, undefined, "DELETE"); }
    catch (e) { throw new Refus(e.statut || 502, "Le nouveau texte est écrit, mais l'ancien n'a pas pu être effacé. Les deux sont dans la note : rouvre-la."); }
    return { note: { ...neuve, texte, modifiable: true } };
  }

  return { lister, ouvrir, creer, modifier };
}
