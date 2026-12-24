import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { hoteItineraire, lireItineraire, lireLien, lireTexte } from "../public/carnet/itineraire.js";
import { creerFauxNotion } from "./faux-notion.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test";
let faux, jeton = 0, env, cookie;
globalThis.fetch = async (url, o) => (await faux.repondre(url, o)) || new Response("{}", { status: 404 });

async function appeler(chemin, corps, plus = {}) {
  const photo = corps instanceof ArrayBuffer;
  return worker.fetch(new Request(BASE + chemin, { method: corps ? "POST" : "GET", headers: { Cookie: cookie || "", Origin: BASE, ...(corps && { "Content-Type": photo ? "image/jpeg" : "application/json" }), ...plus }, body: corps && (photo ? corps : JSON.stringify(corps)) }), env);
}
const lire = async (r) => { const d = await r.json(); return { statut: r.status, ...d }; };
test.beforeEach(async () => {
  faux = creerFauxNotion(); cookie = "";
  env = { NOTION_TOKEN: "jeton-" + ++jeton, CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", ASSETS: { fetch: async () => new Response("page") } };
  cookie = (await appeler("/api/connexion", { code: CODE })).headers.get("Set-Cookie").split(";")[0];
});
const octets = (n) => new Uint8Array([n, n, n]).buffer;
const deposer = async (n) => (await lire(await appeler("/api/carnet/photo", octets(n)))).depot;
const note = (plus) => ({ type: "depart", text: "Rayure à l'arrière", km: 100, bat: 80, place: "", link: "", trip: "", tripName: "", photos: [], at: "2027-01-10T08:00:00.000Z", edited: null, unsynced: false, step: null, ...plus });

test("un lien Maps ou Waze est reconnu, les autres non", () => {
  for (const l of ["https://maps.app.goo.gl/abc", "https://www.google.com/maps/dir/A/B", "https://google.fr/maps?q=x", "https://maps.google.co.uk/?q=x", "https://goo.gl/maps/x"]) assert.equal(hoteItineraire(l), "maps", l);
  for (const l of ["https://waze.com/ul?q=x", "https://www.waze.com/fr/live-map", "https://ul.waze.com/ul?ll=1,2"]) assert.equal(hoteItineraire(l), "waze", l);
  for (const l of ["https://youtu.be/x", "https://google.com/search?q=maps", "https://waze.com.exemple.fr/", "https://evilgoogle.com/maps/", "javascript:alert(1)", ""]) assert.equal(hoteItineraire(l), "", l);
});

test("départ et arrivée sont lus dans les liens complets", () => {
  assert.deepEqual(lireLien("https://www.google.com/maps/dir/Gare+de+Lyon,+Paris/%C3%89tretat/@49.2,0.9,9z/data=!3m1"), { depart: "Gare de Lyon, Paris", arrivee: "Étretat" });
  assert.deepEqual(lireLien("https://www.google.com/maps/dir//Dieppe/"), { depart: "", arrivee: "Dieppe" });
  assert.deepEqual(lireLien("https://www.google.com/maps/dir/Ma+position/Rouen/Dieppe"), { depart: "", arrivee: "Dieppe" });
  assert.deepEqual(lireLien("https://www.google.com/maps/dir/?api=1&origin=Paris&destination=Dieppe"), { depart: "Paris", arrivee: "Dieppe" });
  assert.equal(lireLien("https://www.google.com/maps/place/Ch%C3%A2teau+de+Dieppe/@49.9,1.0,17z").arrivee, "Château de Dieppe");
  assert.equal(lireLien("https://waze.com/ul?q=Dieppe&navigate=yes").arrivee, "Dieppe");
  assert.equal(lireLien("https://waze.com/ul?to=place.ChIJabc").arrivee, "");
});

test("km et durée viennent du texte, sans rien deviner", () => {
  assert.deepEqual(lireTexte("Trajet de Paris à Dieppe\n2 h 15 min (195 km)\nhttps://maps.app.goo.gl/x"), { km: 195, minutes: 135, depart: "Paris", arrivee: "Dieppe" });
  assert.equal(lireTexte("1 916,5 km").km, 1916.5);
  assert.equal(lireTexte("45 min").minutes, 45);
  assert.equal(lireTexte("J'arrive à 14 h 32").minutes, null);
  assert.equal(lireTexte("J'arrive à 9 h 30").minutes, null);
  assert.equal(lireTexte("à 90 km/h").km, null);
  assert.deepEqual(lireTexte("Coucou, on se voit demain"), { km: null, minutes: null, depart: "", arrivee: "" });
  assert.equal(lireItineraire({ lien: "https://maps.app.goo.gl/x", texte: "Café du Port\n3 quai Henri IV, Dieppe\nhttps://maps.app.goo.gl/x" }).arrivee, "Café du Port, 3 quai Henri IV, Dieppe");
});

test("sans connexion, le carnet ne répond rien", async () => {
  cookie = "";
  for (const c of ["trajets", "notes", "lien?u=x", "photo/" + "a".repeat(32) + "/x"]) assert.equal((await appeler("/api/carnet/" + c)).status, 401);
  assert.equal((await appeler("/api/carnet/photo", octets(1))).status, 401);
  assert.equal(faux.appels.length, 0);
});

test("un trajet est créé, relu, puis modifié sans toucher au reste", async () => {
  const cree = await lire(await appeler("/api/carnet/trajets", { proprietes: { Trajet: "Dieppe", Statut: "Prévu", Usage: "Professionnel", "Moyen de transport": "Scooter", "Km prévus": 390, "Itinéraire": "https://maps.app.goo.gl/x", "date:Dates:start": "2027-01-10T09:00:00+01:00", "date:Dates:is_datetime": 1 } }));
  assert.equal(cree.statut, 201);
  assert.equal((await appeler("/api/carnet/trajets", { id: cree.id, proprietes: { Statut: "En cours", "Km départ": 100 } })).status, 201);
  const { trajets, adresse } = await lire(await appeler("/api/carnet/trajets"));
  assert.equal(trajets.length, 1);
  assert.match(adresse, /^https:\/\/www\.notion\.so\/[0-9a-f]{32}$/);
  const t = trajets[0];
  assert.deepEqual([t.Trajet, t.Statut, t.Usage, t["Moyen de transport"], t["Km prévus"], t["Km départ"], t["date:Dates:start"], t["date:Dates:end"]], ["Dieppe", "En cours", "Professionnel", "Scooter", 390, 100, "2027-01-10T09:00:00+01:00", null]);
});

test("les données de trajet douteuses sont refusées", async () => {
  for (const p of [{}, { Trajet: "" }, { Trajet: "x", "Km prévus": "10" }, { Trajet: "x", "Km prévus": -1 }, { Trajet: "x", "Itinéraire": "javascript:alert(1)" }, { Trajet: "x", Inconnue: 1 }, { Trajet: "x", "date:Dates:start": "demain" }]) assert.equal((await appeler("/api/carnet/trajets", { proprietes: p })).status, 400, JSON.stringify(p));
  assert.equal(faux.pages.length, 0);
});

test("une page d'une autre base ne peut pas être modifiée", async () => {
  const { page } = await lire(await appeler("/api/carnet/notes", { id: "n1", note: note() }));
  assert.equal((await appeler("/api/carnet/trajets", { id: page, proprietes: { Trajet: "x" } })).status, 404);
  const t = await lire(await appeler("/api/carnet/trajets", { proprietes: { Trajet: "T" } }));
  assert.equal((await appeler("/api/carnet/notes/supprimer", { page: t.id })).status, 404);
});

test("une note garde ses photos quand on en ajoute et qu'on en retire", async () => {
  const t = await lire(await appeler("/api/carnet/trajets", { proprietes: { Trajet: "Dieppe" } }));
  const a = await deposer(1), am = await deposer(2), b = await deposer(3), p = (id, thumb = null) => ({ id, thumb, taken: "2027-01-10T08:00:00.000Z" });
  const { page } = await lire(await appeler("/api/carnet/notes", { id: "n1", note: note({ trip: t.id, tripName: "Dieppe", photos: [p("pa", "pam")], step: "start", unsynced: true }), depots: { pa: a, pam: am } }));
  let { notes } = await lire(await appeler("/api/carnet/notes"));
  assert.deepEqual([notes[0].id, notes[0].page, notes[0].type, notes[0].trip, notes[0].tripName, notes[0].step, notes[0].unsynced, notes[0].photos], ["n1", page, "depart", t.id, "Dieppe", "start", true, [p("pa", "pam")]]);

  // Une modification du texte seul ne renvoie pas les photos.
  await appeler("/api/carnet/notes", { id: "n1", page, note: note({ text: "Autre", photos: [p("pa", "pam")] }) });
  assert.ok(!("Photos" in faux.appels.at(-1).corps.properties));
  await appeler("/api/carnet/notes", { id: "n1", page, note: note({ photos: [p("pa", "pam"), p("pb")] }), depots: { pb: b } });
  const r = await appeler(`/api/carnet/photo/${page}/pb`);
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [3, 3, 3]);
  assert.deepEqual([...new Uint8Array(await (await appeler(`/api/carnet/photo/${page}/pam`)).arrayBuffer())], [2, 2, 2]);
  await appeler("/api/carnet/notes", { id: "n1", page, note: note({ photos: [p("pb")] }) });
  ({ notes } = await lire(await appeler("/api/carnet/notes")));
  assert.deepEqual(notes[0].photos.map((x) => x.id), ["pb"]);
  assert.equal((await appeler("/api/carnet/notes", { id: "n1", page, note: note({ photos: [p("jamais")] }) })).status, 409);
});

