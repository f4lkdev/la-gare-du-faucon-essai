import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { bilan, demandeIA, ecrireComparaison, ecrirePrixVus, lireComparaison, lirePrix, lirePrixVus, prochainesSoldes } from "../public/achats/suivi.js";
import { BASES, creerFauxNotion } from "./faux-notion.js";

const CODE = "un-code-de-test-assez-long-0123", BASE = "https://la-gare.test";
let faux, env, cookie, magasin;
globalThis.fetch = async (url, o) => (String(url).startsWith("https://www.magasin.fr/") && magasin?.()) || (await faux.repondre(url, o)) || Response.json({ code: "object_not_found" }, { status: 404 });
const appeler = async (chemin, corps, plus = {}) => {
  const r = await worker.fetch(new Request(BASE + chemin, { method: corps ? "POST" : "GET", headers: { Cookie: cookie, Origin: BASE, ...(corps && { "Content-Type": "application/json" }), ...plus }, body: corps && JSON.stringify(corps) }), env);
  return { statut: r.status, entetes: r.headers, ...(await r.json()) };
};
const modifier = (id, corps) => appeler("/api/achats/modifier", { id, ...corps });
const creer = async (plus) => (await appeler("/api/achats", { nom: "Lampe", moment: "Soldes", ...plus })).article;
const texte = (c, p = faux.pages[0]) => p.properties[c].rich_text.map((m) => m.plain_text).join("");
const poser = (c, t) => { faux.pages[0].properties[c] = { rich_text: [{ plain_text: t }] }; };
test.beforeEach(async () => {
  faux = creerFauxNotion(); cookie = ""; magasin = null;
  env = { NOTION_TOKEN: "jeton", CODE_ACCES: CODE, SOURCES_ID: "base", UNIVERS_ID: "univers", ACHATS_ID: BASES.achats, ASSETS: { fetch: async () => new Response("page") } };
  cookie = (await appeler("/api/connexion", { code: CODE })).entetes.get("Set-Cookie").split(";")[0];
});

test("sans connexion ou depuis un autre site, rien n'est lu ni écrit", async () => {
  assert.equal((await appeler("/api/achats", { nom: "A", moment: "Soldes" }, { Origin: "https://pirate.test" })).statut, 403);
  cookie = "";
  for (const [c, corps] of [["/api/achats"], ["/api/achats", { nom: "A" }], ["/api/achats/modifier", { id: "x" }]]) assert.equal((await appeler(c, corps)).statut, 401);
  assert.equal(faux.appels.length, 0);
});

test("un prix se lit avec virgule, point, espaces ou euro", () => {
  for (const [t, n] of [["19,90", 19.9], ["1 299,90 €", 1299.9], ["1.299,90", 1299.9], ["45", 45], ["24.5", 24.5]]) assert.equal(lirePrix(t), n, t);
  for (const t of ["", "0", "-5", "abc", "1.299", "12,345", null, "1e5", "9999999"]) assert.equal(lirePrix(t), null, String(t));
});

test("les colonnes se relisent telles qu'elles ont été écrites, et une ligne illisible est signalée", () => {
  const prix = [{ date: "2026-12-24", montant: 39.9, ou: "amazon.fr" }, { date: "2027-01-06", montant: 30, ou: "" }];
  assert.deepEqual(lirePrixVus(ecrirePrixVus(prix)), { prix, illisible: false });
  assert.equal(lirePrixVus("2026-12-24 | 12\nvu chez Paul").illisible, true);
  const produits = [{ nom: "A", prix: 12.5, avis: { Pince: "oui", "Port USB": "non" } }, { nom: "B", prix: null, avis: {} }, { nom: "C", prix: null, avis: { Pince: "non" } }];
  assert.deepEqual(lireComparaison(ecrireComparaison(produits)), { produits, illisible: false });
  for (const t of ["A | cher", "A | 12 | Pince", "A | 12 | Pince : oui | note"]) assert.equal(lireComparaison(t).illisible, true, t);
});

