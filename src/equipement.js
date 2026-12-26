// Équipement : réunit l'inventaire du matériel et la bibliothèque des logiciels. Aucune fiche n'est supprimée.
import { lirePrix } from "../public/achats/suivi.js";
import { CADRES, estSorti, lienDrive, NUMERO, prochainNumero } from "../public/equipement/regles.js";
import { cheminListe, enTexte, texteBrut } from "./univers.js";

const MAX_LISTE = 1000, ACHAT = ["Acheté le", "Magasin", "Prix payé (€)", "Cadre", "Facture", "Original papier"];
const sansTirets = (t) => String(t || "").replaceAll("-", "").toLowerCase();
const jourParis = (d) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const jour = (d) => (!d ? "" : d.length <= 10 ? d : jourParis(new Date(d)));

export const BASES_EQUIPEMENT = [
  { cle: "MATERIEL_ID", genre: "materiel", nom: "Inventaire matériel", titre: "Élément", modele: "Marque et modèle", etat: "État", neuf: "En service", vente: ["Vendu le", "Prix de vente (€)", "Fin de garantie"] },
  { cle: "LOGICIELS_ID", genre: "logiciel", nom: "Bibliothèque des logiciels et outils numériques", titre: "Logiciel", modele: "Licence", etat: "Statut personnel", neuf: "Utilisé actuellement", vente: [] },
];

