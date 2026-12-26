// Écran « Équipement » : matériel, logiciels, factures et classeur papier. Tout est lu et écrit dans Notion.
import { euros, lirePrix } from "../achats/suivi.js";
import { CADRES, consigne, estAchete, estPro, estSorti, filtrer, finGarantie, jourLong, lienDrive, listeAssurance, possedes, REGLE } from "./regles.js";

const $ = (id) => document.getElementById(id);
const FILTRES = ["Tout", ...CADRES, "Sans facture", "Vendu ou rendu"], GENRES = { materiel: "Du matériel", logiciel: "Un logiciel" };
let donnees = null, articles = null, occupe = false, minuteur = null, filtre = "Tout", recherche = "", brouillon = {};
try { brouillon = JSON.parse(sessionStorage.getItem("gare-equipement")) || {}; } catch { /* stockage indisponible */ }
const garderBrouillon = (b) => { brouillon = b; try { sessionStorage.setItem("gare-equipement", JSON.stringify(b)); } catch { /* la saisie reste dans la page */ } };

// Crée un élément. Les textes passent par textContent : rien de Notion n'est lu comme du code.
function el(nom, options = {}, ...enfants) {
  const { classe, style, ...reste } = options, e = document.createElement(nom);
  if (classe) e.className = classe;
  for (const [k, v] of Object.entries(style || {})) e.style[k] = v;
  for (const [k, v] of Object.entries(reste)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
  e.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== "" && x !== false));
  return e;
}
const bouton = (texte, action, classe = "") => el("button", { type: "button", classe, onclick: action }, texte);
const vers = (texte, href) => el("a", { classe: "bouton", href }, texte);
const dehors = (texte, href, classe = "bouton") => el("a", { classe, href, target: "_blank", rel: "noopener noreferrer" }, texte);
const doux = (texte) => el("p", { classe: "doux" }, texte);

