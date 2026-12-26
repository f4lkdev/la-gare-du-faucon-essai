// Essai de l'appli sur l'ordinateur, avec un faux Notion en mémoire : node test/essai-local.js
// Aucune clé, aucun appel réel. Code d'accès : essai-local-essai-local-0
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { BASES, creerFauxNotion } from "./faux-notion.js";

const PORT = 8788, CODE = "essai-local-essai-local-0", racine = new URL("../public/", import.meta.url);
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`, t = (x) => (x ? [{ plain_text: x }] : []);
const choix = (l) => ({ multi_select: l.map((name) => ({ name })) });
const univers = [["Playlist", "🎧", "House\nTechno", "Playlist"], ["Création musicale", "🎹", "VST\nAbleton\nEffets\nGuitare"], ["IA & informatique", "💻", "Outils IA\nVeille IA\nSécurité"], ["Création vidéo", "🎬", "Veille clip\nMontage"], ["Restos", "🍽️", "Italien"], ["Permaculture", "🌱", "Jardin"], ["Travail", "💼", "Prospection"]]
  .map(([nom, icone, branches, role], i) => ({ id: id(i + 1), parent: { data_source_id: "univers" }, properties: { Nom: { title: t(nom) }, "Icône": { rich_text: t(icone) }, Ordre: { number: i + 1 }, "Rôle": { select: role ? { name: role } : null }, "Sous-branches": { rich_text: t(branches) } } }));
const genres = [["Création musicale", "VST"], ["Création musicale", "Ableton"], ["Veille clip"], ["Veille IA"], ["Veille IA", "Sécurité"], ["Création musicale"], ["Autre"], []];
const fiches = Array.from({ length: 230 }, (_, n) => ({
  id: id(1000 + n), url: "https://www.notion.so/essai" + n, created_time: new Date(1.8e12 - n * 36e5).toISOString(), parent: { data_source_id: "base" },
  blocs: n % 3 ? [] : [{ id: crypto.randomUUID(), type: "heading_3", heading_3: { rich_text: t("📝 Note de Gemini (24/12/2026 01:00)") } }, { id: crypto.randomUUID(), type: "paragraph", paragraph: { rich_text: t("Exemple de note ajoutée par une IA.") } }],
  properties: { Titre: { title: t(n % 5 ? `Artiste d'essai - Synthé libre et réglages, essai numéro ${n}` : `Un titre nettement plus long pour vérifier la coupe sur trois lignes, avec anticonstitutionnellement, essai ${n}`) }, URL: { url: n % 7 === 3 ? "https://www.facebook.com/reel/" + n : n % 4 ? "https://youtu.be/LfvnZT51H8M" : "https://youtube.com/shorts/LfvnZT51H8M" },
    Statut: { select: { name: "Référence" } }, Plateforme: { select: { name: n % 7 === 3 ? "Facebook" : "YouTube" } }, "ID source": { rich_text: t(n % 7 === 3 ? "" : "LfvnZT51H8M") }, "Chaîne / auteur": { rich_text: t("Chaîne d'essai") },
    "Résumé": { rich_text: t(n === 40 ? "compression parallèle" : "") }, Notes: { rich_text: [] }, Domaine: choix(genres[n % 8]), "Étiquettes": choix(n % 2 ? ["À tester"] : []), Playlist: choix(n % 8 === 0 ? ["House"] : []) },
}));
let panne = Number(process.env.PANNE || 0); // PANNE=2 : la 2e lecture de Sources échoue une fois
const carnet = creerFauxNotion(); // trajets, notes et photos du module Carnet
const mot = (x) => ({ rich_text: x ? [{ text: { content: x } }] : [] });
for (const [nom, moment, prix, cible, besoin, criteres, comparaison] of [["Casque de musique", "Black Friday"], ["Enceinte portable", "Black Friday"], ["Perceuse sans fil", "Pas pressé", 89], ["Lampe de bureau", "Soldes", 39.9, 30, "Travailler le soir sans éblouir.", "Intensité réglable\nPince\nPort USB", "Modèle A | 39,90 | Intensité réglable : oui ; Pince : non\nModèle B | 45 | Pince : oui"], ["Sac à dos", "Soldes"]])
  await carnet.repondre("https://api.notion.com/v1/pages", { method: "POST", body: JSON.stringify({ parent: { data_source_id: BASES.achats }, properties: { Article: { title: [{ text: { content: nom } }] }, "Moment d'achat": { select: { name: moment } }, Statut: { select: { name: "À étudier" } }, "Besoin / compatibilité": mot(besoin), "Critères": mot(criteres), Comparaison: mot(comparaison), "Prix cible (€)": { number: cible || null }, "Meilleur prix vu (€)": { number: prix || null }, "Dernière vérif": { date: prix ? { start: "2026-11-27" } : null } } }) });