export function creerEquipement({ notion, Refus }) {
  const colonnes = (b) => [b.titre, b.modele, "Catégorie", b.etat, ...ACHAT, ...b.vente];
  function lire(b, page) {
    const p = page.properties || {}, absente = colonnes(b).find((c) => !p[c]);
    if (absente) throw new Refus(502, `Base « ${b.nom} » : la colonne « ${absente} » manque ou a changé de nom.`);
    const texte = (c) => (p[c].select ? p[c].select.name : texteBrut(p[c].rich_text).trim()), facture = p.Facture.url || "";
    return {
      id: page.id, genre: b.genre, notion: page.url || "", nom: texteBrut(p[b.titre].title).trim() || "Sans nom", modele: texte(b.modele), categorie: texte("Catégorie"), etat: texte(b.etat),
      date: jour(p["Acheté le"].date?.start), magasin: texte("Magasin"), prix: p["Prix payé (€)"].number, cadre: texte("Cadre"), facture: /^https:\/\//i.test(facture) ? facture : "", original: texte("Original papier"),
      vendu: b.vente.length ? jour(p["Vendu le"].date?.start) : "", prixVente: b.vente.length ? p["Prix de vente (€)"].number : null,
      garantie: b.vente.length ? jour(p["Fin de garantie"].date?.start) : "",
    };
  }

  const idBase = (env, b) => { if (!env[b.cle]) throw new Refus(500, `Configuration : il manque ${b.cle} dans Cloudflare.`); return env[b.cle]; };
  async function listerBase(env, b) {
    const lignes = [];
    let suite;
    do {
      const r = await notion(env, cheminListe(idBase(env, b), colonnes(b)), { page_size: 100, sorts: [{ timestamp: "created_time", direction: "descending" }], ...(suite && { start_cursor: suite }) });
      lignes.push(...(r.results || []).map((p) => lire(b, p)));
      suite = r.has_more ? r.next_cursor : null;
    } while (suite && lignes.length < MAX_LISTE);
    return { lignes, coupee: Boolean(suite) };
  }

  // Une base en panne ou pas encore connectée ne cache pas l'autre. Elle vaut « null », jamais une liste vide.
  async function lister(env) {
    const lues = await Promise.allSettled(BASES_EQUIPEMENT.map((b) => listerBase(env, b)));
    const pannes = lues.filter((l) => l.status === "rejected").map((l) => l.reason), imprevue = pannes.find((e) => !(e instanceof Refus));
    if (imprevue) throw imprevue;
    if (pannes.length === lues.length) throw pannes[0];
    const [materiel, logiciels] = lues.map((l) => l.value?.lignes || null);
    return { materiel, logiciels, soucis: [...pannes.map((e) => e.message), ...BASES_EQUIPEMENT.filter((_, i) => lues[i].value?.coupee).map((b) => `Base « ${b.nom} » : seules les ${MAX_LISTE} premières lignes sont affichées.`)] };
  }

  function verifierTexte(valeur, maximum, quoi) {
    const t = typeof valeur === "string" ? valeur.replace(/\s+/g, " ").trim() : "";
    if (t.length > maximum) throw new Refus(400, `${quoi} : ${maximum} caractères au maximum.`);
    return t;
  }
  function verifierPrix(valeur) {
    if (valeur === undefined || valeur === null || valeur === "") return null;
    const n = lirePrix(valeur);
    if (!n) throw new Refus(400, "Écris un prix, par exemple 19,90.");
    return n;
  }
  function verifierDate(valeur) {
    if (!valeur) return null;
    const d = typeof valeur === "string" && /^(19|20)\d{2}-\d{2}-\d{2}$/.test(valeur) ? new Date(valeur + "T00:00:00Z") : null;
    if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valeur) throw new Refus(400, "Cette date n'est pas valable.");
    if (valeur > jourParis(new Date())) throw new Refus(400, "Cette date est dans le futur.");
    return valeur;
  }
  const verifierCadre = (v) => { if (!CADRES.includes(v)) throw new Refus(400, "Choix inconnu."); return v; };
  const enDate = (d) => ({ date: d ? { start: d } : null });
  const colonnesAchat = (corps) => ({ "Acheté le": enDate(verifierDate(corps.date)), Magasin: { rich_text: enTexte(verifierTexte(corps.magasin, 80, "Magasin")) }, "Prix payé (€)": { number: verifierPrix(corps.prix) } });

  const ID = /^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i;
  // Lecture directe : une liste Notion peut avoir quelques secondes de retard.
  async function ouvrir(env, id, bases, message) {
    if (typeof id !== "string" || !ID.test(id)) throw new Refus(400, message);
    const page = await notion(env, "/pages/" + id), b = bases.find((x) => env[x.cle] && sansTirets(page.parent?.data_source_id) === sansTirets(env[x.cle]));
    if (page.in_trash || !b) throw new Refus(404, message);
    return { page, b };
  }

  async function creer(env, corps) {
    const b = BASES_EQUIPEMENT.find((x) => x.genre === corps.genre);
    if (!b) throw new Refus(400, "Choisis entre matériel et logiciel.");
    const nom = verifierTexte(corps.nom, 150, "Nom");
    if (!nom) throw new Refus(400, "Donne un nom à cet équipement.");
    const modele = b.genre === "materiel" ? verifierTexte(corps.modele, 150, "Marque et modèle") : "", achat = colonnesAchat(corps), cadre = verifierCadre(corps.cadre);
    const article = corps.article ? (await ouvrir(env, corps.article, [{ cle: "ACHATS_ID" }], "Cet article n'est plus dans ta shopping list.")).page : null;
    // Un envoi répété après une coupure ne crée pas de deuxième fiche.
    const { results } = await notion(env, cheminListe(idBase(env, b), colonnes(b)), { filter: { property: b.titre, title: { equals: nom } }, page_size: 100 });
    if ((results || []).some((p) => !estSorti(lire(b, p)))) throw new Refus(409, `« ${nom} » est déjà dans ton équipement. Si c'est un deuxième exemplaire, change un peu le nom.`);
    const page = await notion(env, "/pages", {
      parent: { type: "data_source_id", data_source_id: idBase(env, b) },
      properties: { [b.titre]: { title: enTexte(nom) }, [b.etat]: { select: { name: b.neuf } }, ...(modele && { [b.modele]: { rich_text: enTexte(modele) } }), ...achat, Cadre: { select: { name: cadre } } },
    });
    const rendu = { equipement: lire(b, page) };
    if (!article) return rendu;
    // La fiche existe : une panne ici ne doit pas faire croire que rien n'est enregistré.
    try { await notion(env, "/pages/" + article.id, { properties: { Statut: { select: { name: "Acheté" } } } }, "PATCH"); }
    catch (e) { if (!(e instanceof Refus)) throw e; rendu.souci = "Ajouté à ton équipement, mais l'article n'a pas pu passer en « Acheté » dans ta shopping list. Change-le là-bas."; }
    return rendu;
  }

  async function modifier(env, corps) {
    const { page, b } = await ouvrir(env, corps.id, BASES_EQUIPEMENT, "Cette fiche n'est plus dans ton équipement."), x = lire(b, page);
    const vendable = () => { if (!b.vente.length) throw new Refus(400, "Un logiciel ne se marque pas comme vendu."); };
    let properties;
    switch (corps.action) {
      case "achat":
        properties = colonnesAchat(corps);
        if (x.original && !properties["Acheté le"].date) throw new Refus(409, "Garde une date : l'original papier est classé par date d'achat.");
        break;
      case "cadre": properties = { Cadre: { select: { name: verifierCadre(corps.valeur) } } }; break;
      case "facture": {
        const lien = corps.lien ? lienDrive(corps.lien) : "";
        if (corps.lien && (!lien || lien.length > 2000)) throw new Refus(400, "Colle le lien d'un fichier Google Drive.");
        properties = { Facture: { url: lien || null } };
        break;
      }
      case "original": {
        if (corps.valeur !== true) { properties = { "Original papier": { rich_text: [] } }; break; }
        if (x.original) return { equipement: x };
        if (!x.date) throw new Refus(409, "Note d'abord la date d'achat : le classeur est rangé par date.");
        const { materiel, logiciels, soucis } = await lister(env);
        if (soucis.length) throw new Refus(502, "Numéro impossible à choisir sans lire tout l'équipement. " + soucis[0]);
        // « connus » : numéros déjà vus par la page, au cas où la liste de Notion aurait quelques secondes de retard.
        const connus = Array.isArray(corps.connus) ? corps.connus.slice(0, 2 * MAX_LISTE).filter((n) => typeof n === "string" && n.length <= 12 && NUMERO.test(n)) : [];
        properties = { "Original papier": { rich_text: enTexte(prochainNumero(x.date.slice(0, 4), [...connus, ...[...materiel, ...logiciels].map((e) => e.original)])) } };
        break;
      }
      case "vendre": {
        vendable();
        const date = verifierDate(corps.date);
        if (!date) throw new Refus(400, "Il manque la date de vente.");
        if (x.date && date < x.date) throw new Refus(400, "La vente ne peut pas être avant l'achat.");
        properties = { "Vendu le": enDate(date), "Prix de vente (€)": { number: verifierPrix(corps.prix) }, [b.etat]: { select: { name: "Vendu" } } };
        break;
      }
      case "annuler-vente":
        vendable();
        // L'état d'avant la vente n'est pas connu : « À vendre » est le plus proche.
        properties = { "Vendu le": { date: null }, "Prix de vente (€)": { number: null }, ...(x.etat === "Vendu" && { [b.etat]: { select: { name: "À vendre" } } }) };
        break;
      default: throw new Refus(400, "Action inconnue.");
    }
    return { equipement: lire(b, await notion(env, "/pages/" + page.id, { properties }, "PATCH")) };
  }
  return { lister, creer, modifier };
}
