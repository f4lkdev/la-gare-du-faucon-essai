// Règles du module Équipement, utilisées par la page et par le serveur.
import { euros } from "../achats/suivi.js";

export const CADRES = ["Personnel", "Professionnel"];
export const jourLong = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export const estAchete = (x) => Boolean(x.date || x.magasin || x.prix || x.facture);
export const estPro = (x) => x.cadre === "Professionnel"; // sans choix, un équipement est personnel
// Vendu ou rendu au magasin : la fiche reste, mais l'objet n'est plus là. L'état peut aussi être changé directement dans Notion.
export const estSorti = (x) => Boolean(x.vendu) || x.etat === "Vendu" || x.etat === "Retourné";
// Ce qui est encore là et dont l'achat est noté : la base des factures et de l'assurance.
export const possedes = (liste) => liste.filter((x) => estAchete(x) && !estSorti(x));

export function filtrer(liste, filtre, recherche = "") {
  const simple = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), mots = simple(recherche).split(/\s+/).filter(Boolean);
  const garde = { Tout: () => true, Personnel: (x) => !estPro(x), Professionnel: estPro, "Sans facture": (x) => estAchete(x) && !x.facture }[filtre];
  return liste.filter((x) => (filtre === "Vendu ou rendu" ? estSorti(x) : !estSorti(x) && garde(x)) && mots.every((m) => simple([x.nom, x.modele, x.categorie].join(" ")).includes(m)));
}

// Garantie légale de conformité : deux ans à partir de la livraison, pour un particulier qui achète à un professionnel.
export function finGarantie(date) {
  const [a, m, j] = date.split("-").map(Number), fin = new Date(Date.UTC(a + 2, m - 1, j));
  return (fin.getUTCMonth() === m - 1 ? fin : new Date(Date.UTC(a + 2, m, 0))).toISOString().slice(0, 10); // 29 février
}

// Classeur papier : un numéro par original, « année d'achat - ordre ». Un numéro écrit à la main sous une autre forme est laissé de côté.
export const NUMERO = /^(\d{4})-(\d{3,})$/;
export function prochainNumero(annee, numeros) {
  const pris = numeros.flatMap((n) => { const [, a, ordre] = NUMERO.exec(n) || []; return a === annee ? [Number(ordre)] : []; });
  return annee + "-" + String(Math.max(0, ...pris) + 1).padStart(3, "0");
}

// Seul un fichier de Drive est relié : c'est là que les copies sont gardées.
export function lienDrive(valeur) {
  try {
    const u = new URL(String(valeur).trim());
    return u.protocol === "https:" && ["drive.google.com", "docs.google.com"].includes(u.hostname) && u.pathname.length > 1 ? u.href : "";
  } catch { return ""; }
}

export const REGLE = `Règle de rangement des factures
1. Notion fait foi pour l'équipement. Une fiche par objet, jamais de doublon.
2. Vérifier que la facture n'est pas déjà dans Drive. Ne rien supprimer ni remplacer.
3. La déposer dans Drive : dossier Equipements, puis le dossier de sa catégorie. En cas de doute : A_trier.
4. Nom du fichier : AAAA-MM-JJ_Facture-Magasin_Objet.pdf, avec la date d'achat.
5. Compléter la fiche Notion : Acheté le, Magasin, Prix payé (€), Facture (lien du fichier).
6. Un original papier a un numéro, par exemple 2026-001, noté dans « Original papier ».
7. Si une information manque, le dire. Ne rien deviner.`;

// Message prêt à coller dans n'importe quelle IA.
export const consigne = (x) => [
  "Cherche dans mes mails la facture de cet achat, puis range-la.", "",
  `Objet : ${x.nom}${x.modele ? ` (${x.modele})` : ""}`, `Magasin : ${x.magasin || "inconnu"}`, `Date d'achat : ${x.date ? jourLong(x.date) : "inconnue"}`, `Prix : ${x.prix ? euros(x.prix) : "inconnu"}`,
  ...(x.notion ? [`Fiche Notion : ${x.notion}`] : []), "", REGLE].join("\n");

export const listeAssurance = (liste) => possedes(liste).map((x) => [x.nom, x.modele, x.magasin, x.date && jourLong(x.date), x.prix ? euros(x.prix) : "prix inconnu", x.facture ? "facture : " + x.facture : "sans facture"].filter(Boolean).join(" ; ")).join("\n");