function dire(texte, reste = false) {
  clearTimeout(minuteur);
  $("etat").replaceChildren(texte);
  if (texte && !reste) minuteur = setTimeout(() => $("etat").replaceChildren(), 4000);
}
async function api(chemin, corps) {
  let r;
  try { r = await fetch("/api/" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion. Rien n'est perdu : réessaie."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.erreur || "Erreur " + r.status), { statut: r.status });
  return d;
}
function gererErreur(e) {
  if (e.statut === 401) dire(el("a", { href: "../" }, "Entre d'abord ton code dans La Gare, puis reviens ici."), true);
  else dire(e.message, true);
}

const tous = () => [...(donnees.materiel || []), ...(donnees.logiciels || [])];
function remplacer(x) {
  const liste = donnees[x.genre === "logiciel" ? "logiciels" : "materiel"], i = liste?.findIndex((y) => y.id === x.id);
  if (!liste) return;
  if (i < 0) liste.unshift(x); else liste[i] = x;
}
// Une demande à la fois : deux modifications de la même fiche ne doivent pas se croiser.
async function envoyer(chemin, corps, message) {
  if (occupe) return null;
  occupe = true; dire("Enregistrement…", true);
  try { const r = await api(chemin, corps); remplacer(r.equipement); dire(r.souci || message, Boolean(r.souci)); return r.equipement; }
  catch (e) { gererErreur(e); return null; }
  finally { occupe = false; }
}
const modifier = async (x, corps, message) => { const r = await envoyer("equipement/modifier", { id: x.id, ...corps }, message); if (r) dessiner(); return r; };
const copier = (texte, message, detail) => async () => { try { await navigator.clipboard.writeText(texte); dire(message); } catch { if (detail) detail.open = true; dire("Copie refusée : sélectionne le texte."); } };
const aujourdhui = () => new Intl.DateTimeFormat("fr-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

// --- Listes ---

const onglets = (ici) => el("nav", { classe: "onglets", "aria-label": "Listes" }, [["../achats/", "Shopping"], ["#materiel", "Matériel"], ["#logiciels", "Logiciels"]].map(([href, nom]) => el("a", { href, "aria-current": href === ici && "page" }, nom)));
const tete = (ici) => [el("div", { classe: "tete" }, el("h1", {}, "Équipement"), vers("Ajouter", "#ajout")), onglets(ici), ...donnees.soucis.map((s) => el("p", { classe: "non" }, s))];
const preuve = (x) => (x.facture ? el("span", { classe: "preuve oui" }, "Facture") : estAchete(x) ? el("span", { classe: "preuve" }, "Sans facture") : null);
const ligne = (x) => el("a", { classe: "article", href: "#e-" + x.id }, el("span", {}, el("b", {}, x.nom), el("small", {}, [x.modele, x.vendu ? "vendu le " + jourLong(x.vendu) : x.etat].filter(Boolean).join(", "))), preuve(x));
function puces(valeurs, actuelle, choisir) {
  return el("div", { classe: "choix" }, valeurs.map((v) => { const b = bouton(v, () => choisir(v)); b.setAttribute("aria-pressed", String(v === actuelle)); return b; }));
}

function resume() {
  const achats = possedes(tous()), rangees = achats.filter((x) => x.facture).length, s = rangees > 1 ? "s" : "";
  if (!achats.length) return null;
  return el("section", { classe: "factures" }, el("strong", {}, rangees === achats.length ? "Toutes tes factures sont rangées" : `${rangees} facture${s} rangée${s} pour ${achats.length} achat${achats.length > 1 ? "s" : ""}`),
    el("div", { classe: "jauge", "aria-hidden": "true" }, el("i", { style: { width: (rangees / achats.length) * 100 + "%" } })),
    el("div", { classe: "liens" }, el("a", { href: "#factures" }, "Mes factures"), el("a", { href: "#assurance" }, "Liste pour l'assurance")));
}

function vueMateriel() {
  if (!donnees.materiel) return tete("#materiel");
  const zone = el("div"), choix = el("div"), champ = el("input", { id: "recherche", type: "search", autocomplete: "off", "aria-label": "Chercher un équipement", placeholder: "Chercher un nom ou un modèle" });
  const montrer = () => {
    const l = filtrer(donnees.materiel, filtre, recherche);
    choix.replaceChildren(puces(FILTRES, filtre, (f) => { filtre = f; montrer(); }));
    zone.replaceChildren(...(l.length ? l.map(ligne) : [doux(donnees.materiel.length ? "Rien dans cette vue." : "Aucun matériel pour l'instant.")]));
  };
  champ.value = recherche; champ.addEventListener("input", () => { recherche = champ.value; montrer(); });
  montrer();
  return [...tete("#materiel"), resume(), el("div", { classe: "espace" }, champ), choix, zone];
}
const vueLogiciels = () => [...tete("#logiciels"), ...(donnees.logiciels || []).map(ligne), donnees.logiciels?.length === 0 ? doux("Aucun logiciel pour l'instant.") : null];

// --- Fiche ---

function blocOriginal(x) {
  const choisir = (v) => modifier(x, { action: "original", valeur: v === "Dans le classeur", connus: tous().map((y) => y.original).filter(Boolean) }, v === "Aucun" ? "Original retiré de la fiche." : "Numéro attribué.");
  return [el("h2", {}, "Original papier"), puces(["Aucun", "Dans le classeur"], x.original ? "Dans le classeur" : "Aucun", (v) => { if ((v === "Aucun") === Boolean(x.original)) choisir(v); }),
    x.original ? el("div", { classe: "info" }, el("b", { classe: "numero" }, "N° " + x.original), `Écris ce numéro sur le ticket, puis range-le dans le classeur${x.date ? ", à la date du " + jourLong(x.date) : ""}.`, x.facture ? null : el("p", {}, "Numérise-le d'abord : l'encre d'un ticket s'efface.")) : null];
}
function formulaireFacture(x, texte) {
  const c = el("input", { id: "facture", inputmode: "url", autocomplete: "off", "aria-label": "Lien Drive de la facture", placeholder: "Lien Drive de la facture" });
  return el("form", { classe: "ligne", onsubmit: (e) => {
    e.preventDefault();
    if (!lienDrive(c.value)) { dire("Colle le lien d'un fichier Google Drive."); c.focus(); return; }
    modifier(x, { action: "facture", lien: c.value.trim() }, "Facture reliée.");
  } }, c, el("button", { classe: "fort" }, texte));
}
function blocFacture(x) {
  if (x.facture) return [el("h2", {}, "Facture"), el("div", { classe: "paire" }, dehors("Ouvrir la facture", x.facture), vers("La donner", "#donner-" + x.id)), el("details", {}, el("summary", {}, "Changer le lien"), formulaireFacture(x, "Changer"), bouton("Retirer le lien", () => modifier(x, { action: "facture", lien: "" }, "Lien retiré. Le fichier reste dans Drive."), "discret"))];
  const message = consigne(x), detail = el("details", { classe: "lire" }, el("summary", {}, "Lire la consigne"), el("pre", {}, message));
  return [el("h2", {}, "Facture"), el("p", {}, "Copie cette consigne dans l'IA de ton choix. Il lui faut l'accès à tes mails, à Drive et à Notion."), detail, bouton("Copier la consigne", copier(message, "Consigne copiée.", detail), "fort"),
    doux("Tu l'as déjà ? Dépose-la dans Drive, puis colle son lien ici."), formulaireFacture(x, "Relier")];
}

function vueFiche(x) {
  const notion = /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(x.notion);
  return [el("h1", {}, x.nom), doux([x.modele, x.categorie, x.etat].filter(Boolean).join(", ")),
    x.vendu ? el("div", { classe: "info" }, `Vendu le ${jourLong(x.vendu)}${x.prixVente ? " pour " + euros(x.prixVente) : ""}.`) : null,
    el("h2", {}, "Achat"),
    ...(estAchete(x) ? [el("dl", {}, [["Magasin", x.magasin || "Non noté"], ["Date", x.date ? jourLong(x.date) : "Non notée"], ["Prix payé", x.prix ? euros(x.prix) : "Non noté"]].flatMap(([a, b]) => [el("dt", {}, a), el("dd", {}, b)])),
      x.garantie && !estSorti(x) ? el("p", { classe: "info" }, `Garantie jusqu'au ${jourLong(x.garantie)}.`) : x.genre === "materiel" && x.date && !estPro(x) && !estSorti(x) ? el("p", { classe: "info" }, `Garantie légale jusqu'au ${jourLong(finGarantie(x.date))} au moins, si le vendeur est un professionnel.`) : null] : [doux("Rien de noté pour l'instant.")]),
    el("div", { classe: "espace" }, vers(estAchete(x) ? "Corriger l'achat" : "Noter l'achat", "#modif-" + x.id)),
    ...blocFacture(x), ...blocOriginal(x),
    el("h2", {}, "Usage"), puces(CADRES, estPro(x) ? "Professionnel" : "Personnel", (v) => { if (v !== x.cadre) modifier(x, { action: "cadre", valeur: v }, "Usage enregistré."); }),
    ...(x.genre === "materiel" && x.etat !== "Retourné" ? [el("h2", {}, "Revente"), x.vendu || x.etat === "Vendu" ? bouton("Annuler la vente", () => modifier(x, { action: "annuler-vente" }, "Vente annulée.")) : vers("Je l'ai vendu", "#vente-" + x.id)] : []),
    notion ? dehors("Ouvrir la fiche dans Notion", x.notion, "lienSimple") : null];
}

const vueDonner = (x) => [el("h1", {}, "Donner la facture"), el("p", {}, x.nom),
  el("div", { classe: "info" }, el("b", {}, "Avant de l'envoyer, cache sur une copie :"), el("ul", {}, ["ton adresse, ton mail et ton téléphone", "ton numéro de client et ton moyen de paiement", "les autres produits de la commande"].map((t) => el("li", {}, t)))),
  el("p", {}, "Laisse visibles le vendeur, la date, le numéro de facture, le produit et son prix. Garde l'original entier dans Drive."),
  el("div", { classe: "espace" }, x.facture ? dehors("Ouvrir dans Drive", x.facture) : doux("Aucune facture n'est reliée à cet objet."))];

// --- Saisies : achat, ajout, vente ---

function champ(id, texte, options = {}) {
  const c = el("input", { id, autocomplete: "off", oninput: () => garderBrouillon({ ...brouillon, [id]: c.value }), ...options });
  c.value = brouillon[id] || "";
  return el("div", {}, el("label", { for: id }, texte), c);
}
const deux = (prix) => el("div", { classe: "deux" }, champ("prix", prix, { inputmode: "decimal", placeholder: "€" }), champ("date", "Date", { type: "date", max: aujourdhui() }));
// Un brouillon ne vaut que pour l'écran où il a été commencé.
const preparer = (depart) => { if (brouillon.ecran !== location.hash) garderBrouillon({ ecran: location.hash, ...depart }); };
const prixJuste = () => { if (!brouillon.prix?.trim() || lirePrix(brouillon.prix)) return true; dire("Écris un prix, par exemple 19,90."); $("prix").focus(); return false; };
const enVirgule = (n) => (n ? String(n).replace(".", ",") : "");
const fini = (x) => { garderBrouillon({}); location.replace("#e-" + x.id); };

function vueModif(x) {
  preparer({ magasin: x.magasin, prix: enVirgule(x.prix), date: x.date });
  const valider = async (e) => {
    e.preventDefault();
    const r = prixJuste() && (await envoyer("equipement/modifier", { id: x.id, action: "achat", magasin: brouillon.magasin, prix: brouillon.prix, date: brouillon.date }, "Achat enregistré."));
    if (r) fini(r);
  };
  return [el("h1", {}, "L'achat"), el("p", {}, x.nom), el("form", { novalidate: true, onsubmit: valider }, champ("magasin", "Où", { maxlength: 80, placeholder: "Magasin ou site" }), deux("Prix payé"), el("button", { classe: "principal" }, "Enregistrer")), doux("Tu peux laisser vide ce que tu ne sais pas.")];
}
function vueVente(x) {
  preparer({ prix: "", date: aujourdhui() });
  const valider = async (e) => {
    e.preventDefault();
    const r = prixJuste() && (await envoyer("equipement/modifier", { id: x.id, action: "vendre", prix: brouillon.prix, date: brouillon.date }, "Vendu. La fiche et la facture sont gardées."));
    if (r) fini(r);
  };
  return [el("h1", {}, "Je l'ai vendu"), el("p", {}, x.nom), el("form", { novalidate: true, onsubmit: valider }, deux("Prix de vente"), el("button", { classe: "principal" }, "Marquer comme vendu")), doux("La fiche et la facture restent. L'objet sort de ton équipement et de la liste pour l'assurance.")];
}
function vueAjout(a) {
  const dernier = a?.prix.at(-1);
  let site = "";
  try { site = new URL(a?.lien).hostname.replace(/^www\./, ""); } catch { /* sans lien */ }
  preparer(a ? { nom: a.nom, modele: a.reference, magasin: dernier?.ou || site, prix: "", date: aujourdhui() } : {});
  const zones = { genre: el("div"), cadre: el("div") }, modele = champ("modele", "Marque et modèle", { maxlength: 150 });
  const choisir = { genre: (v) => { garderBrouillon({ ...brouillon, genre: v }); modele.hidden = v === "logiciel"; zones.genre.replaceChildren(puces(Object.values(GENRES), GENRES[v], (n) => choisir.genre(Object.keys(GENRES).find((k) => GENRES[k] === n)))); }, cadre: (v) => { garderBrouillon({ ...brouillon, cadre: v }); zones.cadre.replaceChildren(puces(CADRES, v, choisir.cadre)); } };
  choisir.genre(brouillon.genre || "materiel"); choisir.cadre(brouillon.cadre || "Personnel");
  const valider = async (e) => {
    e.preventDefault();
    if (!brouillon.nom?.trim()) { dire("Donne un nom à cet équipement."); $("nom").focus(); return; }
    const { genre, nom, modele: m, magasin, prix, date, cadre } = brouillon;
    const r = prixJuste() && (await envoyer("equipement", { genre, nom, modele: m, magasin, prix, date, cadre, article: a?.id }, a ? "Ajouté à ton équipement, réglé dans ta shopping list." : "Ajouté à ton équipement."));
    if (r) { articles = null; fini(r); }
  };
  return [el("h1", {}, a ? "Je l'ai acheté" : "Ajouter un équipement"), el("form", { novalidate: true, onsubmit: valider }, el("h2", {}, "C'est"), zones.genre, champ("nom", "Nom", { maxlength: 150 }), modele, champ("magasin", "Où", { maxlength: 80, placeholder: "Magasin ou site" }), deux("Prix payé"),
    el("h2", {}, "Usage"), zones.cadre, el("button", { classe: "principal" }, "Ajouter à mon équipement")), doux("Seul le nom est obligatoire. La facture se relie ensuite, sur la fiche.")];
}

// --- Factures et assurance ---

function vueFactures() {
  const avec = tous().filter((x) => x.facture).sort((a, b) => b.date.localeCompare(a.date)), papiers = tous().filter((x) => x.original).sort((a, b) => a.date.localeCompare(b.date));
  const annees = [...new Set(avec.map((x) => x.date.slice(0, 4)))], detail = el("details", { classe: "lire" }, el("summary", {}, "Lire la règle"), el("pre", {}, REGLE));
  const rang = (titre, texte, x) => el("a", { classe: "article", href: "#e-" + x.id }, el("span", {}, el("b", {}, titre), el("small", {}, texte)));
  return [el("h1", {}, "Mes factures"), el("p", {}, "Les fichiers sont dans Drive. Notion dit à quel objet chacun appartient."), ...donnees.soucis.map((s) => el("p", { classe: "non" }, s)),
    avec.length ? null : doux("Aucune facture reliée pour l'instant."),
    ...annees.flatMap((a) => [el("h2", {}, a || "Sans date d'achat"), ...avec.filter((x) => x.date.slice(0, 4) === a).map((x) => rang(x.nom, [x.magasin, x.date && jourLong(x.date), x.vendu && "vendu"].filter(Boolean).join(", "), x))]),
    el("h2", {}, "Mon classeur papier"), ...(papiers.length ? [el("p", {}, "Rangé par date d'achat."), ...papiers.map((x) => rang("N° " + x.original, [x.nom, x.date && jourLong(x.date)].filter(Boolean).join(", "), x))] : [doux("Aucun original. Quand tu as un ticket de caisse, indique-le sur la fiche de l'objet.")]),
    el("h2", {}, "La règle, la même pour toutes les IA"), detail, bouton("Copier la règle", copier(REGLE, "Règle copiée.", detail))];
}
function vueAssurance() {
  const l = possedes(tous()), total = Math.round(l.reduce((n, x) => n + (x.prix || 0), 0) * 100) / 100, texte = listeAssurance(l), detail = el("details", { classe: "lire" }, el("summary", {}, "Lire le texte"), el("pre", {}, texte));
  return [el("h1", {}, "Liste pour l'assurance"), ...donnees.soucis.map((s) => el("p", { classe: "non" }, s)), ...(l.length ? [el("p", {}, `${euros(total)} d'achats notés, ${l.filter((x) => x.facture).length} avec facture.`),
    ...l.map((x) => el("a", { classe: "article", href: "#e-" + x.id }, el("span", {}, el("b", {}, x.nom), el("small", {}, [x.modele, x.magasin, x.date && jourLong(x.date)].filter(Boolean).join(", "))), el("span", { classe: "montant" }, x.prix ? euros(x.prix) : "Prix ?"))),
    detail, bouton("Copier la liste", copier(texte, "Liste copiée.", detail), "fort")] : [doux("Aucun achat noté pour l'instant.")])];
}

// --- Écrans ---

const AVEC_FICHE = { e: vueFiche, modif: vueModif, vente: vueVente, donner: vueDonner };
function dessiner() {
  if (!donnees) return;
  const [, ecran, id] = /^#(e|modif|vente|donner|achat)-([\w-]+)$/.exec(location.hash) || [], x = id && ecran !== "achat" && tous().find((y) => y.id === id);
  let vue, retour = ["#materiel", "Matériel"];
  if (ecran === "achat") {
    retour = ["../achats/#a-" + id, "Shopping list"];
    if (!articles) { $("ecran").replaceChildren(el("h1", {}, "Je l'ai acheté")); chargerArticles(); } else { const a = articles.find((y) => y.id === id); vue = a ? vueAjout(a) : [el("h1", {}, "Je l'ai acheté"), doux("Cet article n'est plus dans ta shopping list.")]; }
  } else if (x) {
    vue = AVEC_FICHE[ecran](x);
    if (ecran !== "e") retour = ["#e-" + x.id, x.nom]; else if (x.genre === "logiciel") retour = ["#logiciels", "Logiciels"];
  } else if (location.hash === "#ajout") vue = vueAjout(null);
  else if (location.hash === "#factures") vue = vueFactures();
  else if (location.hash === "#assurance") vue = vueAssurance();
  else { vue = location.hash === "#logiciels" ? vueLogiciels() : vueMateriel(); retour = ["../", "La Gare"]; }
  [$("retour").href, $("retour").textContent] = retour;
  if (vue) $("ecran").replaceChildren(...vue.filter(Boolean));
}
async function chargerArticles() {
  dire("Chargement de l'article…", true);
  try { articles = (await api("achats")).articles; dire(""); dessiner(); } catch (e) { gererErreur(e); }
}
addEventListener("hashchange", () => { dessiner(); scrollTo(0, 0); });

try { donnees = await api("equipement"); dire(""); dessiner(); } catch (e) { gererErreur(e); }
