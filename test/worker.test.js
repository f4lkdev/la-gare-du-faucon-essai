import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { lirePartage, nettoyerTitre, simplifierLien, identifier, extraireLien } from "../public/partage.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test", ID = "LfvnZT51H8M";
const env = { NOTION_TOKEN: "jeton-factice", CODE_ACCES: CODE, SOURCES_ID: "base", ASSETS: { fetch: async () => new Response("page") } };
let appels = [], existants = [], statutNotion = 200;
globalThis.fetch = async (url, o = {}) => {
  url = String(url); appels.push({ url, ...o, corps: o.body && JSON.parse(o.body) });
  if (url.startsWith("https://www.youtube.com/oembed")) return Response.json({ title: "Titre #shorts YouTube", author_name: "Chaîne" });
  if (statutNotion !== 200) return Response.json({ code: "x", message: "secret interne" }, { status: statutNotion });
  if (url.endsWith("/query")) {
    // Comme Notion : le filtre doit correspondre au type de la colonne.
    const types = { URL: "url", "ID source": "rich_text" };
    const juste = appels.at(-1).corps.filter.or.every((f) => f[types[f.property]]?.equals);
    return juste ? Response.json({ results: existants }) : Response.json({ code: "validation_error", message: "filtre" }, { status: 400 });
  }
  if (url.endsWith("/pages")) return Response.json({ url: "https://www.notion.so/nouvelle" });
  return Response.json({ properties: { Domaine: { multi_select: { options: [{ name: "Musique" }] } }, Playlist: { multi_select: { options: [{ name: "House" }] } } } });
};
const appel = (chemin, { corps, cookie, origine = BASE, methode } = {}) => worker.fetch(new Request(BASE + chemin, {
  method: methode || (corps === undefined ? "GET" : "POST"),
  headers: { ...(cookie && { Cookie: cookie }), ...(corps !== undefined && { Origin: origine, "Content-Type": "application/json" }) },
  body: corps === undefined ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps),
}), env);
const connexion = async () => (await appel("/api/connexion", { corps: { code: CODE } })).headers.get("Set-Cookie").split(";")[0];
test.beforeEach(() => { appels = []; existants = []; statutNotion = 200; });

test("sans connexion, tout est refusé et Notion n'est jamais appelé", async () => {
  for (const [c, o] of [["/api/options"], ["/api/apercu?lien=https://a.fr"], ["/api/sources", { corps: { lien: "https://a.fr", univers: ["A"] } }]]) assert.equal((await appel(c, o)).status, 401);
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
  const r = await appel("/api/sources", { cookie, corps: { lien: `https://youtube.com/shorts/${ID}?is=abc`, titre: "Mon titre", univers: ["Musique", "Low-tech", "Musique"], intentions: ["À étudier"], playlists: ["House"], note: "n".repeat(2500) } });
  assert.equal(r.status, 201);
  const { corps, headers } = appels.find((a) => a.url.endsWith("/pages"));
  assert.equal(headers["Notion-Version"], "2026-12-01");
  assert.deepEqual(corps.parent, { type: "data_source_id", data_source_id: "base" });
  const p = corps.properties;
  assert.equal(p.Titre.title[0].text.content, "Mon titre");
  assert.equal(p.URL.url, `https://youtube.com/shorts/${ID}`);
  assert.equal(p.Statut.select.name, "À traiter"); assert.equal(p.Plateforme.select.name, "YouTube");
  assert.equal(p["ID source"].rich_text[0].text.content, ID); assert.equal(p["Chaîne / auteur"].rich_text[0].text.content, "Chaîne");
  assert.deepEqual(p.Domaine.multi_select, [{ name: "Musique" }, { name: "Low-tech" }]);
  assert.deepEqual(p["Étiquettes"].multi_select, [{ name: "À étudier" }]); assert.deepEqual(p.Playlist.multi_select, [{ name: "House" }]);
  const note = corps.children[1].paragraph.rich_text;
  assert.ok(note.every((m) => m.text.content.length <= 2000)); assert.equal(note.map((m) => m.text.content).join("").length, 2500);
});
test("titre vide : celui de YouTube ; sans note : corps vide", async () => {
  await appel("/api/sources", { cookie: await connexion(), corps: { lien: "https://youtu.be/" + ID, univers: ["A"] } });
  const { corps } = appels.find((a) => a.url.endsWith("/pages"));
  assert.equal(corps.properties.Titre.title[0].text.content, "Titre YouTube"); assert.deepEqual(corps.children, []);
});
test("doublon : signalé et rien n'est créé", async () => {
  existants = [{ url: "https://www.notion.so/ancienne", properties: { Titre: { title: [{ plain_text: "ECC" }] }, Statut: { select: { name: "Référence" } } } }];
  const cookie = await connexion();
  const r = await appel("/api/sources", { cookie, corps: { lien: "https://youtu.be/" + ID, univers: ["A"] } });
  assert.equal(r.status, 409); assert.equal((await r.json()).doublon.titre, "ECC");
  assert.ok(!appels.some((a) => a.url.endsWith("/pages")));
  assert.ok(appels.find((a) => a.url.endsWith("/query")).corps.filter.or.some((f) => f.property === "ID source" && f.rich_text.equals === ID));
  assert.equal((await (await appel("/api/apercu?lien=https://youtu.be/" + ID, { cookie })).json()).doublon.statut, "Référence");
});
test("données invalides refusées sans rien créer", async () => {
  const cookie = await connexion(), lien = "https://a.fr";
  for (const corps of [{ lien, univers: [] }, { lien }, { lien: "javascript:alert(1)", univers: ["A"] }, { lien: "ftp://a.fr", univers: ["A"] }, { lien: 3, univers: ["A"] }, { lien, univers: "A" }, { lien, univers: [","] }, { lien, univers: ["x".repeat(61)] }, { lien, univers: ["A"], intentions: ["Supprimer"] }]) {
    assert.equal((await appel("/api/sources", { cookie, corps })).status, 400, JSON.stringify(corps));
  }
  assert.ok(!appels.some((a) => a.url.endsWith("/pages")));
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
  for (const e of [{ ...env, CODE_ACCES: "" }, { ...env, CODE_ACCES: "court" }, { ...env, NOTION_TOKEN: undefined }]) assert.equal((await worker.fetch(new Request(BASE + "/api/options"), e)).status, 500);
});
test("liens et titres", () => {
  assert.deepEqual(lirePartage("?" + new URLSearchParams({ title: "72 agents #shorts // à voir", text: `https://youtube.com/shorts/${ID}?is=x` })), { recu: true, titre: "72 agents // à voir", lien: `https://youtube.com/shorts/${ID}?is=x` });
  assert.equal(nettoyerTitre("(171) Fini les pubs! - YouTube"), "Fini les pubs!"); assert.equal(nettoyerTitre("Le C# expliqué"), "Le C# expliqué");
  assert.equal(nettoyerTitre("a".repeat(400)).length, 150);
  assert.equal(simplifierLien("https://a.fr/p?id=2&utm_source=x&fbclid=1#h"), "https://a.fr/p?id=2");
  assert.equal(extraireLien(["voir (https://a.fr/b)."]), "https://a.fr/b"); assert.equal(extraireLien(["https://a.fr/b_(c)"]), "https://a.fr/b_(c)");
  assert.equal(identifier(`https://youtube.com.pirate.test/watch?v=${ID}`).video, "");
});
