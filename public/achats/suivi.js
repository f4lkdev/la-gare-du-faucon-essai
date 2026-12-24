// Règles de la Shopping list, utilisées par la page et par le serveur.
export const STATUTS = ["À étudier", "En veille", "Prêt à acheter", "Acheté", "Abandonné"];
export const MOMENTS = ["Soldes", "Dès que prix cible", "Pas pressé"];
export const MAX = { prix: 60, criteres: 8, produits: 3 };

export const estRegle = (a) => a.statut === "Acheté" || a.statut === "Abandonné";
export const euros = (n) => n.toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + "\u00a0€";

// « 1 299,90 € » ou « 1.299,90 » → 1299.9 ; null si ce n'est pas un prix.
export function lirePrix(valeur) {
  let t = String(valeur ?? "").replace(/[\s€]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return null;
  return Number(t) || null;
}

// Un nom entre dans une ligne de Notion : les séparateurs en sont retirés.
export const nettoyerNom = (t) => String(t ?? "").replace(/[|;:\s]+/g, " ").trim();

// Colonnes lisibles à l'œil dans Notion. Une ligne modifiée à la main et illisible est signalée, jamais effacée.
const lignes = (texte) => String(texte || "").split("\n").map((l) => l.trim()).filter(Boolean);
const enNombre = (n) => String(n).replace(".", ",");

export function lirePrixVus(texte) {
  let illisible = false;
  const prix = lignes(texte).flatMap((l) => {
    const [date, montant, ...ou] = l.split("|").map((x) => x.trim()), n = lirePrix(montant);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !n) { illisible = true; return []; }
    return [{ date, montant: n, ou: ou.join(" ") }];
  });
  return { prix, illisible };
}
export const ecrirePrixVus = (prix) => prix.map((p) => [p.date, enNombre(p.montant), p.ou].filter(Boolean).join(" | ")).join("\n");

export const lireCriteres = (texte) => [...new Set(lignes(texte).map(nettoyerNom).filter(Boolean))];

export function lireComparaison(texte) {
  let illisible = false;
  const produits = lignes(texte).flatMap((l) => {
    const [nom, montant = "", avis = "", ...trop] = l.split("|").map((x) => x.trim()), prix = lirePrix(montant), notes = {};
    if (!nom || (montant && !prix) || trop.length) { illisible = true; return []; }
    for (const a of avis.split(";").map((x) => x.trim()).filter(Boolean)) {
      const [, critere, v] = /^(.+?)\s*:\s*(oui|non)$/i.exec(a) || [];
      if (critere) notes[nettoyerNom(critere)] = v.toLowerCase(); else illisible = true;
    }
    return [{ nom, prix, avis: notes }];
  });
  return { produits, illisible };
}
export const ecrireComparaison = (produits) => produits.map((p) => [p.nom, p.prix ? enNombre(p.prix) : "", Object.entries(p.avis).map(([c, v]) => `${c} : ${v}`).join(" ; ")].join(" | ").replace(/(\s*\|\s*)+$/, "")).join("\n");

// Soldes d'hiver 2027, dates nationales (economie.gouv.fr). À compléter à chaque saison.
export const SOLDES = [{ debut: "2027-01-06", fin: "2027-02-09" }];
const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function prochainesSoldes(aujourdhui) {
  const s = SOLDES.find((x) => x.fin >= aujourdhui);
  if (!s) return null;
  const avant = jours(aujourdhui, s.debut), reste = jours(aujourdhui, s.fin);
  const titre = avant > 1 ? `Soldes dans ${avant} jours` : avant === 1 ? "Les soldes commencent demain" : reste === 0 ? "Dernier jour des soldes" : `Soldes en cours, encore ${reste} jour${reste > 1 ? "s" : ""}`;
  return { ...s, avant, titre };
}

export function bilan(criteres, produits) {
  if (!criteres.length || !produits.length) return "";
  const notes = produits.map((p) => ({ nom: p.nom, oui: criteres.filter((c) => p.avis[c] === "oui").length, vide: criteres.filter((c) => !p.avis[c]).length }));
  const vides = notes.reduce((n, p) => n + p.vide, 0), mieux = Math.max(...notes.map((p) => p.oui)), tete = notes.filter((p) => p.oui === mieux);
  if (vides) return `Encore ${vides} point${vides > 1 ? "s" : ""} à vérifier avant de choisir.`;
  if (!mieux) return "Aucun produit ne répond à tes critères.";
  const score = `${mieux} critère${mieux > 1 ? "s" : ""} sur ${criteres.length}`;
  return tete.length > 1 ? `Égalité à ${score} : le prix départage.` : `${tete[0].nom} répond à ${score}.`;
}

// Message prêt à coller dans une IA, avec l'en-tête de la BTLIA.
export function demandeIA(a, date) {
  return [`[BTLIA] DE : David`, "RÉPONSE À : —", `PROJET : Shopping list | TYPE : DEMANDE | OBJET : ${a.nom} | ${date}`, "",
    ...(a.type ? [`Type de produit : ${a.type}`] : []), ...(a.reference ? [`Référence : ${a.reference}`] : []),
    `Besoin : ${a.besoin || "à préciser"}`, `Critères : ${a.criteres.join(" ; ") || "à proposer"}`,
    `Produits repérés : ${a.produits.map((p) => p.nom + (p.prix ? ` (${euros(p.prix)})` : "")).join(" ; ") || "aucun"}`,
    ...(a.lien ? [`Lien : ${a.lien}`] : []), `Meilleur prix vu : ${a.meilleur ? euros(a.meilleur) : "aucun"}`,
    ...(a.cible ? [`Prix visé : ${euros(a.cible)}`] : []), `Moment prévu : ${a.moment || "à décider"}`, "",
    "Dis-moi quel produit répond le mieux au besoin, s'il existe mieux au même prix, et s'il faut attendre. Cite tes sources et la date des prix."].join("\n");
}
