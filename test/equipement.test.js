import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { consigne, filtrer, finGarantie, lienDrive, listeAssurance, prochainNumero } from "../public/equipement/regles.js";
import { BASES, creerFauxNotion, idFaux } from "./faux-notion.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test", DRIVE = "https://drive.google.com/file/d/abc/view";
let faux, env, cookie;
globalThis.fetch = async (url, o) => (await faux.repondre(url, o)) || Response.json({ code: "object_not_found" }, { status: 404 });
const appeler = async (chemin, corps, plus = {}) => {
  const r = await worker.fetch(new Request(BASE + "/api/" + chemin, { method: corps ? "POST" : "GET", headers: { Cookie: cookie, Origin: BASE, ...(corps && { "Content-Type": "application/json" }), ...plus }, body: corps && JSON.stringify(corps) }), env);
  return { statut: r.status, entetes: r.headers, ...(await r.json()) };
};
const creer = (plus) => appeler("equipement", { genre: "materiel", nom: "Clavier", cadre: "Personnel", ...plus });
const modifier = (x, corps) => appeler("equipement/modifier", { id: x.id, ...corps });
const page = (id) => faux.pages.find((p) => p.id === id);
test.beforeEach(async () => {
  faux = creerFauxNotion(); cookie = "";
  env = { NOTION_TOKEN: "jeton", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", ACHATS_ID: BASES.achats, MATERIEL_ID: BASES.materiel, LOGICIELS_ID: BASES.logiciels, ASSETS: { fetch: async () => new Response("page") } };
  cookie = (await appeler("connexion", { code: CODE })).entetes.get("Set-Cookie").split(";")[0];
});

test("équipement : sans connexion ou depuis un autre site, rien n'est lu ni écrit", async () => {
  assert.equal((await appeler("equipement", { nom: "A" }, { Origin: "https://pirate.test" })).statut, 403);
  cookie = "";
  for (const [c, corps] of [["equipement"], ["equipement", { nom: "A" }], ["equipement/modifier", { id: "x" }]]) assert.equal((await appeler(c, corps)).statut, 401);
  assert.equal(faux.appels.length, 0);
});

test("équipement : un achat s'ajoute avec son magasin, son prix et sa date", async () => {
  const { statut, equipement: x } = await creer({ modele: "Marque B", magasin: " Boutique  du coin ", prix: "24,99", date: "2026-11-25" });
  assert.equal(statut, 201);
  assert.deepEqual([x.genre, x.nom, x.modele, x.magasin, x.prix, x.date, x.cadre, x.etat, x.vendu], ["materiel", "Clavier", "Marque B", "Boutique du coin", 24.99, "2026-11-25", "Personnel", "En service", ""]);
  const l = (await creer({ genre: "logiciel", nom: "Éditeur", cadre: "Professionnel" })).equipement;
  assert.deepEqual([l.genre, l.etat, l.cadre, l.prix, l.date], ["logiciel", "Utilisé actuellement", "Professionnel", null, ""]);
  const r = await appeler("equipement");
  assert.deepEqual([r.materiel.length, r.logiciels.length, r.soucis], [1, 1, []]);
});

test("équipement : une saisie fausse est refusée sans rien écrire", async () => {
  for (const plus of [{ nom: " " }, { genre: "autre" }, { cadre: "Autre" }, { prix: "cher" }, { date: "2026-02-30" }, { date: "2999-01-01" }, { date: 5 }, { nom: "a".repeat(151) }]) assert.equal((await creer(plus)).statut, 400, JSON.stringify(plus));
  assert.equal(faux.pages.length, 0);
});

test("équipement : un article acheté passe en « Acheté », et un deuxième envoi ne crée pas de doublon", async () => {
  const { article } = await appeler("achats", { nom: "Clavier", moment: "Soldes" });
  assert.equal((await creer({ article: article.id })).statut, 201);
  assert.equal(page(article.id).properties.Statut.select.name, "Acheté");
  assert.equal((await creer({ article: article.id })).statut, 409);
  assert.equal(faux.pages.length, 2);
  assert.equal((await creer({ nom: "Souris", article: faux.pages[1].id })).statut, 404); // une fiche d'équipement n'est pas un article
});

test("équipement : si l'article ne peut pas changer de statut, l'ajout est gardé et c'est dit", async () => {
  const { article } = await appeler("achats", { nom: "Clavier", moment: "Soldes" });
  faux.panne = (m) => m === "PATCH";
  const r = await creer({ article: article.id });
  assert.equal(r.statut, 201); assert.match(r.souci, /Acheté/); assert.equal(r.equipement.nom, "Clavier");
});

test("équipement : l'achat se corrige, et seules ses colonnes changent", async () => {
  const x = (await creer({ prix: "10", date: "2026-01-02" })).equipement;
  const r = (await modifier(x, { action: "achat", magasin: "Ailleurs", prix: "", date: "2026-01-03" })).equipement;
  assert.deepEqual([r.magasin, r.prix, r.date, r.nom], ["Ailleurs", null, "2026-01-03", "Clavier"]);
  assert.deepEqual(Object.keys(faux.appels.at(-1).corps.properties), ["Acheté le", "Magasin", "Prix payé (€)"]);
});

test("équipement : seule une facture gardée dans Drive se relie", async () => {
  const x = (await creer()).equipement;
  for (const lien of ["javascript:alert(1)", "http://drive.google.com/file/d/a", "https://drive.google.com.pirate.fr/a", "https://exemple.fr/facture.pdf", 5]) assert.equal((await modifier(x, { action: "facture", lien })).statut, 400, String(lien));
  assert.equal((await modifier(x, { action: "facture", lien: DRIVE })).equipement.facture, DRIVE);
  assert.equal((await modifier(x, { action: "facture", lien: "" })).equipement.facture, "");
  assert.equal(lienDrive("https://drive.google.com/"), "");
});

test("classeur : un numéro par original, par année d'achat, partagé entre matériel et logiciels", async () => {
  const a = (await creer({ nom: "A", date: "2026-03-01" })).equipement, b = (await creer({ nom: "B", genre: "logiciel", date: "2026-01-01" })).equipement, c = (await creer({ nom: "C", date: "2025-01-01" })).equipement, d = (await creer({ nom: "D" })).equipement;
  const numero = async (x, plus) => (await modifier(x, { action: "original", valeur: true, ...plus })).equipement?.original;
  assert.equal(await numero(a), "2026-001"); assert.equal(await numero(a), "2026-001"); // redemander ne change rien
  assert.equal(await numero(b, { connus: ["2026-004", "n'importe quoi", 7] }), "2026-005"); assert.equal(await numero(c), "2025-001");
  assert.equal((await modifier(d, { action: "original", valeur: true })).statut, 409);
  assert.equal((await modifier(a, { action: "achat", date: "" })).statut, 409);
  assert.equal((await modifier(a, { action: "original", valeur: false })).equipement.original, "");
  assert.equal(prochainNumero("2026", ["2026-009", "2025-040", "boîte bleue"]), "2026-010");
});

test("classeur : pas de numéro si une des deux bases est illisible", async () => {
  const x = (await creer({ date: "2026-03-01" })).equipement;
  env.LOGICIELS_ID = idFaux(999);
  assert.equal((await modifier(x, { action: "original", valeur: true })).statut, 502);
  assert.equal(page(x.id).properties["Original papier"].rich_text.length, 0);
});

test("vente : la fiche et la facture restent, et la vente s'annule", async () => {
  const x = (await creer({ date: "2026-03-01" })).equipement;
  await modifier(x, { action: "facture", lien: DRIVE });
  assert.equal((await modifier(x, { action: "vendre", date: "2026-02-01" })).statut, 400);
  assert.equal((await modifier(x, { action: "vendre" })).statut, 400);
  const v = (await modifier(x, { action: "vendre", date: "2026-04-01", prix: "12" })).equipement;
  assert.deepEqual([v.vendu, v.prixVente, v.facture, v.etat], ["2026-04-01", 12, DRIVE, "Vendu"]);
  assert.equal((await creer()).statut, 201); // racheter le même objet reste possible
  const a = (await modifier(x, { action: "annuler-vente" })).equipement;
  assert.deepEqual([a.vendu, a.prixVente, a.etat], ["", null, "À vendre"]);
  const l = (await creer({ genre: "logiciel", nom: "L" })).equipement;
  assert.equal((await modifier(l, { action: "vendre", date: "2026-04-01" })).statut, 400);
});

test("équipement : une base pas encore connectée est nommée, l'autre s'affiche", async () => {
  await creer(); env.LOGICIELS_ID = idFaux(999);
  const r = await appeler("equipement");
  assert.deepEqual([r.materiel.length, r.logiciels], [1, null]); assert.match(r.soucis[0], /Bibliothèque des logiciels.*connexion/);
  env.MATERIEL_ID = idFaux(998);
  assert.equal((await appeler("equipement")).statut, 502);
  assert.match((await creer()).erreur, /Inventaire matériel/);
});

test("équipement : une fiche d'une autre base ou à la corbeille ne se modifie pas", async () => {
  const { article } = await appeler("achats", { nom: "Lampe", moment: "Soldes" }), x = (await creer()).equipement;
  assert.equal((await modifier(article, { action: "cadre", valeur: "Personnel" })).statut, 404);
  assert.equal((await modifier({ id: "../users" }, { action: "cadre", valeur: "Personnel" })).statut, 400);
  assert.equal((await modifier(x, { action: "effacer" })).statut, 400);
  page(x.id).in_trash = true;
  assert.equal((await modifier(x, { action: "cadre", valeur: "Personnel" })).statut, 404);
});

test("listes : filtres, recherche, assurance et garantie", () => {
  const f = (nom, plus) => ({ nom, modele: "", categorie: "", magasin: "", date: "", prix: null, facture: "", cadre: "", vendu: "", ...plus });
  const l = [f("Écran", { modele: "Marque A" }), f("Clavier", { prix: 10, cadre: "Professionnel" }), f("Casque", { prix: 20, facture: DRIVE }), f("Vélo", { prix: 90, vendu: "2026-01-01" }), f("Hub", { prix: 30, etat: "Retourné" })], noms = (...a) => filtrer(l, ...a).map((x) => x.nom);
  assert.deepEqual(noms("Tout"), ["Écran", "Clavier", "Casque"]); assert.deepEqual(noms("Personnel"), ["Écran", "Casque"]); assert.deepEqual(noms("Professionnel"), ["Clavier"]);
  assert.deepEqual(noms("Sans facture"), ["Clavier"]); assert.deepEqual(noms("Vendu ou rendu"), ["Vélo", "Hub"]); assert.deepEqual(noms("Tout", "ecran marque"), ["Écran"]);
  assert.equal(listeAssurance(l).split("\n").length, 2); assert.doesNotMatch(listeAssurance(l), /Vélo|Écran|Hub/);
  assert.equal(finGarantie("2026-11-25"), "2028-11-25"); assert.equal(finGarantie("2024-02-29"), "2026-02-28");
  assert.match(consigne(l[1]), /Objet : Clavier\nMagasin : inconnu/);
});