for (const [texte, statut, destination] of [["Idée : une étagère au-dessus du bureau", "À classer"], ["Fiche sur le mot « chafouin »", "Proposition faite", "Petit Robert"], ["Note déjà rangée", "Classée"]])
  await carnet.repondre("https://api.notion.com/v1/pages", { method: "POST", body: JSON.stringify({ parent: { data_source_id: BASES.rapides }, properties: { Note: { title: [{ text: { content: texte } }] }, Statut: { status: { name: statut } }, "Destination proposée": mot(destination) } }) });
const un = (name) => ({ select: name ? { name } : null }), titre = (x) => ({ title: [{ text: { content: x } }] });
const ajouterFiche = (base, properties, corps) => carnet.repondre("https://api.notion.com/v1/pages", { method: "POST", body: JSON.stringify({ parent: { data_source_id: BASES[base] }, properties, children: corps ? [{ type: "paragraph", paragraph: mot(corps) }] : [] }) });
for (const [nom, texte, genre, theme, sous, niveau] of [["Prototype", "Première version qui fonctionne en partie, pour tester l'idée.", "Mot", "Numérique et informatique", "Fabrication", "Je sais"], ["Webhook", "Adresse qui déclenche une action quand on l'appelle.", "Mot", "Numérique et informatique", "Fabrication", "À revoir"], ["Aire", "Nid naturel des rapaces.", "Mot", "Nature", "", ""], ["Analyste sécurité", "Cherche les failles et définit les protections.", "Mot", "Numérique et informatique", "Métiers", "Presque"], ["Cadrer un projet", "1. Trouver un problème.\n2. Valider la demande.\n3. Prototyper.", "Méthode", "Projets et présentation", "Méthode", ""], ["Un poème d'essai", "Premier vers d'essai\nDeuxième vers d'essai", "Poème", "", "", ""]])
  await ajouterFiche("fiches", { Fiche: titre(nom), Texte: mot(texte), Genre: un(genre), "Thème": un(theme), "Sous-thème": un(sous), Niveau: un(niveau), "À retenir": mot(nom === "Aire" ? "À ne pas confondre avec « air »." : "") });
await ajouterFiche("citations", { Citation: titre("Une citation d'essai, assez longue pour vérifier qu'elle passe bien à la ligne sur un petit écran."), Auteur: mot("Autrice d'essai"), Attribution: un("À vérifier") });
await ajouterFiche("astuces", { Astuce: titre("Raccourci d'essai"), "En bref": mot("Deux touches suffisent."), "Piège à éviter": mot("Ne marche pas partout."), Domaine: un("Windows"), Source: { url: "https://exemple.fr/aide" }, Statut: un("Vérifié") });
for (const [nom, court, plus, cles, long] of [["Me présenter en 30 secondes", "Je relie les gens, les outils et les idées.", "Un exemple concret, puis une question.", "parcours, exemple, question", "Version longue d'essai, écrite dans la page."], ["Pourquoi cette idée", "Un problème vu sur le terrain.", "", "terrain, besoin"]])
  await ajouterFiche("pitchs", { Titre: titre(nom), "Version courte (mobile)": mot(court), "Développement (grand écran)": mot(plus), "Mots-clés": mot(cles), "Contexte d'usage": { multi_select: [{ name: "Entretien" }, { name: "Présentation" }] }, Univers: { multi_select: [{ name: "Portfolio" }] }, Statut: { status: { name: "Validé" } } }, long);
for (const [nom, modele, etat, date, magasin, prix, facture] of [["Écran d'essai", "Marque A 27", "En service"], ["Clavier d'essai", "Marque B", "Inutilisé", "2026-11-25", "Magasin en ligne", 24.99], ["Casque d'essai, avec un nom assez long pour passer à la ligne", "Marque C, modèle très détaillé", "En service", "2025-02-03", "Boutique", 129, "https://drive.google.com/file/d/essai/view"]])
  await ajouterFiche("materiel", { "Élément": titre(nom), "Marque et modèle": mot(modele), "État": un(etat), "Acheté le": { date: date ? { start: date } : null }, Magasin: mot(magasin), "Prix payé (€)": { number: prix || null }, Facture: { url: facture || null } });
