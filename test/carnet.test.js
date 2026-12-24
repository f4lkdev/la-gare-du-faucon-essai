import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { hoteItineraire, lireItineraire, lireLien, lireTexte } from "../public/carnet/itineraire.js";
import { analyser, dessiner, kmVehicule, lireGpx, verifierTrace } from "../public/carnet/trace.js";
import { rendezVous } from "../src/agenda.js";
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

// Un point toutes les 5 secondes, vers le nord, avec un léger tremblement. etapes : [km/h, secondes].
function gpx(etapes, { debut = Date.UTC(2027, 0, 10, 9), heures = true, tremble = 2 } = {}) {
  let la = 48.8, t = 0, n = 0; const p = [];
  for (const [vitesse, duree] of etapes) for (let s = 0; s < duree; s += 5) {
    p.push(`<trkpt lat="${(la + (tremble * Math.sin(n * 2.4)) / 111195).toFixed(7)}" lon="${(2.4 + (tremble * Math.cos(n * 1.7)) / 73000).toFixed(7)}">${heures ? `<time>${new Date(debut + t * 1000).toISOString()}</time>` : ""}</trkpt>`);
    la += (vitesse / 3.6) * 5 / 111195; t += 5; n++;
  }
  return `<?xml version="1.0"?><gpx version="1.1"><trk><trkseg>${p.join("")}</trkseg></trk></gpx>`;
}
const proche = (a, b, ecart) => assert.ok(Math.abs(a - b) <= ecart, `${a} au lieu de ${b}`);

test("tracé : la marche et la visite sont mises de côté, pas les feux rouges", () => {
  const t = analyser(lireGpx(gpx([[5, 180], [40, 900], [0, 90], [40, 900], [4, 2400], [0, 1200], [50, 1200], [5, 120]])));
  assert.deepEqual(t.parties.map((p) => p.pied), [true, false, true, false, true]);
  proche(kmVehicule(t), 20 + 16.7, 0.8);
  t.parties[2].pied = false; // corrigé à la main
  assert.ok(kmVehicule(t) > 39);
});

test("tracé : trajet sans arrêt, tout à pied, et pause de l'enregistrement", () => {
  assert.deepEqual(analyser(lireGpx(gpx([[60, 600]]))).parties.map((p) => p.pied), [false]);
  const marche = analyser(lireGpx(gpx([[5, 1800]])));
  assert.deepEqual([marche.parties.length, kmVehicule(marche)], [1, 0]);
  const a = lireGpx(gpx([[60, 600]])), b = lireGpx(gpx([[60, 600]], { debut: Date.UTC(2027, 0, 10, 12) }));
  const deux = analyser([...a, ...b]);
  proche(kmVehicule(deux), 20, 0.6); // le retour au point de départ, pendant la pause, n'est pas compté
  assert.equal(deux.parties.flatMap((p) => p.lignes).length, 2);
});

