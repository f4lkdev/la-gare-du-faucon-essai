import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { lirePartage, nettoyerTitre, simplifierLien, identifier, extraireLien, cleNom, miniatureSure, estVertical } from "../public/partage.js";
import { devinerMorceau } from "../public/classement.js";
import { ICONES, MODELES } from "../public/modeles.js";
import { aUnTrace, NOMS } from "../public/icones.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test", ID = "LfvnZT51H8M";
const env = { NOTION_TOKEN: "jeton-factice", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", ASSETS: { fetch: async () => new Response("page") } };
const vraiDelai = setTimeout; globalThis.setTimeout = (f) => vraiDelai(f, 0); // pas d'attente dans les tests
let confond = false, pannesApres = Infinity, sansColonne = null, coupure = false;
const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const brut = (rt) => (rt || []).map((m) => ({ ...m, plain_text: m.text?.content ?? m.plain_text }));
const texte = (t) => [{ plain_text: t }];
let numero = 5000; const enBloc = (b) => ({ id: id(++numero), type: b.type, [b.type]: { rich_text: brut(b[b.type].rich_text) } });
const unUnivers = (n, nom, branches, role) => ({ id: id(n), parent: { data_source_id: "univers" }, properties: { Nom: { title: texte(nom) }, "Icône": { rich_text: texte("⭐") }, Ordre: { number: n }, "Sous-branches": { rich_text: texte(branches.join("\n")) }, "Rôle": { select: role ? { name: role } : null } } });
const fiche = (n, domaines, playlists = []) => ({ id: id(n), parent: { data_source_id: "base" }, properties: { Domaine: { multi_select: domaines.map((name) => ({ name })) }, Playlist: { multi_select: playlists.map((name) => ({ name })) } } });
let appels = [], existants = [], statutNotion = 200, pages = [], suite = 100;
const depart = () => [unUnivers(1, "Playlist", ["House", "Techno"], "Playlist"), unUnivers(2, "Création musicale", ["VST", "Guitare"]), unUnivers(3, "Nature", ["Low-tech", "Jardin"])];

// Petit Notion en mémoire : assez fidèle pour vérifier les filtres, les lots et les modifications.
globalThis.fetch = async (url, o = {}) => {
  url = String(url); const corps = o.body && JSON.parse(o.body); appels.push({ url, ...o, corps });
  if (url.startsWith("https://www.youtube.com/oembed")) return Response.json({ title: "Titre #shorts YouTube", author_name: "Chaîne" });
  if (statutNotion !== 200) return Response.json({ code: "x", message: "secret interne" }, { status: statutNotion });
  const faux = (m) => Response.json({ code: "validation_error", message: m }, { status: 400 });
  // Depuis la version 2026-12-01, une liste ne contient que le titre, sauf colonnes demandées.
  const demandees = new URL(url).searchParams.getAll("filter_properties"), chemin = new URL(url).pathname;
  const reduire = (l) => structuredClone(l).map((p) => ({ ...p, properties: Object.fromEntries(Object.entries(p.properties).filter(([k, v]) => (demandees.length ? demandees.includes(k) : v.title))) }));
  if (chemin.endsWith("/univers/query")) {
    const t = pages.filter((p) => p.parent.data_source_id === "univers" && !p.in_trash), de = Number(corps.start_cursor || 0);
    return Response.json({ results: reduire(t.slice(de, de + 2)), has_more: t.length > de + 2, next_cursor: String(de + 2) });
  }
  if (chemin.endsWith("/base/query") && !corps.filter) {
    if (demandees.includes(sansColonne)) return faux("Could not find property");
    const t = pages.filter((p) => p.parent.data_source_id === "base" && !p.in_trash), de = Number(corps.start_cursor || 0), n = corps.page_size;
    return Response.json({ results: reduire(t.slice(de, de + n)), has_more: t.length > de + n, next_cursor: t.length > de + n ? String(de + n) : null });
  }
  const blocs = /\/blocks\/([^/]+)\/children$/.exec(chemin)?.[1];
  if (blocs) {
    const p = pages.find((x) => x.id === blocs); p.blocs ||= [];
    if (o.method === "PATCH") { if (coupure) throw new Error("délai"); const nouveaux = corps.children.map(enBloc), apres = corps.position?.after_block?.id;
      p.blocs.splice(apres ? p.blocs.findIndex((b) => b.id === apres) + 1 : p.blocs.length, 0, ...nouveaux); return Response.json({ results: nouveaux }); }
    const de = Number(new URL(url).searchParams.get("start_cursor") || 0);
    return Response.json({ results: p.blocs.slice(de, de + 100), has_more: p.blocs.length > de + 100, next_cursor: String(de + 100) });
  }
  if (chemin.endsWith("/base/query")) {
    if (corps.filter.or) {
      const types = { URL: "url", "ID source": "rich_text" };
      return corps.filter.or.every((f) => f[types[f.property]]?.equals) ? Response.json({ results: reduire(existants) }) : faux("filtre");
    }
    const { property, multi_select } = corps.filter;
    if (!multi_select?.contains) return faux("filtre");
    const t = pages.filter((p) => p.parent.data_source_id === "base" && p.properties[property].multi_select.some((x) => x.name === multi_select.contains));
    return Response.json({ results: reduire(t.slice(0, corps.page_size)), has_more: t.length > corps.page_size });
  }
  if (url.endsWith("/pages") && o.method === "POST") {
    const p = { id: id(++suite), url: "https://www.notion.so/nouvelle", parent: corps.parent, properties: structuredClone(corps.properties), blocs: (corps.children || []).map(enBloc) };
    for (const v of Object.values(p.properties)) for (const t of ["title", "rich_text"]) if (v[t]) v[t] = brut(v[t]);
    if (corps.parent.data_source_id === "univers") p.properties["Rôle"] ||= { select: null }; // Notion renvoie aussi les colonnes vides
    pages.push(p); return Response.json(p);
  }
  if (o.method === "DELETE") {
    if (--pannesApres < 0) return Response.json({ code: "rate_limited" }, { status: 429 });
    const q = pages.find((x) => x.blocs?.some((b) => url.endsWith("/blocks/" + b.id))); if (!q) return Response.json({ code: "object_not_found" }, { status: 404 });
    q.blocs = q.blocs.filter((b) => !url.endsWith("/blocks/" + b.id)); return Response.json({});
  }
  const p = pages.find((x) => url.endsWith("/pages/" + x.id));
  if (!p) return Response.json({ code: "object_not_found" }, { status: 404 });
  if (o.method === "PATCH") {
    if (--pannesApres < 0) return Response.json({ code: "rate_limited" }, { status: 429 });
    if (confond) return Response.json(structuredClone(p));
    if ("in_trash" in corps) p.in_trash = corps.in_trash;
    for (const [k, v] of Object.entries(corps.properties || {})) p.properties[k] = v.title ? { title: brut(v.title) } : v.rich_text ? { rich_text: brut(v.rich_text) } : v;
  }
  return Response.json(structuredClone(p));
};
const appel = (chemin, { corps, cookie, origine = BASE, methode } = {}) => worker.fetch(new Request(BASE + chemin, {
  method: methode || (corps === undefined ? "GET" : "POST"),
  headers: { ...(cookie && { Cookie: cookie }), ...(corps !== undefined && { Origin: origine, "Content-Type": "application/json" }) },
  body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps),
}), env);
const connexion = async () => (await appel("/api/connexion", { corps: { code: CODE } })).headers.get("Set-Cookie").split(";")[0];
test.beforeEach(() => { appels = []; existants = []; statutNotion = 200; pages = depart(); suite = 100; confond = false; pannesApres = Infinity; sansColonne = null; coupure = false; });
const creations = () => appels.filter((a) => a.url.endsWith("/pages") && a.method === "POST");
const modif = async (corps, cookie) => { const r = await appel("/api/univers/modifier", { cookie: cookie || await connexion(), corps }); return { statut: r.status, ...(await r.json()) }; };
const noms = (n, col = "Domaine") => pages.find((p) => p.id === id(n)).properties[col].multi_select.map((o) => o.name);
const CHOIX = [{ id: id(2), branches: ["VST"] }];

