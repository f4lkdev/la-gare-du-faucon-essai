import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { decouper, recomposer, segments } from "../public/notes/texte.js";
import { completerLien } from "../public/partage.js";
import { BASES, creerFauxNotion, idFaux } from "./faux-notion.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test";
let faux, env, cookie;
globalThis.fetch = async (url, o) => (await faux.repondre(url, o)) || Response.json({ code: "object_not_found" }, { status: 404 });
const appeler = async (chemin, corps, plus = {}) => {
  const r = await worker.fetch(new Request(BASE + "/api/" + chemin, { method: corps ? "POST" : "GET", headers: { Cookie: cookie, Origin: BASE, ...(corps && { "Content-Type": "application/json" }), ...plus }, body: corps && JSON.stringify(corps) }), env);
  return { statut: r.status, entetes: r.headers, ...(await r.json()) };
};
const creer = (texte) => appeler("notes-rapides", { texte });
const modifier = (corps) => appeler("notes-rapides/modifier", corps);
const ouvrir = async (id) => (await appeler("notes-rapides/lire?id=" + id)).note;
const titre = () => faux.pages[0].properties.Note.title.map((m) => m.plain_text).join("");
const LONGUE = "Rendez-vous garage\nvoir https://exemple.fr/devis.\n" + "détail é ".repeat(300).trim();
test.beforeEach(async () => {
  faux = creerFauxNotion(); cookie = "";
  env = { NOTION_TOKEN: "jeton", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", NOTES_ID: BASES.rapides, ASSETS: { fetch: async () => new Response("page") } };
  cookie = (await appeler("connexion", { code: CODE })).entetes.get("Set-Cookie").split(";")[0];
});

test("un lien sans https est complété, une phrase n'est jamais prise pour un lien", () => {
  assert.equal(completerLien(" youtube.com/watch?v=a "), "https://youtube.com/watch?v=a");
  assert.equal(completerLien("Regarde https://a.fr/b."), "https://a.fr/b");
  for (const t of ["", "acheter du pain", "3.50", "bonjour.", "a@b.fr", "javascript:alert(1)"]) assert.equal(completerLien(t), "", t);
});

test("couper puis recomposer rend le même texte", () => {
  for (const t of ["court", "deux\nlignes", "x".repeat(150), "x".repeat(151), "😀".repeat(200), "Titre…\nsuite", "  avec  espaces  \nfin", LONGUE]) {
    const { titre: h, corps } = decouper(t);
    assert.ok(Array.from(h).length <= 151);
    assert.equal(recomposer(h, corps), t.trim());
  }
  assert.equal(recomposer("Courses", "lait"), "Courses\nlait"); // écrite dans Notion : le titre n'est pas perdu
});

test("les liens d'une note deviennent cliquables, sans la ponctuation", () => {
  assert.deepEqual(segments("Voir www.a.fr/b, puis http://c.fr."), [{ texte: "Voir " }, { texte: "www.a.fr/b", lien: "https://www.a.fr/b" }, { texte: ", puis " }, { texte: "http://c.fr", lien: "http://c.fr/" }, { texte: "." }]);
  assert.deepEqual(segments("javascript:alert(1)"), [{ texte: "javascript:alert(1)" }]);
});

test("sans connexion ou depuis un autre site, rien n'est lu ni écrit", async () => {
  assert.equal((await appeler("notes-rapides", { texte: "a" }, { Origin: "https://pirate.test" })).statut, 403);
  cookie = "";
  for (const [c, corps] of [["notes-rapides"], ["notes-rapides/lire?id=x"], ["notes-rapides", { texte: "a" }], ["notes-rapides/modifier", { id: "x" }]]) assert.equal((await appeler(c, corps)).statut, 401);
  assert.equal(faux.appels.length, 0);
});

test("une note sans lien est gardée, courte dans le titre, longue dans la page", async () => {
  const r = await creer("  Penser aux pneus  ");
  assert.equal(r.statut, 201);
  assert.equal(titre(), "Penser aux pneus");
  assert.equal(faux.pages[0].blocs.length, 0);
  assert.equal(faux.pages[0].properties.Statut.status.name, "À classer");
  const { note } = await creer(LONGUE);
  assert.equal(note.titre, "Rendez-vous garage…");
  assert.equal((await ouvrir(note.id)).texte, LONGUE);
  assert.ok(faux.pages[1].blocs[0].paragraph.rich_text.some((m) => m.href === "https://exemple.fr/devis"));
});

test("une note vide ou trop longue est refusée, un texte au maximum passe", async () => {
  for (const t of ["", "  \n ", null, 3, "a".repeat(10001)]) assert.equal((await creer(t)).statut, 400);
  const max = "ligne\n".repeat(1666) + "fin", { statut, note } = await creer(max);
  assert.equal(statut, 201);
  assert.equal((await modifier({ id: note.id, avant: max, texte: max + "!" })).statut, 200);
  assert.equal((await creer(("https://a.fr/b\n").repeat(600))).statut, 201); // plus de 100 liens
});

test("la liste montre les notes à classer, pas celles déjà classées", async () => {
  await creer("Une"); await creer("Deux");
  faux.pages[0].properties.Statut.status.name = "Classée";
  assert.deepEqual((await appeler("notes-rapides")).notes.map((n) => n.titre), ["Deux"]);
});

test("modifier remplace le texte, dans les deux sens", async () => {
  const { note } = await creer("Une ligne");
  assert.equal((await modifier({ id: note.id, avant: "Une ligne", texte: LONGUE })).statut, 200);
  assert.equal((await ouvrir(note.id)).texte, LONGUE);
  assert.equal((await modifier({ id: note.id, avant: LONGUE, texte: "Court" })).statut, 200);
  assert.equal((await ouvrir(note.id)).texte, "Court");
  assert.equal(faux.pages[0].blocs.length, 0);
});

test("une note changée ailleurs, ou qui contient autre chose que du texte, n'est pas écrasée", async () => {
  const { note } = await creer("Avant");
  faux.pages[0].properties.Note.title = [{ plain_text: "Changée dans Notion" }];
  assert.equal((await modifier({ id: note.id, avant: "Avant", texte: "Après" })).statut, 409);
  faux.pages[0].blocs.push({ id: idFaux(7), type: "image", image: {} });
  const lue = await ouvrir(note.id);
  assert.equal(lue.modifiable, false);
  assert.equal((await modifier({ id: note.id, avant: lue.texte, texte: "Après" })).statut, 409);
  assert.equal(titre(), "Changée dans Notion");
});

test("une coupure pendant la modification ne perd aucun texte", async () => {
  const { note } = await creer(LONGUE);
  faux.panne = (m) => m === "DELETE";
  assert.equal((await modifier({ id: note.id, avant: LONGUE, texte: "neuf\ntexte" })).statut, 502);
  faux.panne = null;
  const { texte } = await ouvrir(note.id);
  assert.ok(texte.includes("neuf\ntexte") && texte.includes(LONGUE));
});

test("supprimer met à la corbeille, et seulement dans la base des notes", async () => {
  const { note } = await creer("À jeter");
  assert.equal((await modifier({ id: note.id, supprimer: true })).statut, 200);
  assert.equal(faux.pages[0].in_trash, true);
  assert.equal((await modifier({ id: note.id, supprimer: true })).statut, 404);
  await creer("Ailleurs"); faux.pages[1].parent.data_source_id = BASES.achats;
  assert.equal((await modifier({ id: faux.pages[1].id, supprimer: true })).statut, 404);
  assert.equal(faux.pages[1].in_trash, undefined);
  assert.equal((await modifier({ id: "../users", supprimer: true })).statut, 400);
});

test("une base non partagée ou non configurée est expliquée", async () => {
  env.NOTES_ID = idFaux(999);
  for (const r of [await appeler("notes-rapides"), await creer("a")]) { assert.equal(r.statut, 502); assert.match(r.erreur, /Notes rapides/); }
  delete env.NOTES_ID;
  assert.equal((await creer("a")).statut, 500);
});