test("renvoyer la même note après une coupure ne crée pas de doublon", async () => {
  for (let i = 0; i < 2; i++) assert.equal((await appeler("/api/carnet/notes", { id: "n1", note: note() })).status, 201);
  assert.equal(faux.pages.length, 1);
});

test("une note longue est relue en entier, et une ligne ajoutée à la main s'affiche", async () => {
  const long = "é😀".repeat(3000);
  await appeler("/api/carnet/notes", { id: "n1", note: note({ text: long }) });
  faux.pages.push({ ...structuredClone(faux.pages[0]), id: "00000077-0000-4000-8000-000000000000", properties: { ...structuredClone(faux.pages[0].properties), Texte: { rich_text: [] }, Technique: { rich_text: [] }, Identifiant: { rich_text: [] }, Note: { title: [{ plain_text: "Écrite dans Notion" }] }, Type: { select: null } } });
  const { notes } = await lire(await appeler("/api/carnet/notes"));
  assert.equal(notes[0].text, long);
  assert.deepEqual([notes[1].text, notes[1].type, notes[1].id], ["Écrite dans Notion", "note", "n00000077000040008000000000000000"]);
});

test("supprimer une note la met à la corbeille", async () => {
  const { page } = await lire(await appeler("/api/carnet/notes", { id: "n1", note: note() }));
  assert.equal((await appeler("/api/carnet/notes/supprimer", { page })).status, 200);
  assert.equal(faux.pages[0].in_trash, true);
});