test("sans connexion, tout est refusé et Notion n'est jamais appelé", async () => {
  for (const [c, o] of [["/api/options"], ["/api/apercu?lien=https://a.fr"], ["/api/sources", { corps: { lien: "https://a.fr", choix: CHOIX } }], ["/api/univers", { corps: { nom: "A" } }], ["/api/univers/modifier", { corps: { action: "supprimer", id: id(1) } }]]) assert.equal((await appel(c, o)).status, 401);
  for (const cookie of ["__Host-gare=9999999999." + "0".repeat(64), "__Host-gare=x", "__Host-gare="]) assert.equal((await appel("/api/options", { cookie })).status, 401);
  assert.equal(appels.length, 0);
});
test("connexion : mauvais code, cookie protégé, session expirée ou modifiée", async () => {
  for (const code of ["faux", "", null, 12, CODE + "x"]) assert.equal((await appel("/api/connexion", { corps: { code } })).status, 401);
  const r = await appel("/api/connexion", { corps: { code: CODE } });
  for (const m of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) assert.ok(r.headers.get("Set-Cookie").includes(m));
  const c = await connexion();
  assert.equal((await appel("/api/options", { cookie: c })).status, 200);
  assert.equal((await appel("/api/options", { cookie: c.replace(/=\d/, "=9") })).status, 401);
  const vrai = Date.now; Date.now = () => vrai() + 181 * 864e5;
  try { assert.equal((await appel("/api/options", { cookie: c })).status, 401); } finally { Date.now = vrai; }
});
test("autre site, corps illisible ou trop long refusés", async () => {
  const cookie = await connexion();
  assert.equal((await appel("/api/sources", { corps: {}, cookie, origine: "https://pirate.test" })).status, 403);
  for (const corps of ["{", "null", "[]"]) assert.equal((await appel("/api/sources", { corps, cookie })).status, 400);
  assert.equal((await appel("/api/sources", { corps: { note: "a".repeat(21000) }, cookie })).status, 413);
});
test("envoi complet : fiche correcte dans Sources", async () => {
  const cookie = await connexion();
  const r = await appel("/api/sources", { cookie, corps: { lien: `https://youtube.com/shorts/${ID}?is=abc`, titre: "Mon titre", choix: [{ id: id(1), branches: ["House"] }, { id: id(3), branches: ["Low-tech"] }], intentions: ["À étudier"], note: "n".repeat(2500) } });
  assert.equal(r.status, 201);
  const { corps, headers } = appels.find((a) => a.url.endsWith("/pages"));
  assert.equal(headers["Notion-Version"], "2026-12-01");
  assert.deepEqual(corps.parent, { type: "data_source_id", data_source_id: "base" });
  const p = corps.properties;
  assert.equal(p.Titre.title[0].text.content, "Mon titre");
  assert.equal(p.URL.url, `https://youtube.com/shorts/${ID}`);
  assert.equal(p.Statut.select.name, "À traiter"); assert.equal(p.Plateforme.select.name, "YouTube");
  assert.equal(p["ID source"].rich_text[0].text.content, ID); assert.equal(p["Chaîne / auteur"].rich_text[0].text.content, "Chaîne");
  assert.deepEqual(p.Domaine.multi_select, [{ name: "Playlist" }, { name: "Nature" }, { name: "Low-tech" }]);
  assert.deepEqual(p["Étiquettes"].multi_select, [{ name: "À étudier" }]); assert.deepEqual(p.Playlist.multi_select, [{ name: "House" }]);
  const note = corps.children[1].paragraph.rich_text;
  assert.ok(note.every((m) => m.text.content.length <= 2000)); assert.equal(note.map((m) => m.text.content).join("").length, 2500);
});
test("titre vide : celui de YouTube ; sans note : corps vide", async () => {
  await appel("/api/sources", { cookie: await connexion(), corps: { lien: "https://youtu.be/" + ID, choix: CHOIX } });
  const { corps } = appels.find((a) => a.url.endsWith("/pages"));
  assert.equal(corps.properties.Titre.title[0].text.content, "Titre YouTube"); assert.deepEqual(corps.children, []);
});
test("doublon : signalé et rien n'est créé", async () => {
  existants = [{ url: "https://www.notion.so/ancienne", properties: { Titre: { title: [{ plain_text: "ECC" }] }, Statut: { select: { name: "Référence" } } } }];
  const cookie = await connexion();
  const r = await appel("/api/sources", { cookie, corps: { lien: "https://youtu.be/" + ID, choix: CHOIX } });
  assert.equal(r.status, 409); assert.equal((await r.json()).doublon.titre, "ECC");
  assert.equal(creations().length, 0);
  assert.ok(appels.find((a) => new URL(a.url).pathname.endsWith("/query")).corps.filter.or.some((f) => f.property === "ID source" && f.rich_text.equals === ID));
  assert.equal((await (await appel("/api/apercu?lien=https://youtu.be/" + ID, { cookie })).json()).doublon.statut, "Référence");
});
test("données invalides refusées sans rien créer", async () => {
  const cookie = await connexion(), lien = "https://a.fr";
  for (const corps of [{ lien }, { lien, choix: "A" }, { lien, choix: [null] }, { lien, choix: [{ id: "../users", branches: [] }] }, { lien, choix: [...CHOIX, ...CHOIX] }, { lien: "javascript:alert(1)", choix: CHOIX }, { lien: "ftp://a.fr", choix: CHOIX }, { lien: 3, choix: CHOIX }, { lien, choix: CHOIX, intentions: ["Supprimer"] }]) {
    assert.equal((await appel("/api/sources", { cookie, corps })).status, 400, JSON.stringify(corps));
  }
  assert.equal((await appel("/api/sources", { cookie, corps: { lien, choix: [{ id: id(2), branches: ["Inconnue"] }] } })).status, 409);
  pages.push(fiche(50, ["VST"]));
  assert.equal((await appel("/api/sources", { cookie, corps: { lien, choix: [{ id: id(50), branches: [] }] } })).status, 404);
  assert.equal(creations().length, 0);
});
test("panne Notion : message clair, aucun détail interne ni clé", async () => {
  const cookie = await connexion(), journal = console.error; console.error = () => {};
  try {
    for (const [s, attendu] of [[401, 502], [404, 502], [429, 503], [500, 502]]) {
      statutNotion = s; const r = await appel("/api/options", { cookie }), t = await r.text();
      assert.equal(r.status, attendu); assert.ok(!t.includes("secret interne") && !t.includes("jeton-factice"));
    }
  } finally { console.error = journal; }
});
test("configuration absente ou code trop court : refus", async () => {
  for (const e of [{ ...env, CODE_ACCES: "" }, { ...env, CODE_ACCES: "court" }, { ...env, NOTION_TOKEN: undefined }, { ...env, UNIVERS_ID: undefined }]) assert.equal((await worker.fetch(new Request(BASE + "/api/options"), e)).status, 500);
});
test("liens et titres", () => {
  assert.deepEqual(lirePartage("?" + new URLSearchParams({ title: "72 agents #shorts // à voir", text: `https://youtube.com/shorts/${ID}?is=x` })), { recu: true, titre: "72 agents // à voir", lien: `https://youtube.com/shorts/${ID}?is=x`, note: "" });
  assert.equal(lirePartage("?" + new URLSearchParams({ title: "Idée", text: " sans lien " })).note, "sans lien");
  assert.equal(nettoyerTitre("(171) Fini les pubs! - YouTube"), "Fini les pubs!"); assert.equal(nettoyerTitre("Le C# expliqué"), "Le C# expliqué");
  assert.equal(nettoyerTitre("a".repeat(400)).length, 150);
  assert.equal(simplifierLien("https://a.fr/p?id=2&utm_source=x&fbclid=1#h"), "https://a.fr/p?id=2");
  assert.equal(extraireLien(["voir (https://a.fr/b)."]), "https://a.fr/b"); assert.equal(extraireLien(["https://a.fr/b_(c)"]), "https://a.fr/b_(c)");
  assert.equal(identifier(`https://youtube.com.pirate.test/watch?v=${ID}`).video, "");
});

