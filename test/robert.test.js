import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { chercher, exporter, melanger, pourReviser, ranger } from "../public/robert/fiches.js";
import { BASES, creerFauxNotion, idFaux } from "./faux-notion.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test";
let faux, env, cookie;
globalThis.fetch = async (url, o) => (await faux.repondre(url, o)) || Response.json({ code: "object_not_found" }, { status: 404 });
const appeler = async (chemin, corps, plus = {}) => {
  const r = await worker.fetch(new Request(BASE + "/api/" + chemin, { method: corps ? "POST" : "GET", headers: { Cookie: cookie, Origin: BASE, ...(corps && { "Content-Type": "application/json" }), ...plus }, body: corps && JSON.stringify(corps) }), env);
  return { statut: r.status, entetes: r.headers, ...(await r.json()) };
};
const creer = (corps) => appeler("robert", corps);
const lire = (p, c) => { const x = p.properties[c]; return (x.title || x.rich_text)?.map((m) => m.plain_text).join("") ?? x.select?.name ?? x.status?.name ?? x.multi_select?.map((m) => m.name) ?? x.date?.start; };
const page = (id) => faux.pages.find((p) => p.id === id);
test.beforeEach(async () => {
  faux = creerFauxNotion(); cookie = "";
  env = { NOTION_TOKEN: "jeton", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", FICHES_ID: BASES.fiches, CITATIONS_ID: BASES.citations, ASTUCES_ID: BASES.astuces, PITCHS_ID: BASES.pitchs, ASSETS: { fetch: async () => new Response("page") } };
  cookie = (await appeler("connexion", { code: CODE })).entetes.get("Set-Cookie").split(";")[0];
});

const f = (titre, plus = {}) => ({ id: titre, genre: "Mot", titre, texte: "", plus: "", auteur: "", themes: [], sous: "", occasions: [], cles: "", niveau: "", ...plus });

test("ranger : aucune fiche ne disparaît, quel que soit le rangement", () => {
  const l = [f("b", { themes: ["T"], niveau: "Je sais" }), f("a"), f("c", { genre: "Inconnu", occasions: ["Site et réseaux"] })];
  const noms = (vue) => ranger(l, vue).filter(([, x]) => x.length).map(([nom, x]) => [nom, x.map((y) => y.titre).join("")]);
  assert.deepEqual(noms("genre"), [["Mots et définitions", "ab"], ["Autres", "c"]]);
  assert.deepEqual(noms("theme"), [["T", "b"], ["Sans thème", "ac"]]);
  assert.deepEqual(noms("occasion"), [["Site et réseaux", "c"]]);
  assert.deepEqual(noms("niveau"), [["Je sais", "b"], ["Jamais révisées", "ac"]]);
});

test("chercher ignore accents, majuscules et ordre des mots", () => {
  const l = [f("Éphémère", { texte: "Qui ne dure pas" }), f("Œuvre", { auteur: "Hugo" })];
  assert.deepEqual(chercher(l, "DURE ephemere").map((x) => x.titre), ["Éphémère"]);
  assert.deepEqual(chercher(l, "oeuvre hugo").map((x) => x.titre), ["Œuvre"]);
  assert.equal(chercher(l, "rien").length, 0);
});

test("réviser commence par les moins sues, mélanger garde tout", () => {
  const l = [f("sue", { niveau: "Je sais" }), f("presque", { niveau: "Presque" }), f("neuve"), f("rouge", { niveau: "À revoir" })];
  assert.deepEqual(pourReviser(l).map((x) => x.titre), ["neuve", "rouge", "presque", "sue"]);
  assert.deepEqual(melanger(l).map((x) => x.titre).sort(), l.map((x) => x.titre).sort());
  assert.equal(exporter([f("a", { texte: "t", cles: "k" }), f("b")]), "a\nt\nMots-clés : k\n\nb");
});

test("sans connexion ou depuis un autre site, rien n'est lu ni écrit", async () => {
  assert.equal((await appeler("robert", { genre: "Mot", titre: "a" }, { Origin: "https://pirate.test" })).statut, 403);
  cookie = "";
  for (const [c, corps] of [["robert"], ["robert/lire?id=x"], ["robert", { titre: "a" }], ["robert/niveau", { id: "x" }]]) assert.equal((await appeler(c, corps)).statut, 401);
  assert.equal(faux.appels.length, 0);
});

test("chaque genre arrive dans sa base, avec ses règles", async () => {
  const mot = await creer({ genre: "Mot", titre: " Aire ", texte: "Un nid\nen hauteur", theme: "Nature, oiseaux", occasion: "Entretien" });
  assert.equal(mot.statut, 201);
  assert.deepEqual([mot.fiche.titre, mot.fiche.texte, mot.fiche.themes, mot.fiche.occasions], ["Aire", "Un nid\nen hauteur", ["Nature oiseaux"], ["Entretien"]]);
  const cit = await creer({ genre: "Citation", titre: "Une phrase", texte: "Elle me parle", auteur: "Quelqu'un" }), pc = page(cit.fiche.id);
  assert.equal(pc.parent.data_source_id, BASES.citations);
  assert.deepEqual([lire(pc, "Attribution"), lire(pc, "Auteur"), lire(pc, "Pourquoi je la garde")], ["À vérifier", "Quelqu'un", "Elle me parle"]);
  const sp = await creer({ genre: "Speech", titre: "Me présenter", texte: "Bonjour", occasion: "Entretien" }), pp = page(sp.fiche.id);
  assert.equal(pp.parent.data_source_id, BASES.pitchs);
  assert.deepEqual([lire(pp, "Statut"), lire(pp, "Contexte d'usage")], ["Brouillon", ["Entretien"]]);
  assert.deepEqual((await appeler("robert")).fiches.map((x) => x.genre), ["Mot", "Citation", "Speech"]);
});

test("une saisie vide, trop longue ou inconnue est refusée ; un texte au maximum passe", async () => {
  for (const c of [{ genre: "Mot", titre: "  " }, { genre: "Autre", titre: "a" }, { genre: "Mot", titre: "a", occasion: "Fête" }, { genre: "Mot", titre: "a", texte: "x".repeat(10001) }, { genre: "Mot", titre: "a", theme: "x".repeat(61) }]) assert.equal((await creer(c)).statut, 400);
  const long = "é".repeat(10000);
  assert.equal((await creer({ genre: "Poème", titre: "a", texte: long })).fiche.texte, long);
});

test("le niveau est gardé dans la bonne colonne de chaque base", async () => {
  const mot = (await creer({ genre: "Mot", titre: "a" })).fiche, sp = (await creer({ genre: "Speech", titre: "b" })).fiche;
  assert.equal((await appeler("robert/niveau", { id: mot.id, niveau: "Presque" })).fiche.niveau, "Presque");
  assert.match(lire(page(mot.id), "Révisée le"), /^\d{4}-\d\d-\d\d$/);
  assert.equal((await appeler("robert/niveau", { id: sp.id, niveau: "Je sais" })).statut, 200);
  assert.equal(lire(page(sp.id), "Révision"), "Je sais");
  assert.equal(page(sp.id).properties.Niveau.select, null);
  assert.equal((await appeler("robert/niveau", { id: mot.id, niveau: "Expert" })).statut, 400);
});

test("une page d'une autre base ou à la corbeille n'est ni lue ni changée", async () => {
  const { id } = (await creer({ genre: "Mot", titre: "a" })).fiche;
  page(id).parent.data_source_id = BASES.rapides;
  for (const r of [await appeler("robert/niveau", { id, niveau: "Je sais" }), await appeler("robert/lire?id=" + id)]) assert.equal(r.statut, 404);
  page(id).parent.data_source_id = BASES.fiches; page(id).in_trash = true;
  assert.equal((await appeler("robert/niveau", { id, niveau: "Je sais" })).statut, 404);
  assert.equal((await appeler("robert/lire?id=../users")).statut, 400);
});

test("la version longue écrite dans la page est lue, le reste est signalé", async () => {
  const { id } = (await creer({ genre: "Speech", titre: "a" })).fiche;
  assert.deepEqual([(await appeler("robert/lire?id=" + id)).long, (await appeler("robert/lire?id=" + id)).incomplet], ["", false]);
  page(id).blocs.push({ id: idFaux(1), type: "paragraph", paragraph: { rich_text: [{ plain_text: "Version longue" }] } }, { id: idFaux(2), type: "image", image: {} });
  const r = await appeler("robert/lire?id=" + id);
  assert.deepEqual([r.long, r.incomplet], ["Version longue", true]);
});

test("une base pas connectée est nommée, les autres s'affichent ; les archivés restent cachés", async () => {
  await creer({ genre: "Mot", titre: "a" });
  const sp = (await creer({ genre: "Speech", titre: "b" })).fiche;
  page(sp.id).properties.Statut.status.name = "Archivé";
  env.CITATIONS_ID = idFaux(999);
  const r = await appeler("robert");
  assert.deepEqual(r.fiches.map((x) => x.titre), ["a"]);
  assert.equal(r.soucis.length, 1); assert.match(r.soucis[0], /« Citations ».*connexion/);
  const c = await creer({ genre: "Citation", titre: "x" });
  assert.equal(c.statut, 502); assert.match(c.erreur, /« Citations »/);
  for (const k of ["FICHES_ID", "ASTUCES_ID", "PITCHS_ID"]) env[k] = idFaux(999);
  assert.equal((await appeler("robert")).statut, 502);
});

test("plus de 100 fiches : toutes les pages sont lues", async () => {
  for (let i = 0; i < 130; i++) await creer({ genre: "Mot", titre: "m" + i });
  assert.equal((await appeler("robert")).fiches.length, 130);
});
