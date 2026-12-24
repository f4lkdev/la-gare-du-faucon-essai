import test from "node:test";
import assert from "node:assert/strict";
import { adressePublique, chercherProduit, lireProduit, nomDepuisLien } from "../src/produit.js";

const LIEN = "https://www.magasin.fr/barre-lumineuse-magnetique-2000-mah";
const ld = (...x) => x.map((d) => `<script type="application/ld+json">${typeof d === "string" ? d : JSON.stringify(d)}</script>`).join("");
const page = (corps, plus = {}) => new Response(corps, { headers: { "Content-Type": "text/html; charset=utf-8" }, ...plus });
let reponses, vus;
globalThis.fetch = async (url) => { vus.push(url); const r = reponses[url]; if (!r) throw new Error("injoignable"); return r(); };
test.beforeEach(() => { reponses = {}; vus = []; });

test("fiche complète : nom, prix, type et référence du fabricant", () => {
  const p = lireProduit(ld({ "@type": "BreadcrumbList", itemListElement: [{ item: { name: "Accueil" } }] }, { "@type": "Product", name: "Barre lumineuse", brand: { name: "Xiaomi" }, mpn: "BHR8956GL", sku: "108", category: "Lampes", offers: { price: "14.99", priceCurrency: "EUR", shippingDetails: { shippingRate: { value: "10.75" } } } }), LIEN);
  assert.deepEqual(p, { nom: "Barre lumineuse", prix: 14.99, type: "Lampes", reference: "Xiaomi BHR8956GL" });
});

test("type pris dans le fil d'Ariane, tailles au même prix, texte codé en HTML", () => {
  const fil = { "@type": "BreadcrumbList", itemListElement: [{ item: { name: "Accueil" } }, { item: { name: "gants moto" } }, { name: "gants moto chauffants" }, { name: "Gants d&#039;hiver" }] };
  const p = lireProduit(ld(fil, { "@type": "Product", name: "Gants d&#039;hiver", brand: "TEKRIDE", offers: [{ price: "129.9", priceCurrency: "EUR" }, { price: 129.9 }] }), LIEN);
  assert.deepEqual(p, { nom: "Gants d'hiver", prix: 129.9, type: "Gants moto chauffants", reference: "TEKRIDE" });
});

test("@graph, variantes, fourchette de prix et autre devise", () => {
  assert.equal(lireProduit(ld({ "@graph": [{ "@type": ["Product", "Thing"], name: "A", offers: { "@type": "AggregateOffer", lowPrice: "1299.00", priceCurrency: "EUR" } }] }), LIEN).prix, 1299);
  assert.equal(lireProduit(ld({ "@type": "ProductGroup", name: "A", hasVariant: [{ "@type": "Product", offers: { price: 30, priceCurrency: "EUR" } }, { "@type": "Product", offers: { price: 25, priceCurrency: "EUR" } }] }), LIEN).prix, 25);
  assert.equal(lireProduit(ld({ "@type": "Product", name: "A", offers: { price: 30, priceCurrency: "USD" } }), LIEN).prix, null);
});

test("sans devise, un prix ne compte que si la page parle d'euros", () => {
  const sans = ld({ "@type": "Product", name: "A", offers: { price: 30 } }), og = '<meta property="og:title" content="A"><meta property="product:price:amount" content="30">';
  for (const h of [sans, og]) { assert.equal(lireProduit(h, LIEN).prix, null); assert.equal(lireProduit(h + "<b>30&euro;</b>", LIEN).prix, 30); }
});

test("le prix du neuf passe avant celui de l'occasion", () => {
  const o = (price, itemCondition) => ({ price, priceCurrency: "EUR", itemCondition: "https://schema.org/" + itemCondition }), prix = (...offers) => lireProduit(ld({ "@type": "Product", name: "A", offers }), LIEN).prix;
  assert.equal(prix(o(12, "UsedCondition"), o(20, "NewCondition")), 20); assert.equal(prix(o(12, "RefurbishedCondition")), 12);
});

test("sans schema.org : Open Graph, puis l'adresse ; un bloc cassé ne gêne pas", () => {
  const og = lireProduit(ld("{cassé") + `<meta property="og:title" content="Lampe d&eacute;co | Magasin"><meta content='19,90' property='product:price:amount'> 19,90 €`, LIEN);
  assert.equal(og.nom, "Lampe déco"); assert.equal(og.prix, 19.9);
  assert.deepEqual(lireProduit("<title>Un instant…</title>", LIEN), { nom: "Barre lumineuse magnetique 2000 mah", prix: null, type: "", reference: "" });
});

test("nom tiré de l'adresse", () => {
  assert.equal(nomDepuisLien("https://www.speedway.fr/379529-gants-chauffants-noir.html"), "Gants chauffants noir");
  assert.equal(nomDepuisLien("https://www.amazon.fr/Nikwax-Impermeabilisant-Spray/dp/B0012345AB?x=1"), "Nikwax Impermeabilisant Spray");
  assert.equal(nomDepuisLien("https://amzn.eu/d/06GP8Fn8"), "");
  assert.equal(nomDepuisLien("https://a.fr/%E0%A4%A"), "");
});

test("seuls les sites publics sont lus", async () => {
  for (const l of ["http://127.0.0.1/a", "http://[::1]/", "http://2130706433/", "http://0x7f.1/", "https://localhost/", "https://box.local/", "https://a.fr:8080/", "https://u:p@a.fr/", "ftp://a.fr/", "x"]) assert.equal(adressePublique(l), null, l);
  assert.ok(adressePublique(LIEN));
  reponses[LIEN] = () => new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } });
  assert.equal((await chercherProduit(LIEN)).prix, null); assert.deepEqual(vus, [LIEN]);
});

test("lien court suivi, magasin fermé et retour à l'accueil : le nom reste, sans faux prix", async () => {
  const court = "https://court.fr/d/abc", produit = ld({ "@type": "Product", name: "Lampe", offers: { price: 12, priceCurrency: "EUR" } });
  reponses[court] = () => new Response(null, { status: 301, headers: { Location: LIEN } });
  reponses[LIEN] = () => page(produit); assert.equal((await chercherProduit(court)).prix, 12);
  reponses[LIEN] = () => page(produit, { status: 403 }); assert.deepEqual(await chercherProduit(court), { nom: "Barre lumineuse magnetique 2000 mah", prix: null, type: "", reference: "" });
  reponses[LIEN] = () => new Response(null, { status: 302, headers: { Location: "/" } });
  reponses["https://www.magasin.fr/"] = () => page(produit); assert.equal((await chercherProduit(LIEN)).prix, null);
  vus = []; reponses[court] = () => new Response(null, { status: 302, headers: { Location: court } });
  await chercherProduit(court); assert.equal(vus.length, 5);
  assert.equal((await chercherProduit("https://absent.fr/petite-lampe")).nom, "Petite lampe");
});

test("une page énorme ou piégée est lue en temps limité", async () => {
  reponses[LIEN] = () => page("<meta ".repeat(500000)); const debut = Date.now();
  await chercherProduit(LIEN); for (const m of ['<script type="application/ld+json">', "</script application/ld+json>", "<", " ", "content='"]) lireProduit(`<meta property="og:title" content="${"<".repeat(9)}">` + m.repeat(60000), LIEN);
  lireProduit(ld({ "@type": "Product", name: "<".repeat(200000), category: " ".repeat(200000) }), LIEN);
  assert.ok(Date.now() - debut < 2000, String(Date.now() - debut));
});