test("options : univers dans l'ordre, avec leurs sous-branches", async () => {
  pages[0].properties.Ordre.number = 9;
  const o = await (await appel("/api/options", { cookie: await connexion() })).json();
  assert.deepEqual(o.univers.map((u) => u.nom), ["Création musicale", "Nature", "Playlist"]);
  assert.deepEqual(o.univers[0], { id: id(2), nom: "Création musicale", icone: "⭐", branches: ["VST", "Guitare"], playlist: false });
  assert.ok(o.intentions.includes("À étudier"));
});
test("Général : l'univers seul", async () => {
  await appel("/api/sources", { cookie: await connexion(), corps: { lien: "https://a.fr", choix: [{ id: id(2), branches: [] }] } });
  assert.deepEqual(creations()[0].corps.properties.Domaine.multi_select, [{ name: "Création musicale" }]);
});
test("créer un univers : modèle, nom pris, icône et nom refusés", async () => {
  const cookie = await connexion(), creer = (corps) => appel("/api/univers", { cookie, corps });
  const r = await creer({ nom: "Sport, collectif", icone: "⚽", branches: ["Exercices", "jardin"] });
  assert.equal(r.status, 201);
  assert.deepEqual((await r.json()).univers, { id: id(101), nom: "Sport collectif", icone: "⚽", branches: ["Exercices"], playlist: false });
  assert.equal(creations()[0].corps.properties.Ordre.number, 4);
  for (const nom of ["nature", "VST", "low tech"]) assert.equal((await creer({ nom, icone: "⭐" })).status, 409, nom);
  for (const c of [{ nom: "", icone: "⭐" }, { nom: "General", icone: "⭐" }, { nom: "x".repeat(61), icone: "⭐" }, { nom: "Ok", icone: "<b>" }, { nom: "Ok", icone: "⭐", branches: "a" }, { nom: "Ok", icone: "⭐", branches: [3] }]) assert.equal((await creer(c)).status, 400, JSON.stringify(c));
  assert.equal(creations().length, 1);
});
test("sous-branches : ajouter, retirer, noms déjà pris", async () => {
  assert.deepEqual((await modif({ action: "ajouter-branche", id: id(2), nom: "Batterie" })).univers.branches, ["VST", "Guitare", "Batterie"]);
  assert.equal((await modif({ action: "ajouter-branche", id: id(2), nom: "JARDIN" })).statut, 409);
  assert.equal((await modif({ action: "ajouter-branche", id: id(1), nom: "Guitare" })).statut, 200, "Playlist a sa propre colonne");
  pages.push(fiche(50, ["Création musicale", "VST"]));
  assert.deepEqual((await modif({ action: "retirer-branche", id: id(2), branche: "VST" })).univers.branches, ["Guitare", "Batterie"]);
  assert.deepEqual(noms(50), ["Création musicale", "VST"], "la fiche garde son classement");
});
test("renommer : seules les bonnes fiches changent, par lots", async () => {
  for (let i = 0; i < 60; i++) pages.push(fiche(200 + i, ["Création musicale", "VST"], ["House"]));
  pages.push(fiche(300, ["Nature", "Jardin"], ["House"]));
  const cookie = await connexion(), corps = { action: "renommer-branche", id: id(2), branche: "VST", nom: "Plugins" };
  let r, tours = 0;
  do {
    const avant = appels.length; r = await modif(corps, cookie); tours++;
    assert.ok(appels.length - avant < 45, "sous la limite de Cloudflare");
  } while (r.reste);
  assert.equal(tours, 3); assert.deepEqual(r.univers.branches, ["Plugins", "Guitare"]);
  for (let i = 0; i < 60; i++) { assert.deepEqual(noms(200 + i), ["Création musicale", "Plugins"]); assert.deepEqual(noms(200 + i, "Playlist"), ["House"]); }
  assert.deepEqual(noms(300), ["Nature", "Jardin"]);
  while ((await modif({ action: "renommer-branche", id: id(1), branche: "House", nom: "House 90s" }, cookie)).reste);
  assert.deepEqual(noms(300, "Playlist"), ["House 90s"]); assert.deepEqual(noms(300), ["Nature", "Jardin"]);
  assert.equal((await modif({ action: "renommer", id: id(3), nom: "Terre" }, cookie)).univers.nom, "Terre");
  assert.deepEqual(noms(300), ["Terre", "Jardin"]);
});
test("renommer : refus sans rien modifier", async () => {
  pages.push(fiche(50, ["Création musicale", "VST"]));
  for (const [c, s] of [[{ branche: "VST", nom: "vst" }, 400], [{ branche: "VST", nom: "Jardin" }, 409], [{ branche: "VST", nom: "Guitare" }, 409], [{ branche: "Absente", nom: "X" }, 404], [{ branche: "VST", nom: " " }, 400]]) assert.equal((await modif({ action: "renommer-branche", id: id(2), ...c })).statut, s, JSON.stringify(c));
  assert.ok(!appels.some((a) => a.method === "PATCH"));
});
test("supprimer : corbeille, et les fiches ne bougent pas", async () => {
  pages.push(fiche(50, ["Nature", "Jardin"]));
  assert.equal((await modif({ action: "supprimer", id: id(3) })).supprime, true);
  assert.deepEqual(appels.filter((a) => a.method === "PATCH").map((a) => a.corps), [{ in_trash: true }]);
  assert.deepEqual(noms(50), ["Nature", "Jardin"]);
  assert.equal((await modif({ action: "supprimer", id: id(3) })).statut, 404);
});
test("impossible de toucher à une fiche en la faisant passer pour un univers", async () => {
  pages.push(fiche(50, ["Nature"]));
  for (const action of ["supprimer", "renommer", "icone", "ajouter-branche"]) assert.equal((await modif({ action, id: id(50), nom: "X", icone: "⭐" })).statut, 404);
  assert.equal((await modif({ action: "supprimer", id: "../databases/x" })).statut, 400);
  assert.equal((await modif({ action: "effacer-tout", id: id(1) })).statut, 400);
  assert.ok(!appels.some((a) => a.method === "PATCH"));
});
test("ordre : seuls les univers déplacés sont modifiés", async () => {
  assert.equal((await modif({ action: "ordonner", ids: [id(2), id(1), id(3)] })).ok, true);
  assert.equal(appels.filter((a) => a.method === "PATCH").length, 2);
  for (const ids of [[id(1)], [id(1), id(1), id(3)], [id(1), id(2), id(9)], "x"]) assert.equal((await modif({ action: "ordonner", ids })).statut, 409);
});
test("comparaison des noms", () => {
  assert.equal(cleNom("Low-Tech"), cleNom("low tech")); assert.equal(cleNom("Électronique"), "electronique");
  assert.notEqual(cleNom("🎧"), cleNom("🎹")); assert.notEqual(cleNom("日本"), cleNom("中国"));
});
test("renommage interrompu : rien n'est perdu et la reprise termine", async () => {
  for (let i = 0; i < 40; i++) pages.push(fiche(200 + i, ["Création musicale", "VST"]));
  const cookie = await connexion(), corps = { action: "renommer-branche", id: id(2), branche: "VST", nom: "Plugins" }, journal = console.error;
  pannesApres = 10; console.error = () => {};
  try { assert.equal((await modif(corps, cookie)).statut, 503); } finally { console.error = journal; }
  const faites = [...Array(40).keys()].filter((i) => noms(200 + i).includes("Plugins")).length;
  assert.equal(faites, 10); assert.ok(pages[1].properties["Sous-branches"].rich_text[0].plain_text.includes("VST"), "l'ancien nom reste tant que ce n'est pas fini");
  for (let i = 0; i < 40; i++) assert.equal(noms(200 + i).length, 2);
  pannesApres = Infinity; let r; do r = await modif(corps, cookie); while (r.reste);
  for (let i = 0; i < 40; i++) assert.deepEqual(noms(200 + i), ["Création musicale", "Plugins"]);
});
test("Notion garde l'ancien nom : on s'arrête sans changer l'univers", async () => {
  pages.push(fiche(50, ["Création musicale", "VST"])); confond = true;
  assert.equal((await modif({ action: "renommer-branche", id: id(2), branche: "VST", nom: "V.S.T" })).statut, 409);
  assert.equal(appels.filter((a) => a.method === "PATCH").length, 1);
});
test("colonne absente : erreur claire, jamais d'univers vides ni de faux renommage", async () => {
  const journal = console.error; console.error = () => {};
  try {
    delete pages[1].properties["Sous-branches"];
    assert.equal((await appel("/api/options", { cookie: await connexion() })).status, 502);
    pages = depart(); const f = fiche(50, ["Création musicale", "VST"]); pages.push(f);
    const vrai = globalThis.fetch;
    globalThis.fetch = async (u, o) => { const r = await vrai(u, o); if (!String(u).includes("/base/query")) return r; const j = await r.json(); j.results.forEach((p) => { p.properties = {}; }); return Response.json(j); };
    try { assert.equal((await modif({ action: "renommer-branche", id: id(2), branche: "VST", nom: "Plugins" })).statut, 502); } finally { globalThis.fetch = vrai; }
    assert.ok(!appels.some((a) => a.method === "PATCH"));
  } finally { console.error = journal; }
});
test("aucun univers choisi : la source est gardée sans classement", async () => {
  const r = await appel("/api/sources", { cookie: await connexion(), corps: { lien: "https://a.fr/page", titre: "Libre", choix: [] } });
  assert.equal(r.status, 201);
  const p = creations()[0].corps.properties;
  assert.deepEqual(p.Domaine.multi_select, []); assert.deepEqual(p.Playlist.multi_select, []); assert.equal(p.Statut.select.name, "À traiter");
});
test("annuler : sous-branche remise à sa place, univers sorti de la corbeille sauf si un nom est repris", async () => {
  await modif({ action: "retirer-branche", id: id(2), branche: "VST" });
  const r = await modif({ action: "ajouter-branche", id: id(2), nom: "VST", position: 0 });
  assert.deepEqual(r.univers.branches, ["VST", "Guitare"]);
  await modif({ action: "supprimer", id: id(2) }); assert.equal(pages[1].in_trash, true);
  await modif({ action: "ajouter-branche", id: id(3), nom: "Guitare" });
  assert.equal((await modif({ action: "restaurer", id: id(2) })).statut, 409); assert.equal(pages[1].in_trash, true);
  await modif({ action: "retirer-branche", id: id(3), branche: "Guitare" });
  const s = await modif({ action: "restaurer", id: id(2) });
  assert.equal(s.statut, 200); assert.equal(s.univers.nom, "Création musicale"); assert.equal(pages[1].in_trash, false);
  pages.push(fiche(50, ["Travail"])); assert.equal((await modif({ action: "restaurer", id: id(50) })).statut, 404);
});
test("miniature : grande si elle existe, moyenne sinon, en couverture de la fiche", async () => {
  const cookie = await connexion(), vrai = globalThis.fetch, image = (t) => `https://i.ytimg.com/vi/${ID}/${t}.jpg`;
  try {
    for (const [reponse, attendue] of [[() => new Response(null), "maxresdefault"], [() => new Response(null, { status: 404 }), "hqdefault"], [() => { throw new Error("coupure"); }, "hqdefault"]]) {
      globalThis.fetch = async (u, o) => (String(u).startsWith("https://i.ytimg.com/") ? reponse() : vrai(u, o));
      appels = [];
      const a = await (await appel(`/api/apercu?lien=https://youtube.com/shorts/${ID}`, { cookie })).json();
      assert.equal(a.miniature, image(attendue)); assert.ok(miniatureSure(a.miniature));
      assert.equal((await appel("/api/sources", { cookie, corps: { lien: `https://youtube.com/shorts/${ID}`, choix: [] } })).status, 201);
      assert.deepEqual(creations()[0].corps.cover, { type: "external", external: { url: image(attendue) } });
    }
  } finally { globalThis.fetch = vrai; }
});
test("autre plateforme : ni miniature ni couverture", async () => {
  const cookie = await connexion(), lien = "https://www.instagram.com/reel/abc/";
  assert.equal((await (await appel("/api/apercu?lien=" + lien, { cookie })).json()).miniature, "");
  await appel("/api/sources", { cookie, corps: { lien, titre: "Reel", choix: [] } });
  assert.ok(!("cover" in creations()[0].corps)); assert.ok(!appels.some((a) => a.url.includes("ytimg")));
});
test("la page n'accepte que les miniatures de YouTube, et repère les Shorts", () => {
  for (const a of ["", undefined, `http://i.ytimg.com/vi/${ID}/hqdefault.jpg`, `https://i.ytimg.com.pirate.test/vi/${ID}/hqdefault.jpg`, `https://i.ytimg.com/vi/${ID}/hqdefault.jpg?x`, "javascript:alert(1)"]) assert.equal(miniatureSure(a), false);
  assert.equal(estVertical(`https://youtube.com/shorts/${ID}`), true); assert.equal(estVertical(`https://youtu.be/${ID}`), false); assert.equal(estVertical("x"), false);
});
test("chaque icône proposée a son dessin et son nom", () => {
  for (const i of [...ICONES, ...MODELES.map((m) => m.icone)]) assert.ok(aUnTrace(i) && NOMS[i], i);
});
test("chaque fichier demandé par la page est bien dans public/", () => {
  const lire = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
  const demandes = [...lire("index.html").matchAll(/(?:src|href)="([^":#]+)"/g), ...lire("style.css").matchAll(/url\(([^)]+)\)/g), ...lire("manifest.webmanifest").matchAll(/"src": "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(demandes.includes("avatar.webp") && demandes.includes("jost.woff2"));
  for (const f of [...demandes, "jost-licence.txt"]) assert.ok(existsSync(new URL("../public/" + f, import.meta.url)), f);
});

// --- Bibliothèque ---
const video = (n, o = {}) => ({ id: id(n), url: "https://www.notion.so/f" + n, created_time: "2026-12-24T02:00:00.000Z", parent: { data_source_id: "base" }, blocs: o.blocs, properties: {
  Titre: { title: texte("Vidéo " + n) }, URL: { url: "url" in o ? o.url : "https://youtu.be/" + ID }, Statut: { select: o.statut ? { name: o.statut } : null }, Plateforme: { select: o.plateforme === null ? null : { name: o.plateforme || "YouTube" } },
  "ID source": { rich_text: texte(o.source ?? ID) }, "Chaîne / auteur": { rich_text: texte("Chaîne") }, "Résumé": { rich_text: texte("Résumé") }, Notes: { rich_text: texte(o.notes || "") },
  Domaine: { multi_select: [{ name: "VST" }] }, "Étiquettes": { multi_select: [{ name: "À tester" }] }, Playlist: { multi_select: [] } } });
const sansId = (l) => l.map(({ id: _, ...n }) => n);
const lireJson = async (chemin, cookie, corps) => { const r = await appel(chemin, { cookie, corps }); return { statut: r.status, ...(await r.json()) }; };

test("bibliothèque et notes : connexion obligatoire", async () => {
  for (const [c, corps] of [["/api/bibliotheque"], ["/api/notes?id=" + id(200)], ["/api/notes", { id: id(200), texte: "a" }]]) assert.equal((await appel(c, { corps })).status, 401);
  assert.equal(appels.length, 0);
});
test("bibliothèque : paquets de 100, récentes d'abord, fiches complètes", async () => {
  const cookie = await connexion();
  for (let i = 0; i < 150; i++) pages.push(video(200 + i));
  const a = await lireJson("/api/bibliotheque", cookie), b = await lireJson("/api/bibliotheque?suite=" + a.suite, cookie);
  assert.equal(a.fiches.length, 100); assert.equal(b.fiches.length, 50); assert.equal(b.suite, null);
  assert.equal(new Set([...a.fiches, ...b.fiches].map((f) => f.id)).size, 150);
  assert.deepEqual(appels.at(-1).corps.sorts, [{ timestamp: "created_time", direction: "descending" }]);
  assert.deepEqual(a.fiches[0], { id: id(200), titre: "Vidéo 200", lien: "https://youtu.be/" + ID, notion: "https://www.notion.so/f200", plateforme: "YouTube", video: ID, chaine: "Chaîne", resume: "Résumé", notes: "", domaines: ["VST"], playlists: [], intentions: ["À tester"], ajout: "2026-12-24T02:00:00.000Z" });
});
test("bibliothèque : écartées absentes, identifiant YouTube contrôlé", async () => {
  pages.push(video(200, { statut: "Écarté" }), video(201, { plateforme: "Facebook", url: "https://fb.watch/x", source: "12345678901" }), video(202, { source: "" }), video(203, { source: "../../../x", url: null }), video(204, { plateforme: null, url: "javascript:alert(1)", source: "" }));
  const { fiches } = await lireJson("/api/bibliotheque", await connexion());
  assert.deepEqual(fiches.map((f) => f.video), ["", ID, "", ""]);
  assert.equal(fiches[3].lien, "", "un lien qui n'est pas http est écarté"); assert.equal(fiches[2].lien, "");
});
test("bibliothèque : sans colonne Notes elle s'ouvre, sans Domaine elle s'arrête", async () => {
  const cookie = await connexion(), journal = console.error; console.error = () => {};
  try {
    pages.push(video(200)); sansColonne = "Notes"; delete pages.at(-1).properties.Notes;
    const r = await lireJson("/api/bibliotheque", cookie); assert.equal(r.statut, 200); assert.equal(r.fiches[0].notes, "");
    delete pages.at(-1).properties.Domaine; sansColonne = null;
    assert.equal((await lireJson("/api/bibliotheque", cookie)).statut, 502);
  } finally { console.error = journal; }
  const avant = appels.length;
  for (const s of ["a b", "x".repeat(600)]) assert.equal((await lireJson("/api/bibliotheque?suite=" + encodeURIComponent(s), cookie)).statut, 400);
  assert.equal(appels.length, avant);
});
test("notes : partage, ajout long, IA, et plus de 100 blocs", async () => {
  const cookie = await connexion(), b = (type, t) => ({ id: id(++numero), type, [type]: { rich_text: texte(t) } });
  await appel("/api/sources", { cookie, corps: { lien: "https://a.fr", titre: "T", choix: [], note: "au départ" } });
  const p = pages.at(-1); assert.equal(p.properties.Notes.rich_text[0].plain_text, "au départ");
  p.blocs.push(b("heading_2", "Analyse"), ...Array.from({ length: 120 }, (_, i) => b("paragraph", "ligne " + i)), b("heading_3", "📝 Note de Gemini (24/12/2026 01:00)"), b("paragraph", "un"), b("paragraph", "deux"), b("divider", ""), b("paragraph", "hors note"));
  const avant = structuredClone(p.blocs), long = "é".repeat(2500);
  const r = await lireJson("/api/notes", cookie, { id: p.id, texte: "  " + long + " " });
  assert.equal(r.statut, 201); assert.equal(r.copie, true); assert.equal(r.note.texte, long); assert.match(r.note.date, /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/);
  assert.deepEqual(p.blocs.slice(0, avant.length), avant, "les blocs existants ne bougent pas");
  assert.equal(appels.filter((a) => a.method === "PATCH" && a.url.includes("/blocks/")).length, 1);
  assert.deepEqual(sansId((await lireJson("/api/notes?id=" + p.id, cookie)).notes), [{ qui: "David", date: "au partage", texte: "au départ" }, { qui: "Gemini", date: "24/12/2026 01:00", texte: "un\ndeux" }, { qui: "David", date: r.note.date, texte: long }]);
  assert.equal(brut(p.properties.Notes.rich_text).map((m) => m.plain_text).join(""), "au départ\n\n" + long);
});
test("notes : heure de Paris", async () => {
  const cookie = await connexion(), vrai = Date.now; pages.push(video(200));
  Date.now = () => Date.UTC(2026, 11, 24, 2, 30);
  try { assert.equal((await lireJson("/api/notes", await connexion(), { id: id(200), texte: "a" })).note.date, "24/12/2026 03:30"); } finally { Date.now = vrai; }
});
test("notes : jamais sur une page hors de Sources, ni à la corbeille, ni invalides", async () => {
  const cookie = await connexion(); pages.push(video(200)); pages.push({ ...video(201), in_trash: true });
  for (const n of [1, 201]) {
    assert.equal((await lireJson("/api/notes?id=" + id(n), cookie)).statut, 404);
    assert.equal((await lireJson("/api/notes", cookie, { id: id(n), texte: "a" })).statut, 404);
  }
  for (const c of [{ id: id(200), texte: " " }, { id: id(200), texte: "a".repeat(10001) }, { id: id(200) }, { id: "../users", texte: "a" }]) assert.equal((await lireJson("/api/notes", cookie, c)).statut, 400);
  assert.ok(!appels.some((a) => a.url.includes("/blocks/") || a.method === "PATCH"));
});
test("notes : copie en panne, la note est gardée ; coupure, message prudent", async () => {
  const cookie = await connexion(), journal = console.error; pages.push(video(200)); console.error = () => {};
  try {
    pannesApres = 0;
    const r = await lireJson("/api/notes", cookie, { id: id(200), texte: "a" });
    assert.equal(r.statut, 201); assert.equal(r.copie, false); assert.equal(pages.at(-1).blocs.length, 2);
    coupure = true;
    const c = await lireJson("/api/notes", cookie, { id: id(200), texte: "b" });
    assert.equal(c.statut, 504); assert.match(c.erreur, /Ouvre la fiche/);
  } finally { console.error = journal; }
});
test("la page n'ouvre que le lecteur YouTube sans cookie", () => {
  const h = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
  assert.equal(/frame-src ([^;]+);/.exec(h)?.[1], "https://www.youtube-nocookie.com");
  assert.equal(/media-src ([^;]+);/.exec(h)?.[1], "https://*.dzcdn.net");
});
test("notes : listes et citations d'une note modifiée dans Notion lues en entier", async () => {
  const cookie = await connexion(), b = (type, t) => ({ id: id(++numero), type, [type]: { rich_text: texte(t) } });
  pages.push(video(200, { blocs: [b("heading_3", "📝 Note de David (24/12/2026 03:30)"), b("paragraph", "À voir :"), b("bulleted_list_item", "un"), b("numbered_list_item", "deux"), b("to_do", "trois"), b("quote", "quatre"), b("heading_2", "Analyse"), b("bulleted_list_item", "hors note")] }));
  assert.deepEqual(sansId((await lireJson("/api/notes?id=" + id(200), cookie)).notes), [{ qui: "David", date: "24/12/2026 03:30", texte: "À voir :\n• un\n• deux\n• trois\nquatre" }]);
});

const avecNotes = () => { const b = (type, t) => ({ id: id(++numero), type, [type]: { rich_text: texte(t) } });
  const p = video(200, { blocs: [b("paragraph", "avant"), b("heading_3", "📝 Note de David (24/12/2026 04:21)"), b("paragraph", "un"), b("bulleted_list_item", "deux"), b("heading_3", "📝 Note de Gemini (24/12/2026 01:00)"), b("paragraph", "analyse"), b("heading_2", "Fin")] }); pages.push(p); return p; };
const textes = (p) => p.blocs.map((b) => b[b.type].rich_text.map((m) => m.plain_text).join(""));
test("notes : modifier la sienne, sans toucher au reste", async () => {
  const cookie = await connexion(), p = avecNotes(), n = (await lireJson("/api/notes?id=" + p.id, cookie)).notes;
  const r = await lireJson("/api/notes/modifier", cookie, { id: p.id, note: n[0].id, avant: n[0].texte, texte: " corrigé " });
  assert.equal(r.statut, 200); assert.deepEqual(sansId(r.notes).map((x) => x.texte), ["corrigé", "analyse"]); assert.equal(r.notes[0].id, n[0].id);
  assert.deepEqual(textes(p), ["avant", "📝 Note de David (24/12/2026 04:21)", "corrigé", "📝 Note de Gemini (24/12/2026 01:00)", "analyse", "Fin"]);
  assert.equal(p.properties.Notes.rich_text[0].plain_text, "corrigé\n\nanalyse");
});
test("notes : supprimer la sienne, sans toucher au reste", async () => {
  const cookie = await connexion(), p = avecNotes(), n = (await lireJson("/api/notes?id=" + p.id, cookie)).notes;
  const r = await lireJson("/api/notes/modifier", cookie, { id: p.id, note: n[0].id, avant: n[0].texte, supprimer: true });
  assert.equal(r.statut, 200); assert.deepEqual(textes(p), ["avant", "📝 Note de Gemini (24/12/2026 01:00)", "analyse", "Fin"]);
  assert.equal(p.properties.Notes.rich_text[0].plain_text, "analyse");
});
test("notes : jamais celle d'une IA, ni une note changée ailleurs, ni un autre bloc", async () => {
  const cookie = await connexion(), p = avecNotes(), n = (await lireJson("/api/notes?id=" + p.id, cookie)).notes, avant = textes(p);
  for (const [c, s] of [[{ note: n[1].id, avant: "analyse", supprimer: true }, 403], [{ note: n[0].id, avant: "autre", supprimer: true }, 409], [{ note: p.blocs[0].id, avant: "avant", supprimer: true }, 404], [{ note: n[0].id, avant: n[0].texte, texte: " " }, 400], [{ avant: "x", supprimer: true }, 404]]) assert.equal((await lireJson("/api/notes/modifier", cookie, { id: p.id, ...c })).statut, s);
  assert.equal((await appel("/api/notes/modifier", { corps: { id: p.id } })).status, 401);
  assert.deepEqual(textes(p), avant);
});
test("notes : panne pendant une modification, aucun texte perdu", async () => {
  const cookie = await connexion(), p = avecNotes(), n = (await lireJson("/api/notes?id=" + p.id, cookie)).notes, journal = console.error; console.error = () => {}; pannesApres = 0;
  try { assert.equal((await lireJson("/api/notes/modifier", cookie, { id: p.id, note: n[0].id, avant: n[0].texte, texte: "neuf" })).erreur, "Le nouveau texte est écrit, mais l'ancien n'a pas pu être effacé. Les deux sont dans la note : corrige-la à nouveau."); } finally { console.error = journal; }
  for (const t of ["neuf", "un", "deux"]) assert.ok(textes(p).includes(t));
});
test("morceaux : extraits Deezer contrôlés, faux amis écartés", async () => {
  const cookie = await connexion(), vrai = globalThis.fetch, extrait = "https://cdnt-preview.dzcdn.net/a.mp3?hdnea=x"; let demande;
  const m = (artiste, titre, preview = extrait) => ({ title: titre, artist: { name: artiste }, album: { title: "Album" }, preview });
  globalThis.fetch = async (u, o) => { if (!String(u).startsWith("https://api.deezer.com/")) return vrai(u, o); demande = new URL(u); return Response.json({ data: [m("Gerti Zeumer-Peer", "Cor sincerum"), m("Dietmar Pier", "Rave"), m("Pier", "Autre", "https://pirate.test/a.mp3"), m("Pier", "Sans extrait", "")] }); };
  try {
    const r = await lireJson("/api/morceaux?q=" + encodeURIComponent("Dietmar Pier"), cookie);
    assert.equal(demande.searchParams.get("q"), "Dietmar Pier");
    assert.deepEqual(r, { statut: 200, exact: true, morceaux: [{ artiste: "Dietmar Pier", titre: "Rave", album: "Album", extrait }] });
    assert.equal((await lireJson("/api/morceaux?q=Dietmar+Pier+Colossus", cookie)).exact, false);
    assert.deepEqual((await lireJson("/api/morceaux?q=Dietmar+Kienzer", cookie)).morceaux, [], "un prénom commun ne suffit pas");
    for (const q of ["", " ", "x".repeat(201)]) assert.equal((await lireJson("/api/morceaux?q=" + q, cookie)).statut, 400);
    globalThis.fetch = async (u, o) => (String(u).startsWith("https://api.deezer.com/") ? Response.json({ error: { code: 4 } }) : vrai(u, o));
    assert.equal((await lireJson("/api/morceaux?q=a", cookie)).statut, 503);
  } finally { globalThis.fetch = vrai; }
  assert.equal((await appel("/api/morceaux?q=a")).status, 401);
});
test("artiste et titre devinés d'après le titre de la vidéo", () => {
  assert.deepEqual(devinerMorceau("DIETMAR PIER - Die volkommene sägeschranz part 1. Over out 07-12 //musique techno année 90"), { artiste: "DIETMAR PIER", titre: "Die volkommene sägeschranz part 1" });
  assert.deepEqual(devinerMorceau("Stardust – Music Sounds Better With You (Official Video) [HD]"), { artiste: "Stardust", titre: "Music Sounds Better With You" });
  assert.deepEqual(devinerMorceau("Cassius - Feeling feat. Someone"), { artiste: "Cassius", titre: "Feeling feat. Someone" });
  assert.equal(devinerMorceau("Roulé, le label de Thomas Bangalter : un disque par an"), null);
});
test("notes : jamais de contenu imbriqué effacé sans être vu", async () => {
  const cookie = await connexion(), p = avecNotes(), n = (await lireJson("/api/notes?id=" + p.id, cookie)).notes, avant = textes(p);
  p.blocs[3].has_children = true;
  for (const c of [{ supprimer: true }, { texte: "neuf" }]) { const r = await lireJson("/api/notes/modifier", cookie, { id: p.id, note: n[0].id, avant: n[0].texte, ...c }); assert.equal(r.statut, 409); assert.match(r.erreur, /Notion/); }
  assert.deepEqual(textes(p), avant);
});
