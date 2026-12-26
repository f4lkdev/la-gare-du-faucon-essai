// Petit Notion en mémoire pour le carnet, la Shopping list, l'équipement, les notes rapides, le Petit Robert et les projets : bases, pages, photos et liens courts. Utilisé par les tests et par l'essai local.
const colonnes = {
  trajets: { Trajet: "title", Statut: "select", Dates: "date", Usage: "select", "Moyen de transport": "select", "Énergie": "select", Motif: "select", "Itinéraire": "url", "Lieu de départ": "rich_text", "Lieu d'arrivée": "rich_text", "Km prévus": "number", "Durée prévue (min)": "number", "Péages prévus (€)": "number", "Véhicule": "rich_text", Station: "rich_text", "Km départ": "number", "Km retour": "number", "Batterie départ (%)": "number", "Batterie retour (%)": "number", "Jours facturés": "number", "Péages (€)": "number", "Coût recharges (€)": "number", "Coût évité (€)": "number", "Sans cette voiture": "select", "Note /5": "number", Recharges: "rich_text", "Remarques / incidents": "rich_text", "Piste d'amélioration": "rich_text", "Accès au véhicule (min)": "number", "Retour après dépôt (min)": "number", "Accès par": "select", "Trajet direct (min)": "number", "Rendez-vous": "url", "Km tracé": "number", Captures: "files", "Tracé": "files" },
  notes: { Note: "title", Type: "select", Date: "date", Texte: "rich_text", Trajet: "relation", "Compteur (km)": "number", "Batterie (%)": "number", Lieu: "rich_text", Lien: "url", Photos: "files", Miniatures: "files", Technique: "rich_text", Identifiant: "rich_text" },
  achats: { Article: "title", Lien: "url", "Besoin / compatibilité": "rich_text", "Prix cible (€)": "number", "Meilleur prix vu (€)": "number", "Moment d'achat": "select", Statut: "select", "Dernière vérif": "date", "Où": "rich_text", "Prix vus": "rich_text", "Critères": "rich_text", Comparaison: "rich_text", "Type de produit": "rich_text", "Référence": "rich_text", Notes: "rich_text" },
  materiel: { "Élément": "title", "Marque et modèle": "rich_text", "Catégorie": "select", "État": "select", Notes: "rich_text", "Acheté le": "date", Magasin: "rich_text", "Prix payé (€)": "number", Cadre: "select", Facture: "url", "Original papier": "rich_text", "Vendu le": "date", "Prix de vente (€)": "number", "Fin de garantie": "date" },
  logiciels: { Logiciel: "title", Licence: "select", "Catégorie": "select", "Statut personnel": "select", "Acheté le": "date", Magasin: "rich_text", "Prix payé (€)": "number", Cadre: "select", Facture: "url", "Original papier": "rich_text" },
  rapides: { Note: "title", Statut: "status", "Destination proposée": "rich_text" },
  fiches: { Fiche: "title", Genre: "select", Texte: "rich_text", "À retenir": "rich_text", Auteur: "rich_text", Source: "rich_text", "Thème": "select", "Sous-thème": "select", Occasion: "multi_select", "Mots-clés": "rich_text", Niveau: "select", "Révisée le": "date", "Ajoutée le": "date" },
  citations: { Citation: "title", Auteur: "rich_text", Attribution: "select", "Pourquoi je la garde": "rich_text", Source: "url", "Thème": "multi_select", "Moment de l'année": "select", "Révision": "select" },
  astuces: { Astuce: "title", Domaine: "select", "En bref": "rich_text", "Piège à éviter": "rich_text", Source: "url", Statut: "select", "Révision": "select" },
  pitchs: { Titre: "title", Type: "select", "Version courte (mobile)": "rich_text", "Développement (grand écran)": "rich_text", "Mots-clés": "rich_text", "Contexte d'usage": "multi_select", Univers: "multi_select", Niveau: "select", Statut: "status", "Source principale": "url", "Révision": "select" },
  projets: { Projet: "title", Statut: "select", "On en est ici": "rich_text", "Prochaine action": "rich_text", "Page du projet": "url", "Dernière revue": "date" },
  taches: { "Tâche": "title", Statut: "status", Qui: "select", "Priorité": "select", "Échéance": "date", Projet: "relation" },
  etapes: { "Étape": "title", Date: "date", "État": "select", Projet: "relation" },
};
const vide = { title: [], rich_text: [], files: [], relation: [], multi_select: [] };
export const idFaux = (n) => String(n).padStart(8, "0") + "-0000-4000-8000-000000000000";
export const BASES = { trajets: idFaux(901), notes: idFaux(902), achats: idFaux(903), rapides: idFaux(904), fiches: idFaux(905), citations: idFaux(906), astuces: idFaux(907), pitchs: idFaux(908), projets: idFaux(909), taches: idFaux(910), etapes: idFaux(911), materiel: idFaux(912), logiciels: idFaux(913) };