test("tracé : fichiers refusés et points aberrants", () => {
  assert.throws(() => lireGpx("<kml></kml>"), /GPX/);
  assert.throws(() => lireGpx("<gpx></gpx>"), /vide/);
  assert.throws(() => lireGpx(gpx([[50, 60]], { heures: false })), /heures/);
  const saut = gpx([[50, 600]]).replace(/(<trkpt lat=")48\.8\d+(" lon="[^"]+"><time>2027-01-10T09:05:00)/, "$149.9$2");
  assert.match(saut, /lat="49\.9"/);
  proche(kmVehicule(analyser(lireGpx(saut))), 8.3, 0.4);
});

test("tracé : un long trajet reste léger et se dessine dans son cadre", () => {
  const t = analyser(lireGpx(gpx([[100, 5 * 3600]], { tremble: 4 })));
  assert.ok(verifierTrace(t)); assert.ok(JSON.stringify(t).length < 200000);
  for (const v of dessiner(t).chemins[0].d.match(/[\d.-]+/g).map(Number)) assert.ok(v >= 0 && v <= 320);
});

test("tracé : rangé dans le trajet, relu, corrigé, et refusé s'il est illisible", async () => {
  const { id } = await lire(await appeler("/api/carnet/trajets", { proprietes: { Trajet: "Balade" } }));
  const trace = analyser(lireGpx(gpx([[40, 900], [4, 1200], [40, 900]])));
  const r = await lire(await appeler("/api/carnet/trace", { trajet: id, trace }));
  assert.equal(r.statut, 200); proche(r.km, 20, 0.6);
  let [t] = (await lire(await appeler("/api/carnet/trajets"))).trajets;
  assert.equal(t.trace, true); assert.equal(t["Km tracé"], r.km); assert.equal(t["Km retour"], null);
  assert.deepEqual((await lire(await appeler("/api/carnet/trace?trajet=" + id))).trace, trace);
  trace.parties[1].pied = false;
  assert.ok((await lire(await appeler("/api/carnet/trace", { trajet: id, trace }))).km > r.km);
  for (const mauvais of [null, { v: 1, parties: [] }, { ...trace, parties: [{ ...trace.parties[0], lignes: [[["x", 2]]] }] }]) assert.equal((await appeler("/api/carnet/trace", { trajet: id, trace: mauvais })).status, 400);
  const autre = await lire(await appeler("/api/carnet/trajets", { proprietes: { Trajet: "Sans tracé" } }));
  assert.equal((await appeler("/api/carnet/trace?trajet=" + autre.id)).status, 404);
  cookie = ""; assert.equal((await appeler("/api/carnet/trace?trajet=" + id)).status, 401);
});

const evenement = (...l) => ["BEGIN:VEVENT", ...l, "END:VEVENT"].join("\r\n");
const agenda = (...e) => ["BEGIN:VCALENDAR", ...e, "END:VCALENDAR", ""].join("\r\n");
const paris = (t) => Date.parse(t), rdv = (e, de, a) => rendezVous(agenda(...[e].flat()), paris(de), paris(a)).map((r) => r.debut);

test("agenda : heure et lieu seulement, sans visio, journée entière ni rendez-vous annulé", () => {
  const debut = "DTSTART:20270110T133000Z";
  const l = rendezVous(agenda(
    evenement("UID:1", debut, "DTEND:20270110T143000Z", "SUMMARY:Secret", "DESCRIPTION:Privé", "LOCATION:12 rue de la Paix\\, 75002 Pa", " ris\\nFrance", "BEGIN:VALARM", "TRIGGER:-PT30M", "DESCRIPTION:x", "END:VALARM"),
    evenement("UID:2", debut, "LOCATION:https://meet.google.com/abc"), evenement("UID:3", debut, "SUMMARY:Sans lieu"),
    evenement("UID:4", "DTSTART;VALUE=DATE:20270110", "LOCATION:Dieppe"), evenement("UID:5", debut, "STATUS:CANCELLED", "LOCATION:Rouen"),
    evenement("UID:6", "DTSTART:20200110T133000Z", "LOCATION:Ancien")), paris("2027-01-10T08:00Z"), paris("2027-01-12T08:00Z"));
  assert.deepEqual(l, [{ debut: "2027-01-10T13:30:00.000Z", fin: "2027-01-10T14:30:00.000Z", lieu: "12 rue de la Paix, 75002 Paris, France" }]);
});

test("agenda : répétitions, exceptions et heure d'été", () => {
  const h = "DTSTART;TZID=Europe/Paris:20270105T100000", lieu = "LOCATION:Créteil"; // mardi
  const hebdo = evenement("UID:a", h, "RRULE:FREQ=WEEKLY;BYDAY=TU", "EXDATE;TZID=Europe/Paris:20270112T100000", lieu);
  assert.deepEqual(rdv(hebdo, "2027-01-10T00:00Z", "2027-01-20T00:00Z"), ["2027-01-19T09:00:00.000Z"]);
  assert.deepEqual(rdv(hebdo, "2027-06-14T00:00Z", "2027-06-16T00:00Z"), ["2027-06-15T08:00:00.000Z"]);
  const deplace = evenement("UID:a", "DTSTART;TZID=Europe/Paris:20270120T150000", "RECURRENCE-ID;TZID=Europe/Paris:20270119T100000", lieu);
  assert.deepEqual(rdv([hebdo, deplace], "2027-01-18T00:00Z", "2027-01-21T00:00Z"), ["2027-01-20T14:00:00.000Z"]);
  const regle = (r) => evenement("UID:b", h, "RRULE:" + r, lieu);
  assert.equal(rdv(regle("FREQ=WEEKLY;INTERVAL=2"), "2027-01-06T00:00Z", "2027-02-05T00:00Z").length, 2);
  assert.equal(rdv(regle("FREQ=DAILY;COUNT=3"), "2027-01-01T00:00Z", "2027-02-01T00:00Z").length, 3);
  assert.equal(rdv(regle("FREQ=DAILY;UNTIL=20270107T090000Z"), "2027-01-01T00:00Z", "2027-02-01T00:00Z").length, 3);
  assert.deepEqual(rdv(regle("FREQ=MONTHLY;BYDAY=1TU"), "2027-02-01T00:00Z", "2027-03-01T00:00Z"), ["2027-02-02T09:00:00.000Z"]);
  assert.deepEqual(rdv(regle("FREQ=MONTHLY;BYDAY=-1FR"), "2027-02-01T00:00Z", "2027-03-01T00:00Z"), ["2027-02-26T09:00:00.000Z"]);
  assert.equal(rdv(regle("FREQ=YEARLY"), "2028-01-01T00:00Z", "2028-02-01T00:00Z").length, 1);
});

test("agenda : facultatif, protégé par la connexion, et son adresse ne sort jamais", async () => {
  const vrai = globalThis.fetch, secret = "https://calendar.google.com/calendar/ical/secret-123/basic.ics";
  assert.deepEqual((await lire(await appeler("/api/carnet/rendezvous"))).rendezVous, []);
  const quand = new Date(Date.now() + 3600000).toISOString().replace(/[-:]|\.\d+/g, "");
  let reponse = () => new Response(agenda(evenement("UID:1", "DTSTART:" + quand, "SUMMARY:Titre privé", "LOCATION:Dieppe")));
  globalThis.fetch = async (u, o) => (String(u) === secret ? reponse() : vrai(u, o));
  try {
    env.AGENDA_ICAL = secret;
    const brut = await (await appeler("/api/carnet/rendezvous")).text();
    assert.match(brut, /Dieppe/); assert.doesNotMatch(brut, /privé|secret-123/);
    assert.equal(faux.pages.length, 0);
    env.AGENDA_ICAL = secret + "?2"; reponse = () => new Response("", { status: 404 });
    const panne = await lire(await appeler("/api/carnet/rendezvous"));
    assert.equal(panne.statut, 502); assert.doesNotMatch(panne.erreur, /secret-123/);
    cookie = ""; assert.equal((await appeler("/api/carnet/rendezvous")).status, 401);
  } finally { globalThis.fetch = vrai; }
});