test("les soldes d'hiver 2027 sont annoncées aux bonnes dates", () => {
  const titre = (d) => prochainesSoldes(d)?.titre;
  assert.equal(titre("2026-12-24"), "Soldes dans 13 jours"); assert.equal(titre("2027-01-05"), "Les soldes commencent demain");
  assert.equal(titre("2027-01-06"), "Soldes en cours, encore 34 jours"); assert.equal(titre("2027-02-08"), "Soldes en cours, encore 1 jour");
  assert.equal(titre("2027-02-09"), "Dernier jour des soldes"); assert.equal(titre("2027-02-10"), undefined);
});

test("le bilan attend tous les avis, puis nomme le meilleur ou l'égalité", () => {
  const p = (nom, avis) => ({ nom, prix: null, avis });
  assert.equal(bilan(["x"], []), ""); assert.equal(bilan(["x", "y"], [p("A", { x: "oui" })]), "Encore 1 point à vérifier avant de choisir.");
  assert.equal(bilan(["x", "y"], [p("A", { x: "oui", y: "oui" }), p("B", { x: "oui", y: "non" })]), "A répond à 2 critères sur 2.");
  assert.match(bilan(["x"], [p("A", { x: "oui" }), p("B", { x: "oui" })]), /^Égalité à 1 critère sur 1/);
  assert.equal(bilan(["x"], [p("A", { x: "non" })]), "Aucun produit ne répond à tes critères.");
});

test("un produit est mis de côté avec son lien nettoyé et son premier prix", async () => {
  const a = await creer({ lien: "https://www.magasin.fr/lampe?id=3&utm_source=x", besoin: "Lire le soir", prix: "39,90", cible: "30" });
  assert.equal(a.lien, "https://www.magasin.fr/lampe?id=3"); assert.equal(a.meilleur, 39.9); assert.equal(a.cible, 30); assert.equal(a.statut, "À étudier");
  assert.equal(a.prix.length, 1); assert.match(texte("Prix vus"), /^\d{4}-\d{2}-\d{2} \| 39,9 \| magasin\.fr$/);
  assert.equal((await appeler("/api/achats")).articles.length, 1);
});

test("le même lien n'est pas ajouté deux fois : la fiche existante est complétée, rien n'est remplacé", async () => {
  const a = await creer({ nom: "Ma lampe", lien: "https://magasin.fr/a", besoin: "Lire", prix: "20" });
  const encore = () => appeler("/api/achats", { nom: "Autre", moment: "Pas pressé", lien: "https://magasin.fr/a?utm_source=mail", besoin: "Le soir", prix: "15", cible: "10", type: "Lampes", reference: "X1" });
  const r = await encore(), b = r.article;
  assert.equal(r.deja, true); assert.equal(b.id, a.id); assert.equal(faux.pages.length, 1);
  assert.deepEqual([b.nom, b.moment, b.besoin, b.type, b.reference, b.cible, b.meilleur], ["Ma lampe", "Soldes", "Lire\nLe soir", "Lampes", "X1", 10, 15]);
  assert.deepEqual(b.prix.map((p) => p.montant), [20, 15]);
  const avant = faux.appels.length; assert.deepEqual((await encore()).article, b);
  assert.ok(!faux.appels.slice(avant).some((x) => x.methode === "PATCH"));
  poser("Prix vus", "illisible"); await appeler("/api/achats", { nom: "A", moment: "Soldes", lien: "https://magasin.fr/a", prix: "3" }); assert.equal(texte("Prix vus"), "illisible");
});

test("les saisies fausses sont refusées sans rien écrire", async () => {
  for (const c of [{ nom: " " }, { moment: "Demain" }, { prix: "cher" }, { cible: "-1" }, { lien: "javascript:alert(1)" }, { nom: "x".repeat(151) }]) assert.equal((await appeler("/api/achats", { nom: "A", moment: "Soldes", ...c })).statut, 400, JSON.stringify(c));
  assert.equal(faux.pages.length, 0);
});

test("noter un prix garde l'historique et le meilleur prix", async () => {
  const { id } = await creer({ prix: "40" });
  await modifier(id, { action: "prix", prix: "32,50" });
  const r = await modifier(id, { action: "prix", prix: "36" });
  assert.deepEqual(r.article.prix.map((p) => p.montant), [40, 32.5, 36]); assert.equal(r.article.meilleur, 32.5);
});

