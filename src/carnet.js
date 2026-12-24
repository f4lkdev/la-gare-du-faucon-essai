// Module « Carnet d'autopartage » : trajets, notes et photos, rangés dans deux bases Notion.
// Séparé du reste de La Gare : il ne reçoit que l'appel à Notion et la classe d'erreur.
import { hoteItineraire } from "../public/carnet/itineraire.js";
import { kmVehicule, verifierTrace } from "../public/carnet/trace.js";
import { rendezVous } from "./agenda.js";

const API = "https://api.notion.com/v1", VERSION = "2026-12-01";
const MAX_PHOTO = 10 * 1024 * 1024, MAX_PHOTOS = 40;
const TYPES = { depart: "Départ", retour: "Retour", recharge: "Recharge", souci: "Souci", sortie: "Idée de sortie", astuce: "Astuce", question: "Question", note: "Autre" };
const REGLAGES = "Réglages du bilan", ID_REGLAGES = "bilan";

// Colonnes de la base des trajets que le carnet lit et écrit.
const TRAJET = {
  Trajet: "title", Statut: "select", Dates: "date", Usage: "select", "Moyen de transport": "select", "Énergie": "select", Motif: "select",
  "Itinéraire": "url", "Lieu de départ": "rich_text", "Lieu d'arrivée": "rich_text", "Km prévus": "number", "Durée prévue (min)": "number", "Péages prévus (€)": "number",
  "Véhicule": "rich_text", Station: "rich_text", "Km départ": "number", "Km retour": "number", "Batterie départ (%)": "number", "Batterie retour (%)": "number",
  "Jours facturés": "number", "Péages (€)": "number", "Coût recharges (€)": "number", "Coût évité (€)": "number", "Sans cette voiture": "select", "Note /5": "number",
  Recharges: "rich_text", "Remarques / incidents": "rich_text", "Piste d'amélioration": "rich_text",
  "Accès au véhicule (min)": "number", "Retour après dépôt (min)": "number", "Accès par": "select", "Trajet direct (min)": "number", "Rendez-vous": "url", "Km tracé": "number",
};
const NOTE = ["Note", "Type", "Date", "Texte", "Trajet", "Compteur (km)", "Batterie (%)", "Lieu", "Lien", "Photos", "Miniatures", "Technique", "Identifiant"];
// Une base est reconnue à ses colonnes : ni son nom ni son adresse ne sont écrits dans le code.
const RECONNAITRE = { trajets: ["Trajet", "Statut", "Dates", "Km départ", "Itinéraire", "Captures", "Tracé", "Km tracé"], notes: NOTE };
const NOM_BASE = { trajets: "des trajets", notes: "« Notes du carnet »" };

const nu = (t) => String(t || "").replaceAll("-", "").toLowerCase();
const texteBrut = (m) => (m || []).map((x) => x.plain_text || "").join("");
const attendre = (ms) => new Promise((fini) => setTimeout(fini, ms));
// Notion limite chaque morceau à 2 000 caractères.
function enTexte(texte) {
  const lettres = Array.from(texte || ""), morceaux = [];
  for (let i = 0; i < lettres.length; i += 900) morceaux.push({ type: "text", text: { content: lettres.slice(i, i + 900).join("") } });
  return morceaux;
}

