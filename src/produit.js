// Lit la page d'un magasin, une seule fois et à la demande de David, pour remplir nom, prix, type et référence.
// Ce sont les données que le magasin publie pour les moteurs de recherche (schema.org). Un magasin qui refuse n'est pas contourné.
import { lirePrix } from "../public/achats/suivi.js";

const MAXIMUM = 2_000_000, ETAPES = 5;
const ENTITES = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", rsquo: "’", euro: "€", eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", agrave: "à", acirc: "â", ccedil: "ç", icirc: "î", iuml: "ï", ocirc: "ô", ugrave: "ù", ucirc: "û" };

const lettre = (n) => { try { return String.fromCodePoint(n); } catch { return ""; } };
const texte = (t, maximum) => (typeof t !== "string" && typeof t !== "number" ? "" : String(t)
  .replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (tout, d, h, nom) => (d ? lettre(Number(d)) : h ? lettre(parseInt(h, 16)) : ENTITES[nom.toLowerCase()] ?? tout))
  .replace(/<[^<>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, maximum));
const liste = (x) => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);
const nomDe = (x, maximum) => texte(x && typeof x === "object" ? x.name : x, maximum);

// Seulement un site public : ni adresse chiffrée, ni nom de réseau local, ni port particulier.
export function adressePublique(lien) {
  let u;
  try { u = new URL(lien); } catch { return null; }
  const h = u.hostname.toLowerCase();
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return null;
  if (!/^[a-z0-9.-]+\.[a-z][a-z0-9-]*[a-z0-9]$/.test(h) || /(^|\.)(localhost|local|internal|intranet|lan|home|test|invalid)$/.test(h)) return null;
  return u;
}

// À défaut de mieux, l'adresse contient souvent le nom : « /379529-gants-chauffants-noir.html » → « Gants chauffants noir ».
export function nomDepuisLien(lien) {
  let morceaux;
  try { morceaux = decodeURIComponent(new URL(lien).pathname).split("/"); } catch { return ""; }
  const noms = morceaux.map((m) => m.replace(/\.(html?|php|aspx?)$/i, "").split(/[-_+\s]+/).filter(Boolean)).map((mots) => { while (/^\d{4,}$/.test(mots[0] || "")) mots.shift(); return mots; }).filter((mots) => mots.filter((m) => /\p{L}{2}/u.test(m)).length >= 2);
  const nom = noms.sort((a, b) => b.length - a.length)[0]?.join(" ").slice(0, 150).trim() || "";
  return nom.charAt(0).toUpperCase() + nom.slice(1);
}

const estDe = (x, types) => liste(x?.["@type"]).some((t) => types.includes(t));
// Parcourt toutes les données publiées, sans se perdre dans une page anormale.
function objets(racines) {
  const vus = [], file = [...racines];
  while (file.length && vus.length < 5000) {
    const x = file.shift();
    if (!x || typeof x !== "object") continue;
    if (Array.isArray(x)) { file.push(...x.slice(0, 1000)); continue; }
    vus.push(x); file.push(x["@graph"], x.mainEntity, x.hasVariant);
  }
  return vus;
}

function montant(valeur) {
  if (typeof valeur === "string" && !/^\s*\d+(\.\d+)?\s*$/.test(valeur)) return lirePrix(valeur);
  const n = Math.round(Number(valeur) * 100) / 100;
  return n > 0 && n < 1e6 ? n : null;
}
// Sans devise indiquée, le prix ne compte que si la page parle d'euros.
function prixDe(produit, enEuros) {
  const offres = liste(produit.offers).flatMap((o) => (o?.offers && !o.lowPrice ? liste(o.offers) : [o]));
  const neuves = offres.filter((o) => !/used|refurbished|damaged/i.test(String(o?.itemCondition || ""))); // un prix d'occasion n'est pas celui du neuf
  const prix = (neuves.length ? neuves : offres).flatMap((o) => {
    const detail = liste(o?.priceSpecification)[0], devise = o?.priceCurrency || detail?.priceCurrency;
    const n = (devise ? devise !== "EUR" : !enEuros) ? null : montant(o?.price ?? o?.lowPrice ?? detail?.price);
    return n ? [n] : [];
  });
  return prix.length ? Math.min(...prix) : null;
}