test("un ancien prix, noté dans Notion avant La Gare, ouvre l'historique", async () => {
  const { id } = await creer();
  Object.assign(faux.pages[0].properties, { "Meilleur prix vu (€)": { number: 21.99 }, "Dernière vérif": { date: { start: "2026-11-27" } } }); poser("Où", "Amazon (43 €/L)");
  const r = await modifier(id, { action: "prix", prix: "25" });
  assert.deepEqual(r.article.prix[0], { date: "2026-11-27", montant: 21.99, ou: "Amazon (43 €/L)" }); assert.equal(r.article.meilleur, 21.99);
});

test("au-delà du maximum, le premier prix reste", async () => {
  const { id } = await creer();
  poser("Prix vus", Array.from({ length: 60 }, (_, i) => `2026-12-01 | ${100 + i}`).join("\n"));
  const { article } = await modifier(id, { action: "prix", prix: "90" });
  assert.equal(article.prix.length, 60); assert.equal(article.prix[0].montant, 100); assert.equal(article.prix.at(-1).montant, 90);
});

test("critères, produits et avis s'ajoutent, changent et se retirent", async () => {
  const { id } = await creer();
  await modifier(id, { action: "ajouter-critere", nom: "Pince ; solide : oui | non" }); // séparateurs retirés
  await modifier(id, { action: "ajouter-critere", nom: "Port USB" });
  await modifier(id, { action: "ajouter-produit", nom: "Modèle A", prix: "20" });
  let { article } = await modifier(id, { action: "avis", produit: "Modèle A", critere: "Port USB", valeur: "oui" });
  assert.deepEqual(article.criteres, ["Pince solide oui non", "Port USB"]); assert.deepEqual(article.produits, [{ nom: "Modèle A", prix: 20, avis: { "Port USB": "oui" } }]);
  ({ article } = await modifier(id, { action: "retirer-critere", critere: "Port USB" })); assert.deepEqual(article.produits[0].avis, {});
  ({ article } = await modifier(id, { action: "retirer-produit", produit: "Modèle A" })); assert.deepEqual(article.produits, []);
  await modifier(id, { action: "ajouter-produit", nom: "Modèle B" });
  assert.equal((await modifier(id, { action: "retirer-produit", produit: "Inconnu" })).statut, 404);
  assert.equal((await modifier(id, { action: "avis", produit: "Modèle A", critere: "Pince solide oui non", valeur: "oui" })).statut, 404);
});

test("une ligne écrite à la main et illisible n'est jamais effacée", async () => {
  const { id } = await creer();
  poser("Prix vus", "vu chez Paul à 20"); poser("Comparaison", "Modèle A | pas cher");
  for (const c of [{ action: "prix", prix: "12" }, { action: "ajouter-produit", nom: "B" }, { action: "retirer-critere", critere: "x" }]) assert.equal((await modifier(id, c)).statut, 409);
  assert.equal(texte("Prix vus"), "vu chez Paul à 20"); assert.equal(texte("Comparaison"), "Modèle A | pas cher");
  assert.equal((await modifier(id, { action: "statut", valeur: "Acheté" })).article.statut, "Acheté");
});

test("une page d'une autre base ne peut pas être modifiée", async () => {
  const { id } = await creer(); faux.pages[0].parent = { data_source_id: BASES.notes };
  assert.equal((await modifier(id, { action: "statut", valeur: "Acheté" })).statut, 404);
  assert.equal((await modifier("../users", { action: "statut", valeur: "Acheté" })).statut, 400);
});

test("base non reliée ou colonne manquante : le message dit quoi faire", async () => {
  await creer(); delete faux.pages[0].properties["Critères"];
  assert.match((await appeler("/api/achats")).erreur, /« Critères » manque/);
  env.ACHATS_ID = "00000000-0000-0000-0000-000000000999";
  assert.match((await appeler("/api/achats")).erreur, /Achats & veille prix/);
  delete env.ACHATS_ID; assert.match((await appeler("/api/achats")).erreur, /ACHATS_ID/);
});

test("la demande à une IA porte l'en-tête de la BTLIA et les données de la fiche", () => {
  const t = demandeIA({ nom: "Lampe", besoin: "", criteres: ["Pince"], produits: [{ nom: "A", prix: 20, avis: {} }], lien: "", meilleur: 20, cible: null, moment: "Soldes" }, "24/12/2026");
  assert.deepEqual(t.split("\n").slice(0, 3), ["[BTLIA] DE : David", "RÉPONSE À : —", "PROJET : Shopping list | TYPE : DEMANDE | OBJET : Lampe | 24/12/2026"]);
  assert.match(t, /Produits repérés : A \(20\u00a0€\)/);
});

