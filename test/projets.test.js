import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { attendDavid, enRetard, nomStatut, ranger } from "../public/projets/tri.js";
import { BASES, creerFauxNotion } from "./faux-notion.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test";
let faux, env, cookie;
globalThis.fetch = async (url, o) => (await faux.repondre(url, o)) || Response.json({ code: "object_not_found" }, { status: 404 });
const appeler = async (chemin, corps) => {
  const r = await worker.fetch(new Request(BASE + "/api/" + chemin, { method: corps ? "POST" : "GET", headers: { Cookie: cookie, Origin: BASE, ...(corps && { "Content-Type": "application/json" }) }, body: corps && JSON.stringify(corps) }), env);
  return { statut: r.status, entetes: r.headers, ...(await r.json()) };
};
const mot = (x) => ({ rich_text: [{ text: { content: x } }] }), titre = (x) => ({ title: [{ text: { content: x } }] }), un = (name) => ({ select: { name } });
const ajouter = async (base, properties) => (await (await faux.repondre("https://api.notion.com/v1/pages", { method: "POST", body: JSON.stringify({ parent: { data_source_id: BASES[base] }, properties }) })).json()).id;
test.beforeEach(async () => {
  faux = creerFauxNotion(); cookie = "";
  env = { NOTION_TOKEN: "jeton", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", PROJETS_ID: BASES.projets, TACHES_ID: BASES.taches, ETAPES_ID: BASES.etapes, ASSETS: { fetch: async () => new Response("page") } };
  cookie = (await appeler("connexion", { code: CODE })).entetes.get("Set-Cookie").split(";")[0];
});

const JOUR = "2026-12-25", t = (nom, plus = {}) => ({ nom, qui: "David", statut: "À faire", priorite: "🟠 Normal", echeance: "", projets: [], ...plus });
const noms = (l) => l.map((x) => x.nom);

test("ce qui m'attend : retards en tête, puis priorité, puis échéance", () => {
  const a = attendDavid([t("b"), t("proche", { echeance: "2026-12-26" }), t("urgent", { priorite: "🔴 Urgent" }), t("retard 2", { echeance: "2026-12-24" }), t("retard 1", { echeance: "2026-11-30", priorite: "⚪ Plus tard" }), t("un jour", { priorite: "⚪ Plus tard" })], JOUR);
  assert.deepEqual(noms(a.maintenant), ["retard 1", "retard 2", "urgent", "proche", "b"]);
  assert.deepEqual(noms(a.plusTard), ["un jour"]);
  assert.equal(a.retards, 2);
  assert.equal(enRetard(t("x", { echeance: JOUR }), JOUR), false); // le jour même n'est pas un retard
});
test("ce qui m'attend : à lui, sans personne ou à valider, jamais le travail des autres", () => {
  const a = attendDavid([t("ia", { qui: "IA" }), t("autre", { qui: "Quelqu'un d'autre" }), t("1 à deux", { qui: "David puis IA" }), t("2 à personne", { qui: "" }), t("3 à valider", { qui: "IA", statut: "En attente de validation" })], JOUR);
  assert.deepEqual(noms(a.maintenant), ["1 à deux", "2 à personne", "3 à valider"]);
});
test("ranger : aucun projet ne disparaît, le plus récent en tête", () => {
  const p = (nom, statut, bouge = "") => ({ nom, statut, bouge });
  assert.deepEqual(ranger([p("vieux", "🛠️ Développement", "2026-11-01"), p("gelé", "🧊 Gelé"), p("neuf", "🎁 Vitrine", "2026-12-24"), p("sans", ""), p("nouveau statut", "🚀 Lancé")]).map(([g, l]) => [g, noms(l)]),
    [["Actifs", ["neuf", "vieux"]], ["Gelés", ["gelé"]], ["Autres", ["nouveau statut", "sans"]]]);
  assert.equal(nomStatut("🛠️ Développement"), "Développement"); assert.equal(nomStatut("💰 Économique"), "Économique");
});

test("lister : projets, tâches ouvertes et étapes sont reliés, sans rien écrire", async () => {
  const p = await ajouter("projets", { Projet: titre("Cabane"), Statut: un("🛠️ Développement"), "On en est ici": mot("Plan fini"), "Dernière revue": { date: { start: "2026-12-01" } } }), lien = { relation: [{ id: p }] };
  await ajouter("taches", { "Tâche": titre("Mesurer"), Statut: { status: { name: "À faire" } }, "Échéance": { date: { start: "2026-12-24T23:30:00.000Z" } }, Projet: lien });
  await ajouter("taches", { "Tâche": titre("Finie"), Statut: { status: { name: "Fait" } } });
  for (let i = 1; i <= 7; i++) await ajouter("etapes", { "Étape": titre("É" + i), Date: { date: { start: "2026-12-0" + i } }, "État": un("Passée"), Projet: lien });
  await ajouter("etapes", { "Étape": titre("Suite"), "État": un("À venir"), Projet: lien });
  faux.appels.length = 0;
  const r = await appeler("projets"), [x] = r.projets;
  assert.equal(r.statut, 200); assert.deepEqual(r.soucis, []);
  assert.deepEqual([x.nom, x.ici, x.bouge, x.nbPassees], ["Cabane", "Plan fini", "2026-12-07", 7]);
  assert.deepEqual(noms(x.passees), ["É7", "É6", "É5", "É4", "É3"]); assert.deepEqual(noms(x.prevues), ["Suite"]);
  assert.deepEqual(noms(r.taches), ["Mesurer"]);
  assert.equal(r.taches[0].echeance, "2026-12-25"); // 23 h 30 UTC : déjà le lendemain à Paris
  assert.deepEqual(r.taches[0].projets, [p]);
  assert.ok(faux.appels.every((a) => a.chemin.endsWith("/query")));
});
test("lister : plus de 100 tâches", async () => {
  for (let i = 0; i < 130; i++) await ajouter("taches", { "Tâche": titre("T" + i), Statut: { status: { name: "À faire" } } });
  assert.equal((await appeler("projets")).taches.length, 130);
});
test("lister : au-delà du maximum, la coupure est signalée", async () => {
  for (let i = 0; i < 1001; i++) await ajouter("taches", { "Tâche": titre("T" + i), Statut: { status: { name: "À faire" } } });
  const r = await appeler("projets");
  assert.equal(r.taches.length, 1000); assert.deepEqual(r.soucis, ["Base « Tâches » : seules les 1000 premières lignes sont affichées."]);
});
test("une base pas encore connectée est signalée, jamais montrée comme vide", async () => {
  await ajouter("projets", { Projet: titre("Cabane") });
  env.TACHES_ID = "inconnue";
  const r = await appeler("projets");
  assert.equal(r.projets.length, 1); assert.equal(r.taches, null);
  assert.match(r.soucis[0], /base « Tâches ».*connexion « La Gare »/);
  env.PROJETS_ID = env.ETAPES_ID = "inconnue";
  assert.equal((await appeler("projets")).statut, 502);
});
test("sans code d'accès, rien n'est lu", async () => {
  cookie = ""; faux.appels.length = 0;
  assert.equal((await appeler("projets")).statut, 401); assert.equal(faux.appels.length, 0);
});