await ajouterFiche("logiciels", { Logiciel: titre("Logiciel d'essai"), Licence: un("Freemium"), "Statut personnel": un("À tester") });
const demain = new Date(Date.now() + 864e5).toLocaleDateString("fr-CA");
await carnet.repondre("https://api.notion.com/v1/pages", { method: "POST", body: JSON.stringify({ parent: { data_source_id: BASES.trajets }, properties: { Trajet: titre("Trajet d'essai"), Statut: un("Prévu"), Dates: { date: { start: demain } } } }) });
// Tableau des projets : tout est inventé. Les dates se calculent à partir d'aujourd'hui, pour garder des retards.
const dans = (jours) => ({ date: { start: new Date(Date.now() + jours * 864e5).toISOString().slice(0, 10) } }), projets = {};
for (const [nom, statut, ici, action, revue] of [["Appli de recettes", "🛠️ Développement", "La version 0.3 est prête. On en est à l'essai sur le téléphone.", "Essayer l'ajout d'une recette avec une photo.", -1], ["Site de l'atelier", "🛠️ Développement", "Les textes sont écrits, il manque les photos.", "Choisir six photos.", -6], ["Cabane de jardin", "🛠️ Développement", "", "Mesurer le terrain.", -20], ["Jeu de cartes", "🔎 Étude", "", "Comparer trois jeux du commerce.", -30], ["Podcast du quartier", "🔎 Étude", "", "Écouter deux exemples.", -31], ["Horloge connectée", "💡 Idée", "", "Aucune pour l'instant.", -40], ["Carte des fontaines", "💡 Idée", "", "", -41], ["Robot arroseur", "🧊 Gelé", "", "", -90]])
  projets[nom] = [{ id: (await (await ajouterFiche("projets", { Projet: titre(nom), Statut: un(statut), "On en est ici": mot(ici), "Prochaine action": mot(action), "Dernière revue": dans(revue), "Page du projet": { url: "https://www.notion.so/essai" } })).json()).id }];
for (const [nom, projet, qui, priorite, echeance, statut] of [["Envoyer le devis signé", "Site de l'atelier", "David", "🔴 Urgent", -9], ["Répondre à l'imprimeur", "", "David puis IA", "🟠 Normal", -2], ["Essayer la version 0.3 sur le téléphone", "Appli de recettes", "David", "🟠 Normal"], ["Choisir entre le thème clair et le thème sombre", "Appli de recettes", "David", "🟠 Normal", 5], ["Valider les textes de la page d'accueil", "Site de l'atelier", "IA", "🟠 Normal", null, "En attente de validation"], ["Mesurer le terrain", "Cabane de jardin", "David", "🟠 Normal"], ["Demander l'avis de la mairie", "Cabane de jardin", "David", "🟠 Normal"], ["Ajouter le minuteur", "Appli de recettes", "IA", "🟠 Normal"], ["Imaginer un logo", "Appli de recettes", "David", "⚪ Plus tard"], ["Installer l'outil de sauvegarde", "", "David", "⚪ Plus tard"], ["Tâche déjà faite", "", "David", "🟠 Normal", null, "Fait"]])
  await ajouterFiche("taches", { "Tâche": titre(nom), Qui: un(qui), "Priorité": un(priorite), Statut: { status: { name: statut || "À faire" } }, "Échéance": echeance ? dans(echeance) : { date: null }, Projet: { relation: projets[projet] || [] } });
for (const [nom, jour, etat] of [["Maquette dessinée", -25], ["Première version", -18], ["Ajout des photos", -12], ["Recherche par ingrédient", -8], ["Essai par une amie", -4], ["Version 0.3 prête", -1], ["Partage d'une recette", 10, "À venir"]])
  await ajouterFiche("etapes", { "Étape": titre(nom), Date: dans(jour), "État": un(etat || "Passée"), Projet: { relation: projets["Appli de recettes"] } });