const pageProduit = (prix) => () => new Response(`<script type="application/ld+json">${JSON.stringify({ "@type": "Product", name: "Lampe", mpn: "X1", category: "Lampes", offers: { price: prix, priceCurrency: "EUR" } })}</script>`, { headers: { "Content-Type": "text/html" } });

test("la page du magasin remplit l'ajout ; type et référence vont dans Notion", async () => {
  magasin = pageProduit("14.99");
  const chemin = "/api/achats/produit?lien=" + encodeURIComponent("https://www.magasin.fr/lampe");
  const { nom, prix, type, reference } = await appeler(chemin);
  assert.deepEqual({ nom, prix, type, reference }, { nom: "Lampe", prix: 14.99, type: "Lampes", reference: "X1" });
  const a = await creer({ type, reference, prix: "14,99" });
  assert.equal(a.type, "Lampes"); assert.equal(texte("Référence"), "X1");
  assert.equal((await appeler("/api/achats/produit?lien=javascript:1")).statut, 400); assert.equal((await appeler("/api/achats/produit")).statut, 400);
  cookie = ""; assert.equal((await appeler(chemin)).statut, 401);
});

test("lire le prix du jour : noté une fois, sans remplacer ce qui est écrit à la main", async () => {
  const { id } = await creer({ lien: "https://www.magasin.fr/lampe", prix: "20", type: "Mon type" });
  magasin = pageProduit("15"); let r = await modifier(id, { action: "lire-page" });
  assert.equal(r.prixLu, 15); assert.equal(r.article.meilleur, 15); assert.equal(r.article.type, "Mon type"); assert.equal(r.article.reference, "X1");
  r = await modifier(id, { action: "lire-page" }); assert.deepEqual(r.article.prix.map((p) => p.montant), [20, 15]);
  magasin = () => new Response("", { status: 403 }); assert.equal((await modifier(id, { action: "lire-page" })).statut, 422);
  assert.equal((await modifier((await creer({})).id, { action: "lire-page" })).statut, 400);
});

test("un prix noté par erreur s'enlève, et le meilleur prix est recalculé", async () => {
  const { id } = await creer({ prix: "40" });
  await modifier(id, { action: "prix", prix: "4" });
  assert.equal((await modifier(id, { action: "retirer-prix", montant: 40 })).statut, 409);
  let { article } = await modifier(id, { action: "retirer-prix", montant: 4 });
  assert.equal(article.meilleur, 40); assert.equal(article.prix.length, 1);
  ({ article } = await modifier(id, { action: "retirer-prix", montant: 40 }));
  assert.equal(article.meilleur, null); assert.deepEqual(article.prix, []);
  // Un prix d'avant La Gare n'est pas effacé.
  Object.assign(faux.pages[0].properties, { "Meilleur prix vu (€)": { number: 22 }, "Dernière vérif": { date: { start: "2026-11-27" } } });
  assert.equal((await modifier(id, { action: "retirer-prix", montant: 22 })).statut, 409);
});

test("retirer une erreur rend le vrai meilleur prix, même ancien ou sans date de vérification", async () => {
  const { id } = await creer({});
  Object.assign(faux.pages[0].properties, { "Meilleur prix vu (€)": { number: 22 } });
  await modifier(id, { action: "prix", prix: "4" });
  assert.equal((await modifier(id, { action: "retirer-prix", montant: 4 })).article.meilleur, 22);
  poser("Prix vus", ["2026-01-01 | 100", "2026-01-02 | 50", ...Array(58).fill("2026-01-03 | 90")].join("\n")); faux.pages[0].properties["Meilleur prix vu (€)"] = { number: 50 };
  for (const prix of ["95", "5"]) await modifier(id, { action: "prix", prix });
  const { article } = await modifier(id, { action: "retirer-prix", montant: 5 });
  assert.equal(article.meilleur, 50); assert.equal(article.prix[0].montant, 100); assert.equal(article.prix.length, 59);
});