export function creerFauxNotion() {
  const pages = [], depots = new Map(), appels = [], liens = new Map();
  let n = 0;
  const f = { pages, depots, appels, liens, sources: ["trajets", "notes"], panne: null };
  const nomBase = (id) => Object.keys(BASES).find((k) => BASES[k] === id);
  const refuse = (m, status = 400) => Response.json({ code: status === 404 ? "object_not_found" : "validation_error", message: m }, { status });
  // Traduit ce que l'appli envoie en ce que Notion renvoie, et refuse les colonnes ou les types inconnus.
  function ecrire(page, base, props) {
    for (const [nom, v] of Object.entries(props)) {
      const type = colonnes[base][nom];
      if (!type || !(type in v)) return `colonne ${nom}`;
      let x = v[type];
      if (type === "title" || type === "rich_text") {
        if (x.length > 100 || x.some((m) => m.text.content.length > 2000)) return `texte trop long ${nom}`;
        x = x.map((m) => ({ plain_text: m.text.content }));
      } else if (type === "files") {
        const anciens = page.properties[nom]?.files || [];
        x = x.map((y) => {
          if (y.type === "file") return anciens.find((a) => a.name === y.name && a.file.url === y.file.url);
          const d = depots.get(y.file_upload?.id);
          return d?.octets ? { name: y.name, type: "file", file: { url: "https://fichiers.exemple/" + y.file_upload.id, expiry_time: "2030-01-01T00:00:00Z" } } : undefined;
        });
        if (x.includes(undefined)) return `fichier inconnu ${nom}`;
      } else if (type === "relation" && x.some((r) => !pages.some((p) => p.id.replaceAll("-", "") === r.id.replaceAll("-", "")))) return "relation";
      page.properties[nom] = { type, [type]: x };
    }
    return "";
  }
  // Blocs d'une page : le texte des notes longues.
  const enBlocs = (l) => (l || []).map((b) => ({ id: idFaux(9000 + ++n), type: b.type, has_children: false, [b.type]: { rich_text: b[b.type].rich_text.map((m) => ({ plain_text: m.text.content, href: m.text.link?.url || null })) } }));
  f.repondre = async (url, o = {}) => {
    const u = new URL(url), methode = o.method || "GET", corps = typeof o.body === "string" ? JSON.parse(o.body) : o.body;
    if (liens.has(u.href)) return new Response(null, { status: 302, headers: { Location: liens.get(u.href) } });
    if (u.hostname === "fichiers.exemple") { const d = depots.get(u.pathname.slice(1)); return d ? new Response(d.octets) : new Response("", { status: 403 }); }
    if (u.hostname !== "api.notion.com") return null;
    const chemin = u.pathname.replace("/v1", "");
    appels.push({ methode, chemin, corps });
    if (f.panne?.(methode, chemin)) return refuse("panne", 500);
    if (chemin === "/search") return Response.json({ results: f.sources.map((k) => ({ object: "data_source", id: BASES[k], parent: { type: "database_id", database_id: idFaux(k === "trajets" ? 801 : 802) }, properties: Object.fromEntries(Object.entries(colonnes[k]).map(([c, type]) => [c, { type }])) })), has_more: false });
    if (chemin === "/file_uploads") { const id = idFaux(5000 + ++n); depots.set(id, {}); return Response.json({ id, status: "pending" }); }
    const envoi = /^\/file_uploads\/([\w-]+)\/send$/.exec(chemin)?.[1];
    if (envoi) { depots.get(envoi).octets = await corps.get("file").arrayBuffer(); return Response.json({ id: envoi, status: "uploaded" }); }
    const base = nomBase(/^\/data_sources\/([\w-]+)\/query$/.exec(chemin)?.[1]);
    if (base) {
      const voulues = u.searchParams.getAll("filter_properties");
      if (voulues.some((c) => !colonnes[base][c])) return refuse("colonne demandée");
      let l = pages.filter((p) => p.parent.data_source_id === BASES[base] && !p.in_trash);
      if (corps.filter?.url) l = l.filter((p) => p.properties[corps.filter.property].url === corps.filter.url.equals);
      else if (corps.filter?.title) l = l.filter((p) => p.properties[corps.filter.property].title.map((m) => m.plain_text).join("") === corps.filter.title.equals);
      else if (corps.filter?.status) l = l.filter((p) => p.properties[corps.filter.property].status?.name !== corps.filter.status.does_not_equal);
      else if (corps.filter) l = l.filter((p) => (p.properties[corps.filter.property].rich_text || []).map((m) => m.plain_text).join("") === corps.filter.rich_text.equals);
      const de = Number(corps.start_cursor || 0);
      return Response.json({ results: structuredClone(l.slice(de, de + corps.page_size)), has_more: l.length > de + corps.page_size, next_cursor: String(de + corps.page_size) });
    }
    if (chemin === "/pages" && methode === "POST") {
      const b = nomBase(corps.parent.data_source_id);
      if (!b) return null;
      const id = idFaux(1000 + ++n), p = { id, url: "https://www.notion.so/" + id.replaceAll("-", ""), created_time: new Date().toISOString(), parent: corps.parent, blocs: enBlocs(corps.children), properties: Object.fromEntries(Object.entries(colonnes[b]).map(([c, type]) => [c, { type, [type]: vide[type] || null }])) };
      const faute = ecrire(p, b, corps.properties);
      if (faute) return refuse(faute);
      pages.push(p); return Response.json(structuredClone(p));
    }
    const bloc = /^\/blocks\/([\w-]+)(\/children)?$/.exec(chemin);
    if (bloc) {
      const page = pages.find((x) => (bloc[2] ? x.id === bloc[1] : x.blocs.some((b) => b.id === bloc[1])));
      if (!page) return null;
      if (methode === "DELETE") page.blocs = page.blocs.filter((b) => b.id !== bloc[1]);
      if (methode === "PATCH") page.blocs.push(...enBlocs(corps.children));
      return Response.json({ results: structuredClone(page.blocs), has_more: false });
    }
    const cible = /^\/pages\/([\w-]+)$/.exec(chemin)?.[1]?.replaceAll("-", ""), p = cible && pages.find((x) => x.id.replaceAll("-", "") === cible);
    if (!p) return null;
    if (methode === "PATCH") {
      const faute = ecrire(p, nomBase(p.parent.data_source_id), corps.properties || {});
      if (faute) return refuse(faute);
      if ("in_trash" in corps) p.in_trash = corps.in_trash;
    }
    return Response.json(structuredClone(p));
  };
  return f;
}