export function creerCarnet({ notion, Refus }) {
  let trouvees = null; // bases reconnues, gardées tant que le serveur reste en mémoire
  const adresses = new Map(); // photos récemment listées : adresse temporaire donnée par Notion

  const verifierId = (id) => { if (!/^[0-9a-f]{32}$/.test(nu(id))) throw new Refus(400, "Élément inconnu."); return id; };
  const verifierNom = (id) => { if (typeof id !== "string" || !/^[\w-]{1,80}$/.test(id)) throw new Refus(400, "Identifiant refusé."); return id; };
  function texte(v, max, nom) {
    if (v == null) return "";
    if (typeof v !== "string") throw new Refus(400, `« ${nom} » est illisible.`);
    if (v.length > max) throw new Refus(400, `« ${nom} » est trop long.`);
    return v.trim();
  }
  function nombre(v, nom) {
    if (v == null) return null;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Refus(400, `« ${nom} » doit être un nombre.`);
    return v;
  }
  function adresseWeb(v, nom) {
    const t = texte(v, 2000, nom);
    if (!t) return null;
    try { const u = new URL(t); if (/^https?:$/.test(u.protocol)) return t; } catch { /* refusé ci-dessous */ }
    throw new Refus(400, `« ${nom} » n'est pas un lien valable.`);
  }

  async function bases(env) {
    if (trouvees?.cle === env.NOTION_TOKEN) return trouvees;
    const liste = [];
    let suite;
    do {
      const r = await notion(env, "/search", { filter: { property: "object", value: "data_source" }, page_size: 100, ...(suite && { start_cursor: suite }) });
      liste.push(...(r.results || []));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && liste.length < 500);
    const b = { cle: env.NOTION_TOKEN };
    for (const quoi of ["trajets", "notes"]) {
      const ok = liste.filter((d) => !d.in_trash && RECONNAITRE[quoi].every((c) => d.properties?.[c]));
      if (!ok.length) throw new Refus(502, `La Gare n'a pas accès à la base ${NOM_BASE[quoi]}, ou une colonne manque. Ajoute la base à la connexion Notion « La Gare ».`);
      if (ok.length > 1) throw new Refus(502, `Deux bases ressemblent à la base ${NOM_BASE[quoi]}. Laisse l'accès à une seule.`);
      b[quoi] = ok[0].id;
      if (quoi === "trajets") b.adresse = ok[0].parent?.database_id ? "https://www.notion.so/" + nu(ok[0].parent.database_id) : "";
    }
    return (trouvees = b);
  }

  const requeteBase = (base, colonnes) => `/data_sources/${base}/query?` + new URLSearchParams(colonnes.map((c) => ["filter_properties", c]));

  // Lecture directe avant toute modification : la page doit être dans la bonne base.
  async function page(env, id, base) {
    const p = await notion(env, "/pages/" + verifierId(id));
    if (p.in_trash || nu(p.parent?.data_source_id) !== nu(base)) throw new Refus(404, "Cet élément n'existe plus dans Notion.");
    return p;
  }

  // --- Trajets ---

  function lireTrajet(p) {
    const t = { url: p.url, id: nu(p.id), "Ajouté le": p.created_time, captures: (p.properties?.Captures?.files || []).length, trace: Boolean(p.properties?.["Tracé"]?.files?.length) };
    for (const [nom, type] of Object.entries(TRAJET)) {
      const v = p.properties?.[nom];
      if (type === "date") { t[`date:${nom}:start`] = v?.date?.start || null; t[`date:${nom}:end`] = v?.date?.end || null; }
      else if (type === "select") t[nom] = v?.select?.name || null;
      else if (type === "title" || type === "rich_text") t[nom] = texteBrut(v?.[type]) || null;
      else t[nom] = v?.[type] ?? null;
    }
    return t;
  }

  async function listerTrajets(env, suite) {
    const b = await bases(env);
    const r = await notion(env, requeteBase(b.trajets, [...Object.keys(TRAJET), "Captures", "Tracé"]), { page_size: 100, sorts: [{ timestamp: "created_time", direction: "descending" }], ...(suite && { start_cursor: suite }) });
    return { trajets: (r.results || []).map(lireTrajet), suite: r.has_more ? r.next_cursor : null, adresse: b.adresse };
  }

  const DATE = /^\d{4}-\d\d-\d\d(T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?)?$/;
  function ecrireTrajet(valeurs) {
    if (!valeurs || typeof valeurs !== "object" || Array.isArray(valeurs)) throw new Refus(400, "Données illisibles.");
    const props = {};
    for (const [nom, v] of Object.entries(valeurs)) {
      if (/^date:Dates:(start|end|is_datetime)$/.test(nom)) continue;
      const type = TRAJET[nom];
      if (!type || type === "date") throw new Refus(400, `Colonne inconnue : ${nom.slice(0, 40)}.`);
      if (type === "number") props[nom] = { number: nombre(v, nom) };
      else if (type === "url") props[nom] = { url: adresseWeb(v, nom) };
      else if (type === "select") { const n = texte(v, 60, nom); props[nom] = { select: n ? { name: n } : null }; }
      else { const t = texte(v, 5000, nom); if (type === "title" && !t) throw new Refus(400, "Donne un nom au trajet."); props[nom] = { [type]: enTexte(t) }; }
    }
    if ("date:Dates:start" in valeurs) {
      const start = valeurs["date:Dates:start"] || null, end = valeurs["date:Dates:end"] || null;
      if ([start, end].some((d) => d && !DATE.test(d)) || (end && !start)) throw new Refus(400, "Date illisible.");
      props.Dates = { date: start ? { start, end } : null };
    }
    return props;
  }

  async function enregistrerTrajet(env, corps) {
    const b = await bases(env), properties = ecrireTrajet(corps.proprietes);
    if (corps.id) {
      await page(env, corps.id, b.trajets);
      const p = await notion(env, "/pages/" + corps.id, { properties }, "PATCH");
      return { id: nu(p.id), url: p.url };
    }
    if (!properties.Trajet) throw new Refus(400, "Donne un nom au trajet.");
    const p = await notion(env, "/pages", { parent: { type: "data_source_id", data_source_id: b.trajets }, properties });
    return { id: nu(p.id), url: p.url };
  }

  // --- Photos ---

  // Envoi en deux temps demandé par Notion. Le fichier est perdu au bout d'une heure s'il n'est rattaché à rien.
  async function envoyerPhoto(env, requete) {
    if (requete.headers.get("Origin") !== new URL(requete.url).origin) throw new Refus(403, "Origine refusée.");
    if (requete.headers.get("Content-Type") !== "image/jpeg") throw new Refus(415, "Format refusé.");
    const octets = await requete.arrayBuffer();
    if (!octets.byteLength || octets.byteLength > MAX_PHOTO) throw new Refus(413, "La photo est trop lourde.");
    return { depot: await deposer(env, octets, "photo.jpg", "image/jpeg", "la photo") };
  }

  async function deposer(env, contenu, nom, type, quoi) {
    const depot = await notion(env, "/file_uploads", { mode: "single_part", filename: nom, content_type: type });
    const f = new FormData();
    f.append("file", new Blob([contenu], { type }), nom);
    let r;
    try {
      r = await fetch(`${API}/file_uploads/${verifierId(depot.id)}/send`, { method: "POST", headers: { Authorization: "Bearer " + env.NOTION_TOKEN, "Notion-Version": VERSION }, body: f, signal: AbortSignal.timeout(60000) });
    } catch { throw new Refus(504, "Notion ne répond pas. Réessaie dans un instant."); }
    if (!r.ok) { console.error("Notion, envoi de fichier", r.status); throw new Refus(502, `Notion a refusé ${quoi}.`); }
    return depot.id;
  }

  const nouveauFichier = (nom, depot) => ({ name: nom + ".jpg", type: "file_upload", file_upload: { id: verifierId(depot) } });
  // Une mise à jour remplace toute la liste : un fichier déjà présent est renvoyé tel que Notion l'a donné.
  const ancienFichier = (f) => ({ name: f.name, type: f.type, [f.type]: f[f.type] });
  const adresseFichier = (f) => f?.file?.url || f?.external?.url || "";
  const memeNom = (f, id) => String(f.name || "").replace(/\.jpe?g$/i, "") === id;

  async function lirePhoto(env, idPage, nom) {
    const cle = nu(verifierId(idPage)) + "/" + verifierNom(nom);
    let adresse = adresses.get(cle);
    if (!adresse || adresse.fin < Date.now()) {
      const b = await bases(env);
      let p;
      for (let essai = 0; ; essai++) { // une bibliothèque pleine de photos peut dépasser le rythme accepté par Notion
        try { p = await page(env, idPage, b.notes); break; } catch (e) { if (e.statut !== 503 || essai === 3) throw e; await attendre(600 * (essai + 1)); }
      }
      retenirPhotos(p);
      adresse = adresses.get(cle);
    }
    if (!adresse) throw new Refus(404, "Photo introuvable.");
    let r;
    try { r = await fetch(adresse.url, { signal: AbortSignal.timeout(30000) }); } catch { throw new Refus(504, "La photo ne répond pas."); }
    if (!r.ok) { adresses.delete(cle); throw new Refus(502, "Photo illisible."); }
    return new Response(r.body, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
  }

  // --- Notes ---

  const fichiers = (p, colonne) => p.properties?.[colonne]?.files || [];
  function technique(p) { try { const t = JSON.parse(texteBrut(p.properties?.Technique?.rich_text)); return t && typeof t === "object" ? t : {}; } catch { return {}; } }

  // Les photos ajoutées à la main dans Notion n'ont pas d'identifiant du carnet : leur place dans la liste en tient lieu.
  function photosDe(p) {
    const connues = technique(p).photos || [], minis = fichiers(p, "Miniatures");
    return fichiers(p, "Photos").map((f, i) => {
      const c = connues.find((x) => memeNom(f, x.id)), m = c?.thumb && minis.find((x) => memeNom(x, c.thumb));
      return { id: c ? c.id : "place-" + i, thumb: m ? c.thumb : null, taken: c?.taken || null, fichier: f, mini: m || null };
    });
  }
  function retenirPhotos(p) {
    if (adresses.size > 3000) adresses.clear();
    const fin = Date.now() + 45 * 60000; // les adresses de Notion durent une heure
    for (const x of photosDe(p)) {
      adresses.set(nu(p.id) + "/" + x.id, { url: adresseFichier(x.fichier), fin });
      if (x.mini) adresses.set(nu(p.id) + "/" + x.thumb, { url: adresseFichier(x.mini), fin });
    }
  }

  function lireNote(p) {
    const v = p.properties || {}, t = technique(p), relation = v.Trajet?.relation?.[0]?.id;
    retenirPhotos(p);
    return {
      id: texteBrut(v.Identifiant?.rich_text).trim() || "n" + nu(p.id), page: nu(p.id),
      type: Object.keys(TYPES).find((k) => TYPES[k] === v.Type?.select?.name) || "note",
      text: texteBrut(v.Texte?.rich_text) || (t.v ? "" : texteBrut(v.Note?.title)), km: v["Compteur (km)"]?.number ?? null, bat: v["Batterie (%)"]?.number ?? null,
      place: texteBrut(v.Lieu?.rich_text), link: v.Lien?.url || "", trip: relation ? nu(relation) : "", tripName: relation ? t.trajet || "" : "",
      photos: photosDe(p).map(({ id, thumb, taken }) => ({ id, thumb, taken })),
      at: v.Date?.date?.start || p.created_time, edited: t.modifie || null, unsynced: Boolean(t.attente), step: t.etape || null,
    };
  }

  async function listerNotes(env, suite) {
    const b = await bases(env);
    const r = await notion(env, requeteBase(b.notes, NOTE), { page_size: 100, sorts: [{ property: "Date", direction: "descending" }], ...(suite && { start_cursor: suite }) });
    const lignes = r.results || [], reglage = lignes.find((p) => p.properties?.Type?.select?.name === REGLAGES);
    let bilan;
    if (reglage) try { bilan = JSON.parse(texteBrut(reglage.properties.Texte?.rich_text)); } catch { bilan = null; }
    return { notes: lignes.filter((p) => p.properties?.Type?.select?.name !== REGLAGES).map(lireNote), bilan, suite: r.has_more ? r.next_cursor : null };
  }

  // Le même identifiant ne crée jamais deux lignes, même si le réseau a coupé après l'envoi.
  async function trouver(env, base, identifiant) {
    const r = await notion(env, requeteBase(base, NOTE), { filter: { property: "Identifiant", rich_text: { equals: identifiant } }, page_size: 1 });
    return r.results?.[0] || null;
  }

  async function enregistrerNote(env, corps) {
    const b = await bases(env), n = corps.note, id = verifierNom(corps.id);
    if (id === ID_REGLAGES) throw new Refus(400, "Identifiant refusé.");
    if (!n || typeof n !== "object" || !TYPES[n.type]) throw new Refus(400, "Données illisibles.");
    if (!Array.isArray(n.photos) || n.photos.length > MAX_PHOTOS) throw new Refus(400, `Une note peut contenir ${MAX_PHOTOS} photos.`);
    if (typeof n.at !== "string" || !DATE.test(n.at)) throw new Refus(400, "Date illisible.");
    const ancienne = corps.page ? await page(env, corps.page, b.notes) : await trouver(env, b.notes, id);
    if (n.trip) await page(env, n.trip, b.trajets);

    const avant = ancienne ? photosDe(ancienne) : [], depots = corps.depots || {};
    const photos = [], grandes = [], minis = [];
    for (const p of n.photos) {
      const nom = verifierNom(p.id), vieux = avant.find((x) => x.id === nom), nouveau = !vieux && depots[nom];
      if (!vieux && !nouveau) throw new Refus(409, "Une photo n'est pas arrivée. Réessaie.");
      grandes.push(vieux ? ancienFichier(vieux.fichier) : nouveauFichier(nom, nouveau));
      const thumb = p.thumb ? verifierNom(p.thumb) : null, mini = vieux ? vieux.mini : null;
      if (mini) minis.push(ancienFichier(mini)); else if (thumb && depots[thumb]) minis.push(nouveauFichier(thumb, depots[thumb]));
      photos.push({ id: nom, thumb, taken: typeof p.taken === "string" && DATE.test(p.taken) ? p.taken : null });
    }
    const memes = ancienne && avant.length === photos.length && avant.every((x, i) => x.id === photos[i].id);
    const contenu = texte(n.text, 10000, "Ta note"), lieu = texte(n.place, 500, "Lieu"), nomTrajet = texte(n.tripName, 300, "Trajet");
    const titre = (contenu || lieu || nomTrajet || TYPES[n.type]).replace(/\s+/g, " ");
    const suivi = { v: 1, trajet: nomTrajet, modifie: n.edited || null, attente: Boolean(n.unsynced), etape: ["start", "end"].includes(n.step) ? n.step : null, photos };
    const properties = {
      Note: { title: enTexte(titre.length > 80 ? titre.slice(0, 79) + "…" : titre) }, Type: { select: { name: TYPES[n.type] } }, Date: { date: { start: n.at } },
      Texte: { rich_text: enTexte(contenu) }, Trajet: { relation: n.trip ? [{ id: n.trip }] : [] },
      "Compteur (km)": { number: nombre(n.km, "Compteur") }, "Batterie (%)": { number: nombre(n.bat, "Batterie") },
      Lieu: { rich_text: enTexte(lieu) }, Lien: { url: adresseWeb(n.link, "Lien") },
      Technique: { rich_text: enTexte(JSON.stringify(suivi)) }, Identifiant: { rich_text: enTexte(id) },
      ...(!memes && { Photos: { files: grandes }, Miniatures: { files: minis } }),
    };
    const p = ancienne
      ? await notion(env, "/pages/" + ancienne.id, { properties }, "PATCH")
      : await notion(env, "/pages", { parent: { type: "data_source_id", data_source_id: b.notes }, properties });
    return { page: nu(p.id) };
  }

  async function supprimerNote(env, corps) {
    const b = await bases(env);
    await page(env, corps.page, b.notes);
    await notion(env, "/pages/" + corps.page, { in_trash: true }, "PATCH"); // corbeille de Notion : récupérable
    return { ok: true };
  }

  async function enregistrerBilan(env, corps) {
    const b = await bases(env), brut = JSON.stringify(corps.bilan ?? null);
    if (!corps.bilan || typeof corps.bilan !== "object" || brut.length > 60000) throw new Refus(400, "Bilan illisible ou trop long.");
    const ancien = await trouver(env, b.notes, ID_REGLAGES), properties = { Texte: { rich_text: enTexte(brut) } };
    if (ancien) await notion(env, "/pages/" + ancien.id, { properties }, "PATCH");
    else await notion(env, "/pages", { parent: { type: "data_source_id", data_source_id: b.notes }, properties: { ...properties, Note: { title: enTexte("Réglages du bilan, ne pas supprimer") }, Type: { select: { name: REGLAGES } }, Identifiant: { rich_text: enTexte(ID_REGLAGES) }, Date: { date: { start: new Date().toISOString() } } } });
    return { ok: true };
  }

  // Captures d'écran partagées : ajoutées à la colonne « Captures » du trajet, sans toucher aux anciennes.
  async function ajouterCaptures(env, corps) {
    const b = await bases(env), p = await page(env, corps.trajet, b.trajets), l = corps.captures;
    if (!Array.isArray(l) || !l.length || l.length > 10) throw new Refus(400, "Capture illisible.");
    const avant = p.properties?.Captures?.files || [];
    const neuves = l.filter((c) => !avant.some((f) => memeNom(f, c.id))).map((c) => nouveauFichier(verifierNom(c.id), c.depot));
    if (neuves.length) await notion(env, "/pages/" + corps.trajet, { properties: { Captures: { files: [...avant.map(ancienFichier), ...neuves] } } }, "PATCH");
    return { ok: true };
  }

  // --- Tracés GPS : un fichier par trajet, dans la colonne « Tracé ». Il montre les lieux de départ et d'arrivée : jamais dans le bilan. ---

  async function enregistrerTrace(env, corps) {
    const trace = verifierTrace(corps.trace);
    if (!trace) throw new Refus(400, "Tracé illisible ou trop long.");
    const b = await bases(env);
    await page(env, corps.trajet, b.trajets);
    const depot = await deposer(env, JSON.stringify(trace), "trace.json", "application/json", "le tracé"), km = kmVehicule(trace);
    await notion(env, "/pages/" + corps.trajet, { properties: { "Tracé": { files: [{ name: "trace.json", type: "file_upload", file_upload: { id: verifierId(depot) } }] }, "Km tracé": { number: km } } }, "PATCH");
    return { km };
  }

  async function lireTrace(env, id) {
    const b = await bases(env), p = await page(env, id, b.trajets), adresse = adresseFichier(p.properties?.["Tracé"]?.files?.[0]);
    if (!adresse) throw new Refus(404, "Ce trajet n'a pas de tracé.");
    let trace = null;
    try { const r = await fetch(adresse, { signal: AbortSignal.timeout(30000) }); if (r.ok) trace = verifierTrace(await r.json()); } catch { /* refusé ci-dessous */ }
    if (!trace) throw new Refus(502, "Le tracé est illisible.");
    return { trace };
  }

  // --- Agenda : facultatif, par l'adresse iCal secrète rangée dans AGENDA_ICAL. Rien n'est enregistré ici. ---

  let agenda = null;
  async function listerRendezVous(env) {
    if (!env.AGENDA_ICAL) return { rendezVous: [] };
    const maintenant = Date.now();
    if (agenda?.cle !== env.AGENDA_ICAL || maintenant - agenda.lu > 5 * 60000) {
      let r;
      try {
        const adresse = new URL(env.AGENDA_ICAL.trim());
        if (adresse.protocol !== "https:") throw 0;
        r = await fetch(adresse.href, { signal: AbortSignal.timeout(10000) });
      } catch { throw new Refus(502, "L'agenda ne répond pas, ou son adresse AGENDA_ICAL n'est pas valable."); } // l'adresse est secrète : jamais dans le message
      if (!r.ok) throw new Refus(502, "L'agenda refuse la lecture. Son adresse secrète a peut-être changé.");
      const ics = await r.text();
      if (!ics.includes("BEGIN:VCALENDAR")) throw new Refus(502, "L'adresse AGENDA_ICAL ne mène pas à un agenda.");
      agenda = { cle: env.AGENDA_ICAL, lu: maintenant, liste: rendezVous(ics, maintenant - 3600000, maintenant + 49 * 3600000) };
    }
    return { rendezVous: agenda.liste.filter((x) => Date.parse(x.debut) > maintenant - 30 * 60000 && Date.parse(x.debut) < maintenant + 48 * 3600000).slice(0, 10) };
  }

  // Un lien court de Google Maps ne dit rien : on suit ses redirections, uniquement chez Google et Waze.
  async function suivreLien(valeur) {
    let u;
    try { if (String(valeur).length > 4000) throw 0; u = new URL(valeur); } catch { throw new Refus(400, "Ce lien n'est pas valable."); }
    if (!hoteItineraire(u.href)) throw new Refus(400, "Ce lien ne vient ni de Google Maps ni de Waze.");
    for (let i = 0; i < 5; i++) {
      if (!/^(maps\.app\.goo\.gl|goo\.gl)$/.test(u.hostname)) break;
      let r;
      try { r = await fetch(u.href, { redirect: "manual", headers: { "Accept-Language": "fr" }, signal: AbortSignal.timeout(6000) }); } catch { break; }
      const suite = r.headers.get("Location");
      if (!suite) break;
      let v;
      try { v = new URL(suite, u); if (/^consent\.google\./.test(v.hostname)) v = new URL(v.searchParams.get("continue")); } catch { break; }
      if (!hoteItineraire(v.href)) break;
      u = v;
    }
    return { lien: u.href };
  }

  // Les routes du module. Renvoie null si l'adresse n'est pas pour lui.
  return async function repondreCarnet(env, requete, url, { json, lireCorps }) {
    const p = url.searchParams, photo = /^\/api\/carnet\/photo\/([0-9a-f]{32})\/([\w-]{1,80})$/.exec(url.pathname);
    if (requete.method === "GET" && photo) return lirePhoto(env, photo[1], photo[2]);
    const lire = (max) => lireCorps(requete, max);
    switch (requete.method + " " + url.pathname) {
      case "GET /api/carnet/trajets": return json(await listerTrajets(env, p.get("suite")));
      case "POST /api/carnet/trajets": return json(await enregistrerTrajet(env, await lire()), 201);
      case "POST /api/carnet/captures": return json(await ajouterCaptures(env, await lire()));
      case "GET /api/carnet/rendezvous": return json(await listerRendezVous(env));
      case "GET /api/carnet/trace": return json(await lireTrace(env, p.get("trajet")));
      case "POST /api/carnet/trace": return json(await enregistrerTrace(env, await lire(600000)));
      case "GET /api/carnet/notes": return json(await listerNotes(env, p.get("suite")));
      case "POST /api/carnet/notes": return json(await enregistrerNote(env, await lire(60000)), 201);
      case "POST /api/carnet/notes/supprimer": return json(await supprimerNote(env, await lire()));
      case "POST /api/carnet/bilan": return json(await enregistrerBilan(env, await lire(80000)));
      case "POST /api/carnet/photo": return json(await envoyerPhoto(env, requete), 201);
      case "GET /api/carnet/lien": return json(await suivreLien(p.get("u")));
      default: return null;
    }
  };
}