carnet.liens.set("https://maps.app.goo.gl/essai", "https://www.google.com/maps/dir/Paris/Dieppe/@49.4,1.6,9z/data=!3m1");
globalThis.fetch = async (url, o = {}) => {
  const rendu = await carnet.repondre(url, o);
  if (rendu) return rendu;
  const u = new URL(url), corps = o.body && JSON.parse(o.body), bloc = /blocks\/([^/]+)/.exec(u.pathname)?.[1], page = /pages\/(.+)/.exec(u.pathname)?.[1];
  if (u.hostname === "www.youtube.com") return Response.json({ title: "Titre d'essai", author_name: "Chaîne d'essai" });
  if (u.hostname === "api.deezer.com") return Response.json({ data: [{ title: "Synthé libre", artist: { name: "Artiste d'essai" }, album: { title: "Album d'essai" }, preview: "https://cdnt-preview.dzcdn.net/a.mp3" }] });
  if (u.hostname === "www.magasin.test-essai.fr") return new Response(`<meta property="og:title" content="Lampe | Magasin"><script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Barre lumineuse de lecture magnétique, blanc 4000 K", brand: { name: "Marque" }, mpn: "REF8956", category: "Lampes", offers: { price: "14.99", priceCurrency: "EUR" } })}</script>`, { headers: { "Content-Type": "text/html" } });
  if (u.hostname.endsWith("ferme.fr")) return new Response("", { status: 403, headers: { "Content-Type": "text/html" } });
  if (u.hostname === "i.ytimg.com") return new Response(null, { status: 404 });
  if (u.pathname.endsWith("/univers/query")) return Response.json({ results: univers });
  if (u.pathname.endsWith("/base/query")) {
    if (corps.filter) return Response.json({ results: [] });
    if (panne && --panne === 0) return Response.json({ code: "rate_limited" }, { status: 429 });
    const de = Number(corps.start_cursor || 0);
    return Response.json({ results: fiches.slice(de, de + 100), has_more: fiches.length > de + 100, next_cursor: String(de + 100) });
  }
  if (o.method === "DELETE") { for (const x of fiches) x.blocs = x.blocs.filter((b) => b.id !== bloc); return Response.json({}); }
  // Univers : création et modification, comme dans Notion.
  const ecrits = (p) => Object.fromEntries(Object.entries(p).map(([nom, v]) => [nom, v.title ? { title: t(v.title.map((m) => m.text.content).join("")) } : v.rich_text ? { rich_text: t(v.rich_text.map((m) => m.text.content).join("")) } : v]));
  if (u.pathname.endsWith("/pages") && corps?.parent?.data_source_id === "univers") {
    const neuf = { id: id(100 + univers.length), parent: corps.parent, properties: { "Rôle": { select: null }, ...ecrits(corps.properties) } };
    univers.push(neuf);
    return Response.json(neuf);
  }
  const cible = o.method === "PATCH" && univers.find((x) => x.id === page);
  if (cible && corps.properties) Object.assign(cible.properties, ecrits(corps.properties));
  const f = [...fiches, ...univers].find((x) => x.id === (bloc || page));
  if (!f) return Response.json({ code: "object_not_found" }, { status: 404 });
  if (bloc && o.method === "PATCH") {
    const nouveaux = corps.children.map((b) => ({ id: crypto.randomUUID(), type: b.type, [b.type]: { rich_text: b[b.type].rich_text.map((m) => ({ plain_text: m.text.content })) } })), apres = corps.position?.after_block?.id;
    f.blocs.splice(apres ? f.blocs.findIndex((b) => b.id === apres) + 1 : f.blocs.length, 0, ...nouveaux);
    return Response.json({ results: nouveaux });
  }
  return Response.json(bloc ? { results: f.blocs, has_more: false } : f);
};

const types = { html: "text/html; charset=utf-8", js: "text/javascript", css: "text/css", webp: "image/webp", png: "image/png", woff2: "font/woff2", webmanifest: "application/manifest+json" };
// Comme Cloudflare : la règle du carnet remplace celle de La Gare pour la politique de contenu.
const [entetes, entetesCarnet] = readFileSync(new URL("_headers", racine), "utf8").split("/carnet/*").map((t) => Object.fromEntries([...t.matchAll(/^ {2}([\w-]+): (.+)$/gm)].map((m) => [m[1], m[2]])));
const ASSETS = { async fetch(r) {
  const nom = new URL(r.url).pathname.slice(1).replace(/^((carnet|achats|equipement|notes|robert|projets)\/)?$/, "$1index.html"), duCarnet = nom.startsWith("carnet/");
  if (!/^((carnet|achats|equipement|notes|robert|projets)\/)?[\w.-]+$/.test(nom)) return new Response("", { status: 404 });
  try { return new Response(readFileSync(new URL(nom, racine)), { headers: { ...entetes, ...(duCarnet && entetesCarnet), "Content-Type": types[nom.split(".").pop()] || "text/plain" } }); } catch { return new Response("", { status: 404 }); }
} };
const env = { NOTION_TOKEN: "factice", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", ACHATS_ID: BASES.achats, MATERIEL_ID: BASES.materiel, LOGICIELS_ID: BASES.logiciels, NOTES_ID: BASES.rapides, FICHES_ID: BASES.fiches, CITATIONS_ID: BASES.citations, ASTUCES_ID: BASES.astuces, PITCHS_ID: BASES.pitchs, PROJETS_ID: BASES.projets, TACHES_ID: BASES.taches, ETAPES_ID: BASES.etapes, ASSETS };
createServer(async (req, res) => {
  const morceaux = []; for await (const m of req) morceaux.push(m);
  const r = await worker.fetch(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: morceaux.length ? Buffer.concat(morceaux) : undefined }), env);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`La Gare d'essai : http://localhost:${PORT}, code ${CODE}`));