test("les réglages du bilan tiennent dans une seule ligne, à part des notes", async () => {
  for (const good of ["un", "deux"]) assert.equal((await appeler("/api/carnet/bilan", { bilan: { good } })).status, 200);
  const d = await lire(await appeler("/api/carnet/notes"));
  assert.deepEqual([d.notes.length, d.bilan, faux.pages.length], [0, { good: "deux" }, 1]);
});

test("une capture s'ajoute au trajet sans effacer les anciennes ni se répéter", async () => {
  const t = await lire(await appeler("/api/carnet/trajets", { proprietes: { Trajet: "Dieppe" } })), a = await deposer(1), b = await deposer(2);
  await appeler("/api/carnet/captures", { trajet: t.id, captures: [{ id: "c1", depot: a }] });
  for (let i = 0; i < 2; i++) assert.equal((await appeler("/api/carnet/captures", { trajet: t.id, captures: [{ id: "c2", depot: b }] })).status, 200);
  assert.deepEqual(faux.pages[0].properties.Captures.files.map((f) => f.name), ["c1.jpg", "c2.jpg"]);
});

test("un lien court est suivi, mais jamais hors de Google et Waze", async () => {
  faux.liens.set("https://maps.app.goo.gl/a", "https://www.google.com/maps/dir/Paris/Dieppe");
  faux.liens.set("https://maps.app.goo.gl/b", "https://consent.google.com/ml?continue=" + encodeURIComponent("https://www.google.com/maps/dir/Paris/Rouen"));
  faux.liens.set("https://maps.app.goo.gl/c", "http://169.254.169.254/secret");
  const suivre = async (u) => lire(await appeler("/api/carnet/lien?u=" + encodeURIComponent(u)));
  assert.equal((await suivre("https://maps.app.goo.gl/a")).lien, "https://www.google.com/maps/dir/Paris/Dieppe");
  assert.equal((await suivre("https://maps.app.goo.gl/b")).lien, "https://www.google.com/maps/dir/Paris/Rouen");
  assert.equal((await suivre("https://maps.app.goo.gl/c")).lien, "https://maps.app.goo.gl/c");
  assert.equal((await suivre("https://exemple.fr/")).statut, 400);
});

test("une base manquante donne une consigne claire", async () => {
  faux.sources = ["trajets"];
  const r = await lire(await appeler("/api/carnet/notes"));
  assert.equal(r.statut, 502); assert.match(r.erreur, /Notes du carnet.*connexion Notion/);
});

test("le partage de secours rend le lien à La Gare et signale une image perdue", async () => {
  const envoyer = (f) => worker.fetch(new Request(BASE + "/partager", { method: "POST", body: f }), env);
  const f = new FormData(); f.set("text", "https://youtu.be/LfvnZT51H8M"); f.set("title", "Une vidéo");
  let r = await envoyer(f);
  assert.equal(r.status, 303);
  const u = new URL(r.headers.get("Location"));
  assert.deepEqual([u.origin, u.pathname, u.searchParams.get("text"), u.searchParams.get("title")], [BASE, "/", "https://youtu.be/LfvnZT51H8M", "Une vidéo"]);
  f.set("images", new File([new Uint8Array([1])], "a.png", { type: "image/png" }));
  assert.equal(new URL((await envoyer(f)).headers.get("Location")).pathname, "/carnet/");
});

test("le code du module ne contient ni adresse de base, ni clé, ni adresse mail", () => {
  for (const n of ["../src/carnet.js", "../public/carnet/pont.js", "../public/carnet/carnet.js", "../public/carnet/itineraire.js", "../public/carnet/index.html"]) {
    const s = readFileSync(new URL(n, import.meta.url), "utf8");
    assert.doesNotMatch(s, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b[0-9a-f]{32}\b|ntn_|secret_|[\w.]+@[\w-]+\.(com|fr)/, n);
  }
});
