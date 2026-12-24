import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../src/worker.js";
import { creerRoute } from "../src/route.js";
import { assembler, conseiller, lienWaze } from "../public/route/calcul.js";
import { creerFauxTomTom } from "./faux-tomtom.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test", CLE = "cle-secrete-tomtom";
const ICI = { lat: 48.86, lon: 2.35 }, BORNE = { lat: 48.862, lon: 2.355 }, LA = { lat: 48.835, lon: 2.241 }, MAISON = { lat: 48.87, lon: 2.36 };
let faux, env, cookie;
globalThis.fetch = async (url) => (await faux.repondre(url)) || new Response("{}", { status: 404 });
async function poster(chemin, corps, plus = {}) {
  const r = await worker.fetch(new Request(BASE + "/api/" + chemin, { method: "POST", headers: { Cookie: cookie, Origin: BASE, "Content-Type": "application/json", ...plus }, body: JSON.stringify(corps) }), env);
  return { statut: r.status, cookie: r.headers.get("Set-Cookie"), ...(await r.json()) };
}
test.beforeEach(async () => {
  faux = creerFauxTomTom(); cookie = "";
  env = { NOTION_TOKEN: "jeton", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", CLE_TOMTOM: CLE };
  cookie = (await poster("connexion", { code: CODE })).cookie.split(";")[0];
});
const muet = async (f) => { const j = console.error, dit = []; console.error = (...a) => dit.push(a.join(" ")); try { await f(dit); } finally { console.error = j; } };
const demain = () => new Date(Date.now() + 864e5);

// Exemple de la proposition : 25 min de scooter ; 15 + 10 + 30 + 10 min en autopartage ; 10 min de marge.
test("l'heure de départ compte toutes les étapes et la marge", async () => {
  const minutes = { scooter: 25, pied: 15, voiture: 30 }, vus = [];
  const route = creerRoute({ Refus: Error, fournisseur: { pret: () => true, trajet: async (_, t) => { vus.push(t); return { minutes: minutes[t.mode], km: 1 }; } } });
  const rdv = Math.ceil(Date.now() / 6e4) * 6e4 + 6 * 36e5;
  const r = await route({}, { method: "POST" }, new URL(BASE + "/api/route/calcul"), { json: (x) => x, lireCorps: async () => ({ de: ICI, vers: LA, borne: BORNE, rdv: new Date(rdv).toISOString(), reglages: { garerScooter: 0 } }) });
  assert.deepEqual(r.options.map((o) => [o.mode, o.total, (rdv - Date.parse(o.partir)) / 6e4, o.presse, o.retard]), [["scooter", 25, 35, false, 0], ["autopartage", 65, 75, false, 0]]);
  assert.deepEqual(r.conseil, { mode: "scooter", gain: 40, egal: false });
  assert.equal(vus.find((t) => t.mode === "voiture").arriver, rdv - 20 * 6e4); // garer + marge
  assert.equal(vus.find((t) => t.mode === "pied").arriver, rdv - 60 * 6e4); // à la borne : garer + marge + route + prise
});

test("un départ trop tardif est annoncé, avec le retard réel", () => {
  const o = (rdv) => assembler({ mode: "scooter", etapes: [{ minutes: 30 }], rdv, marge: 10, maintenant: 0 });
  assert.deepEqual([o(60 * 6e4).presse, o(60 * 6e4).retard], [false, 0]);
  assert.deepEqual([o(35 * 6e4).presse, o(35 * 6e4).retard], [true, 0]); // la marge seule est entamée
  assert.deepEqual([o(20 * 6e4).presse, o(20 * 6e4).retard], [true, 10]);
});

test("le conseil compte le retour et ne tranche pas pour quelques minutes", () => {
  assert.deepEqual(conseiller([{ mode: "scooter", total: 30, retour: { total: 60 } }, { mode: "autopartage", total: 40, retour: { total: 30 } }]), { mode: "autopartage", gain: 20, egal: false });
  assert.equal(conseiller([{ mode: "scooter", total: 30 }, { mode: "autopartage", total: 33 }]).egal, true);
  assert.equal(conseiller([{ mode: "scooter", total: 30 }, { mode: "autopartage", erreur: "x" }]), null);
});

test("sans voiture : scooter, et autopartage en passant par la borne", async () => {
  const r = await poster("route/calcul", { de: ICI, vers: LA, borne: BORNE, retour: MAISON, acces: "scooter" });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.options[1].etapes.map((e) => e.quoi), ["Aller à la borne", "Prendre la voiture", "Route", "Se garer"]);
  assert.deepEqual(r.options[1].retour.etapes.map((e) => e.quoi), ["Retour à la borne", "Rendre la voiture", "Rentrer"]);
  assert.deepEqual(faux.appels.map((u) => u.searchParams.get("travelMode")).sort(), ["car", "car", "motorcycle", "motorcycle", "motorcycle", "motorcycle"]);
  assert.equal((await poster("route/calcul", { de: ICI, vers: LA })).options.length, 1);
});

test("avec la voiture garée : on repart d'elle, sans repasser par la borne", async () => {
  const r = await poster("route/calcul", { de: ICI, vers: LA, voiture: { lat: 48.865, lon: 2.34 }, borne: BORNE });
  assert.deepEqual(r.options.map((o) => o.etapes.map((e) => e.quoi)), [["Rejoindre la voiture", "Route", "Se garer"]]);
  assert.equal(r.conseil, null);
  faux.appels.length = 0;
  const pres = await poster("route/calcul", { de: ICI, vers: LA, voiture: ICI });
  assert.equal(pres.options[0].etapes[0].minutes, 0); assert.equal(faux.appels.length, 1); // déjà devant la voiture
});

