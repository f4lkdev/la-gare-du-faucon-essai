// Shopping list : lit et complète la base Notion « Achats & veille prix ». Aucun article n'est supprimé.
import { simplifierLien } from "../public/partage.js";
import { ecrireComparaison, ecrirePrixVus, lireComparaison, lireCriteres, lirePrix, lirePrixVus, MAX, MOMENTS, nettoyerNom, STATUTS } from "../public/achats/suivi.js";
import { chercherProduit } from "./produit.js";
import { cheminListe, enMorceaux, enTexte, texteBrut } from "./univers.js";

const COLONNES = ["Article", "Lien", "Besoin / compatibilité", "Prix cible (€)", "Meilleur prix vu (€)", "Moment d'achat", "Statut", "Dernière vérif", "Où", "Prix vus", "Critères", "Comparaison", "Type de produit", "Référence"];
const sansTirets = (t) => String(t || "").replaceAll("-", "").toLowerCase();
const aujourdhui = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function creerAchats({ notion, Refus }) {
  function lire(page) {
    const p = page.properties || {}, absente = COLONNES.find((c) => !p[c]);
    if (absente) throw new Refus(502, `La base Achats est incomplète : la colonne « ${absente} » manque ou a changé de nom.`);
    const texte = (c) => texteBrut(p[c].rich_text).trim();
    const vus = lirePrixVus(texte("Prix vus")), comparaison = lireComparaison(texte("Comparaison"));
    const meilleur = p["Meilleur prix vu (€)"].number, date = (p["Dernière vérif"].date?.start || page.created_time || "").slice(0, 10);
    // Un prix noté avant La Gare n'est que dans « Meilleur prix vu » : il ouvre l'historique.
    if (!vus.prix.length && !vus.illisible && meilleur && date) vus.prix.push({ date, montant: meilleur, ou: nettoyerNom(texte("Où")) });
    const lien = p.Lien.url || "";
    return {
      id: page.id, notion: page.url || "", nom: texteBrut(p.Article.title).trim() || "Sans nom", lien: /^https?:\/\//i.test(lien) ? lien : "",
      besoin: texte("Besoin / compatibilité"), cible: p["Prix cible (€)"].number, meilleur, moment: p["Moment d'achat"].select?.name || "", statut: p.Statut.select?.name || "À étudier",
      type: texte("Type de produit"), reference: texte("Référence"), corrigible: Boolean(texte("Prix vus")), prix: vus.prix, criteres: lireCriteres(texte("Critères")), produits: comparaison.produits,
      illisibles: [vus.illisible && "Prix vus", comparaison.illisible && "Comparaison"].filter(Boolean),
    };
  }

  const base = (env) => { if (!env.ACHATS_ID) throw new Refus(500, "Configuration : il manque ACHATS_ID dans Cloudflare."); return env.ACHATS_ID; };
  function verifierTexte(valeur, maximum, quoi) {
    const t = typeof valeur === "string" ? valeur.trim() : "";
    if (t.length > maximum) throw new Refus(400, `${quoi} : ${maximum} caractères au maximum.`);
    return t;
  }
  function verifierNom(valeur, maximum, quoi) {
    const t = nettoyerNom(verifierTexte(valeur, maximum, quoi));
    if (!t) throw new Refus(400, `${quoi} : il manque un nom.`);
    return t;
  }
  function verifierPrix(valeur) {
    const n = lirePrix(valeur);
    if (!n) throw new Refus(400, "Écris un prix, par exemple 19,90.");
    return n;
  }
  const verifierChoix = (valeur, liste) => { if (!liste.includes(valeur)) throw new Refus(400, "Choix inconnu."); return valeur; };
  function verifierLien(valeur) {
    if (!valeur) return "";
    try { if (typeof valeur !== "string" || valeur.length > 2000) throw 0; return simplifierLien(valeur); } catch { throw new Refus(400, "Ce lien n'est pas valable."); }
  }

  // Infos lues sur la page du magasin, ou écrites à la main à l'ajout.
  const colonnesInfos = (type, reference) => ({ ...(type && { "Type de produit": { rich_text: enTexte(type) } }), ...(reference && { "Référence": { rich_text: enTexte(reference) } }) });
  const magasin = (lien) => { try { return new URL(lien).hostname.replace(/^www\./, ""); } catch { return ""; } };

  const colonnePrix = (prix, ancien) => ({
    "Prix vus": { rich_text: enMorceaux(ecrirePrixVus(prix)) }, "Dernière vérif": { date: { start: prix.at(-1).date } },
    "Meilleur prix vu (€)": { number: Math.min(...prix.map((p) => p.montant), ancien || Infinity) },
  });

  // Au maximum, le deuxième prix s'efface : le premier, d'avant les soldes, et le meilleur restent toujours.
  function faireDeLaPlace(prix) {
    if (prix.length < MAX.prix) return;
    const bas = Math.min(...prix.map((p) => p.montant));
    prix.splice(prix.findIndex((p) => p.montant === bas) === 1 ? 2 : 1, 1);
  }

  async function lister(env) {
    const articles = [];
    let suite;
    do {
      const r = await notion(env, cheminListe(base(env), COLONNES), { page_size: 100, sorts: [{ timestamp: "created_time", direction: "descending" }], ...(suite && { start_cursor: suite }) });
      articles.push(...(r.results || []).map(lire));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && articles.length < 500);
    return { articles };
  }

  // Le produit est déjà dans la liste : la fiche reçoit ce qui lui manque, et rien de ce qu'elle contient n'est remplacé.
  async function completer(env, id, { type, reference, besoin, cible, prix, ou }) {
    const a = lire(await notion(env, "/pages/" + id)), date = aujourdhui(), dernier = a.prix.at(-1);
    const suite = besoin && !a.besoin.includes(besoin) ? [a.besoin, besoin].filter(Boolean).join("\n") : "";
    const nouveau = prix && !a.illisibles.includes("Prix vus") && !(dernier?.date === date && dernier.montant === prix);
    if (nouveau) faireDeLaPlace(a.prix);
    const properties = {
      ...colonnesInfos(!a.type && type, !a.reference && reference), ...(suite && { "Besoin / compatibilité": { rich_text: enMorceaux(suite) } }),
      ...(cible && !a.cible && { "Prix cible (€)": { number: cible } }), ...(nouveau && colonnePrix([...a.prix, { date, montant: prix, ou }], a.meilleur)),
    };
    return Object.keys(properties).length ? lire(await notion(env, "/pages/" + id, { properties }, "PATCH")) : a;
  }

  async function creer(env, corps) {
    const nom = verifierTexte(corps.nom, 150, "Produit").replace(/\s+/g, " "), lien = verifierLien(corps.lien), besoin = verifierTexte(corps.besoin, 2000, "Besoin");
    if (!nom) throw new Refus(400, "Donne un nom au produit.");
    const moment = verifierChoix(corps.moment, MOMENTS), prix = corps.prix ? verifierPrix(corps.prix) : null, cible = corps.cible ? verifierPrix(corps.cible) : null;
    const type = verifierTexte(corps.type, 60, "Type de produit"), reference = verifierTexte(corps.reference, 120, "Référence");
    if (lien) {
      const { results } = await notion(env, cheminListe(base(env), COLONNES), { filter: { property: "Lien", url: { equals: lien } }, page_size: 1 });
      if (results?.length) return { article: await completer(env, results[0].id, { type, reference, besoin, cible, prix, ou: magasin(lien) }), deja: true };
    }
    const ou = magasin(lien);
    const page = await notion(env, "/pages", {
      parent: { type: "data_source_id", data_source_id: base(env) },
      properties: {
        Article: { title: enTexte(nom) }, "Besoin / compatibilité": { rich_text: enMorceaux(besoin) }, "Où": { rich_text: enTexte(ou) },
        "Moment d'achat": { select: { name: moment } }, Statut: { select: { name: "À étudier" } }, "Prix cible (€)": { number: cible }, ...colonnesInfos(type, reference),
        ...(lien && { Lien: { url: lien } }), ...(prix && colonnePrix([{ date: aujourdhui(), montant: prix, ou }])),
      },
    });
    return { article: lire(page) };
  }

  async function modifier(env, corps) {
    if (typeof corps.id !== "string" || !/^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i.test(corps.id)) throw new Refus(400, "Article inconnu.");
    // Lecture directe : une liste Notion peut avoir quelques secondes de retard.
    const page = await notion(env, "/pages/" + corps.id);
    if (page.in_trash || sansTirets(page.parent?.data_source_id) !== sansTirets(base(env))) throw new Refus(404, "Cet article n'est plus dans ta shopping list.");
    const a = lire(page);
    const lisible = (colonne) => { if (a.illisibles.includes(colonne)) throw new Refus(409, `Une ligne de « ${colonne} » est illisible dans Notion. Corrige-la d'abord, pour ne rien perdre.`); };
    const produit = () => { const p = a.produits.find((x) => x.nom === corps.produit); if (!p) throw new Refus(404, "Ce produit n'est plus dans la comparaison."); return p; };
    const colonneComparaison = () => ({ Comparaison: { rich_text: enMorceaux(ecrireComparaison(a.produits)) } });
    const colonneCriteres = () => ({ "Critères": { rich_text: enMorceaux(a.criteres.join("\n")) } });
    let properties, lecture = {};
    switch (corps.action) {
      case "prix": {
        lisible("Prix vus");
        const montant = verifierPrix(corps.prix), date = aujourdhui(), ou = nettoyerNom(verifierTexte(corps.ou, 60, "Magasin"));
        faireDeLaPlace(a.prix);
        properties = colonnePrix([...a.prix, { date, montant, ou }], a.meilleur);
        break;
      }
      // Prix du jour lu sur la page. Le type et la référence ne remplacent jamais ce qui est déjà écrit.
      case "lire-page": {
        lisible("Prix vus");
        if (!a.lien) throw new Refus(400, "Cette fiche n'a pas de lien.");
        const lu = await chercherProduit(a.lien), date = aujourdhui(), dernier = a.prix.at(-1);
        const infos = colonnesInfos(!a.type && lu.type, !a.reference && lu.reference);
        const nouveau = lu.prix && !(dernier?.date === date && dernier.montant === lu.prix);
        if (!lu.prix && !Object.keys(infos).length) throw new Refus(422, "Ce magasin ne se laisse pas lire. Note le prix à la main.");
        if (nouveau) faireDeLaPlace(a.prix);
        properties = { ...infos, ...(nouveau && colonnePrix([...a.prix, { date, montant: lu.prix, ou: magasin(a.lien) }], a.meilleur)) };
        lecture = { prixLu: lu.prix };
        if (!Object.keys(properties).length) return { article: a, ...lecture };
        break;
      }
      // Pour une faute de frappe : seul le dernier prix noté par La Gare s'enlève, et le meilleur prix est recalculé s'il venait de lui.
      case "retirer-prix": {
        lisible("Prix vus");
        const dernier = a.prix.at(-1);
        if (!a.corrigible || !dernier || dernier.montant !== corps.montant) throw new Refus(409, "Ce prix a déjà changé. Rouvre la fiche.");
        const reste = a.prix.slice(0, -1), autres = reste.map((p) => p.montant);
        properties = {
          "Prix vus": { rich_text: enMorceaux(ecrirePrixVus(reste)) }, "Dernière vérif": { date: reste.length ? { start: reste.at(-1).date } : null },
          ...(a.meilleur === dernier.montant && { "Meilleur prix vu (€)": { number: autres.length ? Math.min(...autres) : null } }),
        };
        break;
      }
      case "cible": properties = { "Prix cible (€)": { number: corps.prix ? verifierPrix(corps.prix) : null } }; break;
      case "moment": properties = { "Moment d'achat": { select: { name: verifierChoix(corps.valeur, MOMENTS) } } }; break;
      case "statut": properties = { Statut: { select: { name: verifierChoix(corps.valeur, STATUTS) } } }; break;
      case "ajouter-critere": {
        const c = verifierNom(corps.nom, 60, "Critère");
        if (a.criteres.includes(c)) throw new Refus(409, "Ce critère existe déjà.");
        if (a.criteres.length >= MAX.criteres) throw new Refus(400, `${MAX.criteres} critères au maximum.`);
        a.criteres.push(c); properties = colonneCriteres();
        break;
      }
      case "retirer-critere": {
        lisible("Comparaison");
        a.criteres = a.criteres.filter((c) => c !== corps.critere);
        for (const p of a.produits) delete p.avis[corps.critere];
        properties = { ...colonneCriteres(), ...colonneComparaison() };
        break;
      }
      case "ajouter-produit": {
        lisible("Comparaison");
        const nom = verifierNom(corps.nom, 80, "Produit");
        if (a.produits.some((p) => p.nom === nom)) throw new Refus(409, "Ce produit est déjà comparé.");
        if (a.produits.length >= MAX.produits) throw new Refus(400, `${MAX.produits} produits au maximum.`);
        a.produits.push({ nom, prix: corps.prix ? verifierPrix(corps.prix) : null, avis: {} }); properties = colonneComparaison();
        break;
      }
      case "retirer-produit": lisible("Comparaison"); a.produits = a.produits.filter((p) => p !== produit()); properties = colonneComparaison(); break;
      case "avis": {
        lisible("Comparaison");
        if (!a.criteres.includes(corps.critere)) throw new Refus(404, "Ce critère n'existe plus.");
        const p = produit();
        if (corps.valeur === "") delete p.avis[corps.critere]; else p.avis[corps.critere] = verifierChoix(corps.valeur, ["oui", "non"]);
        properties = colonneComparaison();
        break;
      }
      default: throw new Refus(400, "Action inconnue.");
    }
    return { article: lire(await notion(env, "/pages/" + page.id, { properties }, "PATCH")), ...lecture };
  }

  async function lireLien(valeur) {
    const lien = verifierLien(valeur);
    if (!lien) throw new Refus(400, "Ce lien n'est pas valable.");
    const { nom, prix, type, reference } = await chercherProduit(lien);
    return { nom, prix, type, reference };
  }

  return { lireLien, lister, creer, modifier };
}
