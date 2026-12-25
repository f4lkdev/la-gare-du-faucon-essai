import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { attendAutres, attendDavid, aujourdhui, aVerifier, compterNiveaux, endormi, enRetard, journal, niveau, niveauProjet, nomStatut, parJour, plusJours, ranger } from "../public/projets/tri.js";
import { motif, teinte } from "../public/projets/motifs.js";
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
test("urgence : la couleur suit l'échéance puis la priorité, et le projet prend la plus pressée", () => {
  const cas = [["retard", { echeance: "2026-12-24", priorite: "⚪ Plus tard" }], ["urgent", { priorite: "🔴 Urgent", echeance: "2027-03-01" }], ["semaine", { echeance: "2027-01-01" }], ["semaine", { echeance: JOUR, priorite: "⚪ Plus tard" }], ["normal", { echeance: "2027-01-02" }], ["normal", { priorite: "" }], ["tard", { priorite: "⚪ Plus tard" }]];
  for (const [attendu, plus] of cas) assert.equal(niveau(t("x", plus), JOUR), attendu, JSON.stringify(plus));
  const liste = cas.map(([, plus]) => t("x", plus));
  assert.deepEqual(compterNiveaux(liste, JOUR).map((n) => [n.cle, n.nombre]), [["retard", 1], ["urgent", 1], ["semaine", 2], ["normal", 2], ["tard", 1]]);
  assert.equal(niveauProjet(liste.slice(4), JOUR), "normal"); assert.equal(niveauProjet([], JOUR), "");
  assert.equal(plusJours("2026-12-31", 1), "2027-01-01"); assert.equal(plusJours("2026-03-29", 1), "2026-03-30"); // changement d'heure
});
test("j'attends quelqu'un : chaque tâche ouverte est dans une seule des deux listes", () => {
  const l = [t("moi"), t("ia", { qui: "IA" }), t("autre", { qui: "Quelqu'un d'autre" }), t("valider", { qui: "IA", statut: "En attente de validation" }), t("inconnu", { qui: "Un nouveau" })], a = attendDavid(l, JOUR);
  assert.deepEqual(noms(attendAutres(l, JOUR)), ["autre", "ia", "inconnu"]);
  assert.equal(a.maintenant.length + a.plusTard.length + attendAutres(l, JOUR).length, l.length);
});
test("projet endormi : plus de 30 jours sans nouvelles", () => {
  assert.equal(endormi({ bouge: "2026-11-25" }, JOUR), false); assert.equal(endormi({ bouge: "2026-11-24" }, JOUR), true); assert.equal(endormi({ bouge: "" }, JOUR), true);
});
test("historique : du plus récent au plus ancien, date inconnue à la fin, erreurs possibles repérées", () => {
  const j = journal([{ nom: "sans date", fait: "", preuve: true }, { nom: "tâche", fait: "2026-12-24", preuve: true }, { nom: "sans preuve", fait: "2026-12-20", preuve: false }], [{ nom: "étape", date: "2026-12-24" }]);
  assert.deepEqual(parJour(j).map(([d, l]) => [d, noms(l)]), [["2026-12-24", ["étape", "tâche"]], ["2026-12-20", ["sans preuve"]], ["", ["sans date"]]]);
  assert.deepEqual(noms(j.filter(aVerifier)), ["sans preuve", "sans date"]);
  assert.deepEqual(journal(null, null), []);
});
test("premier visuel : choisi d'après le titre, toujours le même", () => {
  assert.notDeepEqual(motif("Appli de recettes"), motif("Cabane de jardin"));
  assert.deepEqual(motif("Réparer des vélos"), motif("reparer autre chose")); assert.deepEqual(motif("Zzz"), motif(""));
  assert.equal(teinte("Podcast"), teinte("Podcast")); assert.ok([..."abcdefghij"].every((l) => teinte(l) >= 0 && teinte(l) < 6));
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
  assert.deepEqual(noms(r.taches), ["Mesurer"]); assert.deepEqual(noms(r.faites), ["Finie"]);
  assert.equal(r.etapes.length, 7); assert.equal("visuel" in x, false);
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
const LE = aujourdhui(), page = (id) => faux.pages.find((p) => p.id === id).properties, etat = (id) => [page(id).Statut.status.name, page(id)["Fait le"].date?.start || null];
const nouvelle = (statut, plus = {}) => ajouter("taches", { "Tâche": titre("Mesurer"), Statut: { status: { name: statut } }, ...plus });
const ecrits = () => faux.appels.filter((a) => a.methode === "PATCH").length;
test("cocher : statut et date ensemble, puis annuler rend le statut d'avant", async () => {
  const id = await nouvelle("En cours"), r = await appeler("projets/tache", { id, fait: true });
  assert.equal(r.statut, 200); assert.deepEqual([r.tache.nom, r.tache.statut, r.tache.fait], ["Mesurer", "Fait", LE]); assert.deepEqual(etat(id), ["Fait", LE]);
  const l = await appeler("projets"); assert.deepEqual([noms(l.taches), noms(l.faites)], [[], ["Mesurer"]]);
  await appeler("projets/tache", { id, fait: false, statut: "En cours" }); assert.deepEqual(etat(id), ["En cours", null]);
});
test("pas fait : retour à faire, et annuler rend la date d'origine", async () => {
  const id = await nouvelle("Fait", { "Fait le": { date: { start: "2026-12-01" } } });
  await appeler("projets/tache", { id, fait: false }); assert.deepEqual(etat(id), ["À faire", null]);
  await appeler("projets/tache", { id, fait: true, le: "2026-12-01" }); assert.deepEqual(etat(id), ["Fait", "2026-12-01"]);
  await appeler("projets/tache", { id, fait: false }); await appeler("projets/tache", { id, fait: true, le: null }); assert.deepEqual(etat(id), ["Fait", null]); // aucune date inventée
});
test("cocher une tâche déjà faite ailleurs ne change ni sa date ni rien d'autre", async () => {
  const id = await nouvelle("Fait", { "Fait le": { date: { start: "2026-12-01" } } });
  assert.equal((await appeler("projets/tache", { id, fait: true })).tache.fait, "2026-12-01"); assert.equal(ecrits(), 0);
});
test("cocher : demandes refusées, sans rien écrire", async () => {
  const id = await nouvelle("À faire"), autre = await ajouter("projets", { Projet: titre("Cabane") });
  for (const corps of [{ id }, { id, fait: "oui" }, { id, fait: false, statut: "Fait" }, { id, fait: true, le: "2999-01-01" }, { id, fait: true, le: "2026-99-01" }, { id, fait: true, le: "2026-02-31" }, { id, fait: true, le: "" }, { id, fait: true, le: false }, { id, fait: true, le: 0 }, { id, fait: true, le: 5 }, { id: "../x", fait: true }, { fait: true }]) assert.equal((await appeler("projets/tache", corps)).statut, 400, JSON.stringify(corps));
  assert.equal((await appeler("projets/tache", { id: autre, fait: true })).statut, 404); // une page d'une autre base
  const r = await worker.fetch(new Request(BASE + "/api/projets/tache", { method: "POST", headers: { Cookie: cookie, Origin: "https://ailleurs.test", "Content-Type": "application/json" }, body: JSON.stringify({ id, fait: true }) }), env);
  assert.equal(r.status, 403); assert.equal(ecrits(), 0); assert.deepEqual(etat(id), ["À faire", null]);
});
test("visuel : la couverture de la fiche, et seulement une image d'un projet", async () => {
  const id = await ajouter("projets", { Projet: titre("Cabane") }), t1 = await nouvelle("À faire"), voir = (x) => worker.fetch(new Request(BASE + "/api/projets/visuel?id=" + x, { headers: { Cookie: cookie } }), env);
  assert.equal((await voir(id)).status, 404); assert.equal((await voir(t1)).status, 404); assert.equal((await voir("x")).status, 400);
  const appels = []; const fiche = faux.pages.find((p) => p.id === id), avant = globalThis.fetch; let type = "image/webp", corps = "img", statut = 200;
  Object.assign(fiche, { cover: { type: "file", file: { url: "https://images.exemple/a.webp?signature=1" } }, last_edited_time: "2026-12-25T08:00:00.000Z" });
  globalThis.fetch = async (u, o) => { if (!String(u).startsWith("https://images.exemple/")) return avant(u, o); appels.push(o.redirect); return new Response(corps, { status: statut, headers: { "Content-Type": type } }); };
  try {
    assert.equal((await appeler("projets")).projets[0].visuel, "2026-12-25T08:00:00.000Z");
    const r = await voir(id); assert.deepEqual([r.status, r.headers.get("Content-Type"), await r.text()], [200, "image/webp", "img"]); assert.match(r.headers.get("Cache-Control"), /^private/);
    type = "text/html"; assert.equal((await voir(id)).status, 502);
    type = "image/svg+xml"; assert.equal((await voir(id)).status, 502);
    type = "image/webp"; corps = new Blob([new Uint8Array(8e6 + 1)]).stream(); assert.equal((await voir(id)).status, 502); // trop lourde, sans taille annoncée
    corps = null; statut = 302; assert.equal((await voir(id)).status, 502); assert.ok(appels.every((r) => r === "manual"));
    appels.length = 0; // un lien vers un autre site n'est jamais ouvert
    fiche.cover = { type: "external", external: { url: "https://images.exemple/a.webp" } }; assert.equal((await voir(id)).status, 404); assert.equal(appels.length, 0);
    assert.equal("visuel" in (await appeler("projets")).projets[0], false);
  } finally { globalThis.fetch = avant; }
});
test("sans code d'accès, rien n'est lu ni écrit", async () => {
  const id = await nouvelle("À faire"); cookie = ""; faux.appels.length = 0;
  assert.equal((await appeler("projets")).statut, 401); assert.equal((await appeler("projets/tache", { id, fait: true })).statut, 401); assert.equal((await appeler("projets/visuel?id=" + id)).statut, 401);
  assert.equal(faux.appels.length, 0);
});