test("TomTom reçoit l'heure d'arrivée voulue, et un refus relance un départ immédiat", async () => {
  await poster("route/calcul", { de: ICI, vers: LA, rdv: demain().toISOString() });
  assert.match(faux.appels[0].searchParams.get("arriveAt"), /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  faux.appels.length = 0; faux.panne = (u) => u.searchParams.has("arriveAt") && { statut: 400, code: "BAD_INPUT" };
  await muet(async () => assert.equal((await poster("route/calcul", { de: ICI, vers: LA, rdv: demain().toISOString() })).statut, 200));
  assert.equal(faux.appels.length, 2);
});

test("un scooter sans itinéraire ne cache pas l'autopartage", async () => {
  faux.panne = (u) => u.searchParams.get("travelMode") === "motorcycle" && { statut: 400, code: "NO_ROUTE_FOUND" };
  await muet(async () => {
    const r = await poster("route/calcul", { de: ICI, vers: LA, borne: BORNE });
    assert.equal(r.options[0].erreur, "Aucun itinéraire trouvé."); assert.ok(r.options[1].total);
    assert.equal((await poster("route/calcul", { de: ICI, vers: LA })).statut, 422);
  });
});

test("un retour sans itinéraire laisse voir l'aller, sans conseil", async () => {
  faux.panne = (u) => u.pathname.includes(`${BORNE.lat},${BORNE.lon}:${MAISON.lat}`) && { statut: 400, code: "NO_ROUTE_FOUND" };
  await muet(async () => {
    const r = await poster("route/calcul", { de: ICI, vers: LA, borne: BORNE, retour: MAISON });
    assert.ok(r.options[0].retour); assert.ok(r.options[1].total); assert.equal(r.options[1].retourErreur, "Aucun itinéraire trouvé.");
    assert.equal(r.conseil, null);
  });
});

test("la limite par seconde de TomTom est absorbée par une seule relance", async () => {
  let n = 0; faux.panne = () => ++n === 1 && { statut: 429, code: "" };
  assert.equal((await poster("route/calcul", { de: ICI, vers: LA })).statut, 200); assert.equal(n, 2);
  faux.panne = () => { n++; return { statut: 429, code: "" }; }; n = 0;
  await muet(async () => assert.equal((await poster("route/calcul", { de: ICI, vers: LA })).statut, 503)); assert.equal(n, 2);
});

test("une réponse illisible pour le scooter ne cache pas l'autopartage", async () => {
  const vrai = faux.repondre; faux.repondre = async (u) => (u.includes("travelMode=motorcycle") ? new Response("<html>") : vrai(u));
  const r = await poster("route/calcul", { de: ICI, vers: LA, borne: BORNE });
  assert.match(r.options[0].erreur, /de travers/); assert.ok(r.options[1].total);
});

test("la recherche de lieu accepte une adresse ou des coordonnées", async () => {
  const { lieux } = await poster("route/lieu", { texte: "Gare de Lyon", pres: ICI });
  assert.deepEqual([lieux[0].nom, lieux[0].lat], ["Gare de Lyon", 48.8443]);
  assert.equal(faux.appels[0].searchParams.get("countrySet"), "FR");
  assert.equal((await poster("route/lieu", { texte: "48.85, 2.35" })).lieux[0].lon, 2.35);
  assert.equal(faux.appels.length, 1);
  assert.equal((await poster("route/lieu", { texte: " " })).statut, 400);
});

test("les données douteuses sont refusées avant tout appel", async () => {
  for (const c of [{}, { de: ICI }, { de: ICI, vers: { lat: 100, lon: 2 } }, { de: ICI, vers: { lat: "48", lon: 2 } }, { de: ICI, vers: LA, acces: "bus" }, { de: ICI, vers: LA, rdv: "demain" }, { de: ICI, vers: LA, rdv: "2020-01-01T10:00:00Z" }, { de: ICI, vers: LA, reglages: { marge: -1 } }, { de: ICI, vers: LA, borne: {} }]) assert.equal((await poster("route/calcul", c)).statut, 400, JSON.stringify(c));
  assert.equal(faux.appels.length, 0);
});

test("sans code, sans clé ou depuis un autre site, rien ne part", async () => {
  const c = { de: ICI, vers: LA };
  assert.equal((await poster("route/calcul", c, { Cookie: "" })).statut, 401);
  assert.equal((await poster("route/calcul", c, { Origin: "https://ailleurs.test" })).statut, 403);
  delete env.CLE_TOMTOM;
  const r = await poster("route/calcul", c);
  assert.equal(r.statut, 503); assert.match(r.erreur, /pas encore branché/);
  assert.equal(faux.appels.length, 0);
});

test("ni la clé ni les lieux n'apparaissent dans le journal ou la réponse", async () => {
  faux.panne = () => ({ statut: 403, code: "" });
  await muet(async (dit) => {
    const r = await poster("route/calcul", { de: ICI, vers: LA });
    assert.equal(r.statut, 502);
    assert.doesNotMatch(dit.join() + JSON.stringify(r), /cle-secrete|48\.8/);
  });
});

test("la position n'est permise que sur l'écran « Y aller »", () => {
  const [commun, reste] = readFileSync(new URL("../public/_headers", import.meta.url), "utf8").split("/route/*");
  assert.match(commun, /geolocation=\(\)/); assert.match(reste, /! Permissions-Policy\n.*geolocation=\(self\)/);
});

test("Waze reçoit le bon véhicule", () => {
  assert.equal(lienWaze(LA, true), "https://waze.com/ul?ll=48.835,2.241&navigate=yes&vehicle_type=motorcycle");
  assert.equal(lienWaze(LA, false), "https://waze.com/ul?ll=48.835,2.241&navigate=yes");
});