export function lireProduit(html, lien) {
  const balises = html.match(/<meta\b[^<>]{1,3000}>/gi) || [];
  const meta = (nom) => {
    const voulu = new RegExp(`(?:property|name|itemprop)\\s*=\\s*["']${nom}["']`, "i"), m = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(balises.find((x) => voulu.test(x)) || "");
    return m ? texte(m[1] ?? m[2], 300) : "";
  };
  const donnees = [];
  // Recherche pas à pas : le temps de lecture reste proportionnel à la taille de la page.
  for (let i = html.indexOf("application/ld+json"); i >= 0; i = html.indexOf("application/ld+json", i + 1)) {
    const debut = html.indexOf(">", i) + 1, fin = debut && html.indexOf("</script", debut);
    if (!debut || fin < 0) break;
    try { donnees.push(JSON.parse(html.slice(debut, fin).replace(/^\s*(<!--|\/\/<!\[CDATA\[)|(-->|\/\/\]\]>)\s*$/g, ""))); } catch { /* bloc mal écrit par le magasin */ }
    i = fin;
  }
  const tous = objets(donnees), p = tous.find((x) => estDe(x, ["Product", "ProductGroup"]) && texte(x.name, 1)) || {};
  const variante = liste(p.hasVariant)[0] || {}, fil = tous.find((x) => estDe(x, ["BreadcrumbList"]));
  const nom = texte(p.name, 150) || meta("og:title").replace(/\s+[|–]\s+[^|–]*$/, "").slice(0, 150);
  const cle = (t) => t.toLowerCase();
  const chemin = liste(fil?.itemListElement).map((x) => nomDe(x?.item?.name ? x.item : x, 60)).filter((n) => n && cle(n) !== cle(nom) && !/^(accueil|home)$/i.test(n));
  const type = nomDe(liste(p.category)[0], 200).split(/\s*[>/]\s*/).filter(Boolean).at(-1) || (p.name && chemin.at(-1)) || "";
  const marque = nomDe(liste(p.brand)[0], 40), de = (x) => nomDe(x.mpn, 60) || nomDe(x.model, 60) || nomDe(x.gtin13 ?? x.gtin, 60) || nomDe(x.sku, 60);
  const code = de(p) || de(variante);
  const enEuros = /€|&euro;|&#8364;|\bEUR\b/i.test(html), devise = meta("product:price:currency") || meta("og:price:currency");
  const prixMeta = (devise ? devise !== "EUR" : !enEuros) ? "" : meta("product:price:amount") || meta("og:price:amount");
  return {
    nom: nom || nomDepuisLien(lien), prix: prixDe(p, enEuros) || (liste(p.hasVariant).map((v) => prixDe(v, enEuros)).filter(Boolean).sort((a, b) => a - b)[0] ?? null) || (prixMeta ? montant(prixMeta) : null),
    type: type.charAt(0).toUpperCase() + type.slice(1, 60),
    reference: code && marque && !cle(code).startsWith(cle(marque)) ? marque + " " + code : code || marque,
  };
}

async function lireDebut(reponse) {
  const lecteur = reponse.body?.getReader();
  if (!lecteur) return "";
  const morceaux = [];
  let taille = 0;
  while (taille < MAXIMUM) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value); taille += value.length;
  }
  if (taille >= MAXIMUM) await lecteur.cancel().catch(() => {});
  const jeu = /charset=["']?([\w-]+)/i.exec(reponse.headers.get("Content-Type") || "")?.[1] || "utf-8";
  let decodeur;
  try { decodeur = new TextDecoder(jeu); } catch { decodeur = new TextDecoder(); }
  return morceaux.map((m) => decodeur.decode(m, { stream: true })).join("") + decodeur.decode();
}

// Ne lève jamais d'erreur : si le magasin refuse, il reste le nom tiré de l'adresse.
export async function chercherProduit(lien) {
  const depart = adressePublique(lien), limite = AbortSignal.timeout(9000);
  let u = depart;
  try {
    for (let i = 0; u && i < ETAPES; i++) {
      const r = await fetch(u.href, { redirect: "manual", signal: limite, headers: { Accept: "text/html", "Accept-Language": "fr-FR,fr;q=0.9", "User-Agent": "Mozilla/5.0 (compatible; LaGare/0.5)" } });
      if (r.status >= 300 && r.status < 400 && r.headers.get("Location")) {
        await r.body?.cancel();
        const suivante = adressePublique(new URL(r.headers.get("Location"), u).href);
        if (!suivante) break;
        u = suivante; continue;
      }
      const accueil = u.pathname === "/" && depart.pathname !== "/"; // produit retiré ou robot renvoyé à l'accueil
      if (r.status !== 200 || accueil || !/html/i.test(r.headers.get("Content-Type") || "")) { await r.body?.cancel(); break; }
      return lireProduit(await lireDebut(r), u.href);
    }
  } catch { /* magasin injoignable ou trop lent */ }
  return { nom: nomDepuisLien(u?.href || lien) || nomDepuisLien(lien), prix: null, type: "", reference: "" };
}
