// Écran « Shopping list » : liste, ajout et fiche d'un article. Tout est lu et écrit dans la base Notion « Achats ».
import { installerDictee } from "../dictee.js";
import { extraireLien } from "../partage.js";
import { bilan, demandeIA, estRegle, euros, lirePrix, MAX, MOMENTS, prochainesSoldes, STATUTS } from "./suivi.js";

const $ = (id) => document.getElementById(id);
const NOMS_MOMENTS = { "Dès que prix cible": "Au prix visé" };
let articles = null, occupe = false, minuteur = null, brouillon = {}, dictee = null;
try { brouillon = JSON.parse(sessionStorage.getItem("gare-achat")) || {}; } catch { /* stockage indisponible */ }
const garderBrouillon = (b) => { brouillon = b; try { sessionStorage.setItem("gare-achat", JSON.stringify(b)); } catch { /* la saisie reste dans la page */ } };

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

function dire(texte, reste = false) {
  clearTimeout(minuteur);
  $("etat").replaceChildren(texte);
  if (texte && !reste) minuteur = setTimeout(() => $("etat").replaceChildren(), 4000);
}

async function api(chemin, corps) {
  let r;
  try { r = await fetch("/api/achats" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion. Rien n'est perdu : réessaie."); }
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(donnees.erreur || "Erreur " + r.status), { statut: r.status });
  return donnees;
}
function gererErreur(e) {
  if (e.statut === 401) dire(el("a", { href: "../" }, "Entre d'abord ton code dans La Gare, puis reviens ici."), true);
  else dire(e.message, true);
}

const remplacer = (a) => { const i = articles.findIndex((x) => x.id === a.id); if (i < 0) articles.unshift(a); else articles[i] = a; };
// Une demande à la fois : deux modifications de la même fiche ne doivent pas se croiser.
async function modifier(a, corps, message = "", attente = "Enregistrement…") {
  if (occupe) return false;
  occupe = true; dire(attente, true);
  try { const r = await api("/modifier", { id: a.id, ...corps }); remplacer(r.article); dire(typeof message === "function" ? message(r) : message); return true; }
  catch (e) { gererErreur(e); return false; }
  finally { occupe = false; }
}

const aujourdhui = () => new Intl.DateTimeFormat("fr-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const jour = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const nomMoment = (m) => NOMS_MOMENTS[m] || m;
const etiquette = (prix, vide, grand) => el("span", { classe: "prix" + (prix ? "" : " vide") + (grand ? " grand" : "") }, prix ? euros(prix) : vide);

// --- Liste ---

function frise() {
  const jourJ = aujourdhui(), s = prochainesSoldes(jourJ);
  if (!s) return null;
  const debut = Math.min(Date.parse(jourJ), Date.parse(s.debut) - 22 * 864e5), fin = Date.parse(s.fin) + 7 * 864e5;
  const place = (d) => ((Date.parse(d) - debut) / (fin - debut)) * 100;
  const attendus = articles.filter((a) => a.moment === "Soldes" && !estRegle(a)), sans = attendus.filter((a) => !a.prix.length).length;
  const s1 = attendus.length > 1 ? "s" : "";
  const phrase = !attendus.length ? "Aucun article ne les attend." : !sans ? `${attendus.length} article${s1} en attente, avec un prix noté.`
    : `${sans} article${sans > 1 ? "s" : ""} sur ${attendus.length} sans prix noté.` + (s.avant > 0 ? ` Note les prix avant le ${jour(s.debut)} pour voir si la remise est vraie.` : "");
  return el("section", { classe: "soldes" }, el("strong", {}, s.titre),
    el("div", { classe: "frise", "aria-hidden": "true" }, el("i", { style: { left: place(s.debut) + "%", width: place(s.fin) - place(s.debut) + "%" } }), el("b", { style: { left: place(jourJ) + "%" } })),
    el("div", { classe: "dates" }, el("span", { style: { left: place(s.debut) + "%" } }, jour(s.debut)), el("span", { style: { right: 100 - place(s.fin) + "%" } }, jour(s.fin))),
    el("p", {}, phrase));
}

const ligne = (a) => el("a", { classe: "article", href: "#a-" + a.id },
  el("span", {}, el("b", {}, a.nom), el("small", {}, a.statut + (a.produits.length > 1 ? `, ${a.produits.length} produits à comparer` : ""))), etiquette(a.meilleur, "Prix ?"));
const groupe = (titre, liste, action) => (liste.length ? [el("h2", {}, titre), action, ...liste.map(ligne)] : []);

async function passerAuxSoldes(liste) {
  for (const a of liste) if (!(await modifier(a, { action: "moment", valeur: "Soldes" }))) { dessiner(); return; }
  dessiner(); dire("Passés aux soldes.");
}

function vueListe() {
  const actifs = articles.filter((a) => !estRegle(a)), de = (m) => actifs.filter((a) => a.moment === m), passes = de("Black Friday");
  const champ = el("input", { id: "lien", inputmode: "url", autocomplete: "off", "aria-label": "Lien ou nom du produit", placeholder: "Lien du produit" });
  const ajouter = (e) => {
    e.preventDefault();
    const texte = champ.value.trim(), lien = extraireLien([texte, /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(texte) ? "https://" + texte : ""]);
    garderBrouillon({ lien, nom: lien ? "" : texte }); location.hash = "ajout";
  };
  return [el("h1", {}, "Shopping list"),
    el("nav", { classe: "onglets", "aria-label": "Listes" }, [["#", "Shopping"], ["../equipement/#materiel", "Matériel"], ["../equipement/#logiciels", "Logiciels"]].map(([href, nom]) => el("a", { href, "aria-current": href === "#" && "page" }, nom))),
    el("form", { classe: "ligne", onsubmit: ajouter }, champ, el("button", { classe: "fort" }, "Mettre de côté")), frise(),
    ...groupe("Pour les soldes", de("Soldes")),
    ...groupe("Black Friday", passes, bouton(passes.length > 1 ? `Passer ces ${passes.length} articles aux soldes` : "Passer cet article aux soldes", () => passerAuxSoldes(passes), "discret")),
    ...groupe("Au prix visé", de("Dès que prix cible")), ...groupe("Pas pressé", de("Pas pressé")), ...groupe("Moment à choisir", de("")),
    ...groupe("Réglés", articles.filter(estRegle)),
    articles.length ? null : el("p", { classe: "doux" }, "Colle le lien d'un produit pour commencer.")];
}

// --- Ajout ---

function puces(valeurs, actuelle, choisir, nommer = (v) => v) {
  return el("div", { classe: "choix" }, valeurs.map((v) => bouton(nommer(v), () => choisir(v))).map((b, i) => { b.setAttribute("aria-pressed", String(valeurs[i] === actuelle)); return b; }));
}
function champ(id, texte, options = {}, nom = "input") {
  const c = el(nom, { id, autocomplete: "off", oninput: () => garderBrouillon({ ...brouillon, [id]: c.value }), ...options });
  c.value = brouillon[id] || "";
  return [el("label", { for: id }, texte), c];
}

// Remplit les champs encore vides avec ce que la page du magasin publie. Une saisie déjà faite n'est jamais remplacée.
async function remplirDepuisLien() {
  const lien = brouillon.lien;
  if (!lien || brouillon.lu === lien) return;
  dire("Je lis la page du magasin…", true);
  let r;
  try { r = await api("/produit?lien=" + encodeURIComponent(lien)); }
  catch (e) { if (location.hash === "#ajout") gererErreur(e); return; }
  if (brouillon.lien !== lien || location.hash !== "#ajout") return;
  garderBrouillon({ ...brouillon, lu: lien });
  const lus = { nom: r.nom, type: r.type, reference: r.reference, prix: r.prix ? String(r.prix).replace(".", ",") : "" };
  for (const [id, v] of Object.entries(lus)) if (v && !brouillon[id]?.trim()) { garderBrouillon({ ...brouillon, [id]: v }); if ($(id)) $(id).value = v; }
  dire(r.prix ? "Rempli depuis la page. Vérifie le prix." : "Prix introuvable sur la page : note-le à la main.", !r.prix);
}

function vueAjout() {
  const moments = el("div");
  const choisir = (m) => { garderBrouillon({ ...brouillon, moment: m }); moments.replaceChildren(puces(MOMENTS, m, choisir, nomMoment)); };
  choisir(brouillon.moment || "Soldes");
  const envoyer = async (e) => {
    e.preventDefault();
    if (occupe) return;
    dictee?.abandonner();
    if (!brouillon.nom?.trim()) { dire("Donne un nom au produit."); $("nom").focus(); return; }
    for (const id of ["prix", "cible"]) if (brouillon[id]?.trim() && !lirePrix(brouillon[id])) { dire("Écris un prix, par exemple 19,90."); $(id).focus(); return; }
    occupe = true; dire("Enregistrement…", true);
    try {
      const { article, deja } = await api("", { nom: brouillon.nom, lien: brouillon.lien || "", besoin: brouillon.besoin || "", type: brouillon.type || "", reference: brouillon.reference || "", prix: brouillon.prix || "", cible: brouillon.cible || "", moment: brouillon.moment });
      remplacer(article); garderBrouillon({}); dire(deja ? "Déjà dans ta liste : fiche complétée." : "Mis de côté."); location.replace("#a-" + article.id);
    } catch (err) {
      gererErreur(err);
    } finally { occupe = false; }
  };
  const besoin = champ("besoin", "J'en ai besoin pour", { rows: 3, maxlength: 2000 }, "textarea"), micro = el("button", { type: "button", classe: "micro" });
  dictee = installerDictee({ bouton: micro, champ: besoin[1], nom: "Dicter le besoin", dire: (t, ok) => dire(t, ok === undefined && Boolean(t)) });
  setTimeout(remplirDepuisLien);
  return [el("h1", {}, "Mettre de côté"), el("p", { classe: "doux" }, brouillon.lien || "Sans lien"),
    el("form", { novalidate: true, onsubmit: envoyer }, champ("nom", "Produit", { maxlength: 150 }), champ("type", "Type de produit", { maxlength: 60 }), champ("reference", "Référence", { maxlength: 120 }),
      besoin[0], el("div", { classe: "note" }, besoin[1], micro),
      el("div", { classe: "deux" }, el("div", {}, champ("prix", "Prix affiché", { inputmode: "decimal", placeholder: "€" })), el("div", {}, champ("cible", "Prix visé", { inputmode: "decimal", placeholder: "€" }))),
      el("h2", {}, "Quand acheter"), moments, el("button", { classe: "principal" }, "Mettre de côté")),
    el("p", { classe: "doux" }, "Seul le nom est obligatoire.")];
}

// --- Fiche ---

// Petit formulaire d'une ligne. La saisie n'est effacée qu'une fois enregistrée.
function formulaire(id, texte, verbe, envoyer, options = {}, classe = "") {
  const c = el("input", { id, autocomplete: "off", "aria-label": texte, placeholder: texte, ...options });
  if (options.value) c.value = options.value;
  return el("form", { classe: "ligne", onsubmit: async (e) => { e.preventDefault(); if (await envoyer(c.value.trim())) { dessiner(); $(id)?.focus({ preventScroll: true }); } } }, c, el("button", { classe }, verbe));
}

function tableau(a, agir) {
  const suivant = { undefined: "oui", oui: "non", non: "" }, mot = { undefined: "À voir", oui: "Oui", non: "Non" };
  return el("table", {}, el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Mes critères"), a.produits.map((p) => el("th", { scope: "col" }, p.nom, p.prix ? el("span", { classe: "doux" }, " " + euros(p.prix)) : null)))),
    el("tbody", {}, a.criteres.map((c, i) => el("tr", {}, el("th", { scope: "row" }, c), a.produits.map((p, j) => {
      const v = p.avis[c], b = bouton(mot[v], () => agir({ action: "avis", produit: p.nom, critere: c, valeur: suivant[v] }, `avis-${i}-${j}`), v || "");
      b.id = `avis-${i}-${j}`; b.setAttribute("aria-label", `${p.nom}, ${c} : ${mot[v].toLowerCase()}`);
      return el("td", {}, b);
    })))));
}

function vueFiche(a) {
  const agir = async (corps, focus) => { if (await modifier(a, corps)) { dessiner(); if (focus) $(focus)?.focus({ preventScroll: true }); } };
  const plusHaut = Math.max(...a.prix.map((p) => p.montant), a.cible || 0);
  const releve = (nom, montant, ou, vise) => el("div", { classe: "releve" + (vise ? " vise" : "") }, el("span", {}, nom), el("i", { style: { width: (montant / plusHaut) * 100 + "%" } }), el("b", {}, euros(montant)), ou ? el("small", {}, ou) : null);
  const enPrix = (action, message) => async (v) => { if (!lirePrix(v) && !(action === "cible" && !v)) { dire("Écris un prix, par exemple 19,90."); return false; } return modifier(a, { action, prix: v }, message); };
  const ecart = a.meilleur && a.cible ? Math.round((a.meilleur - a.cible) * 100) / 100 : null;
  const message = demandeIA(a, new Date().toLocaleDateString("fr-FR")), detail = el("details", {}, el("summary", {}, "Lire le message"), el("pre", {}, message));
  const copier = async () => { try { await navigator.clipboard.writeText(message); dire("Demande copiée."); } catch { detail.open = true; dire("Copie refusée : sélectionne le message."); } };
  const lirePage = async () => {
    if (await modifier(a, { action: "lire-page" }, (r) => (r.prixLu ? `Prix du jour : ${euros(r.prixLu)}.` : "Type ou référence complétés, mais prix introuvable : note-le à la main."), "Je lis la page du magasin…")) dessiner();
  };
  const retraits = [...a.criteres.map((c) => [c, { action: "retirer-critere", critere: c }]), ...a.produits.map((p) => [p.nom, { action: "retirer-produit", produit: p.nom }])];
  const notion = /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(a.notion);
  return [el("h1", {}, a.nom), a.type || a.reference ? el("p", { classe: "doux" }, [a.type, a.reference].filter(Boolean).join(", réf. ")) : null,
    a.besoin ? el("p", {}, a.besoin) : null, etiquette(a.meilleur, "Prix à noter", true),
    ecart === null ? null : el("p", {}, ecart <= 0 ? "Prix visé atteint." : `Encore ${euros(ecart)} de trop.`),
    a.illisibles.length ? el("p", { classe: "non" }, `Une ligne de « ${a.illisibles.join(" » et « ")} » est illisible dans Notion.`) : null,
    a.lien || notion ? el("div", { classe: "paire" }, a.lien ? el("a", { classe: "bouton", href: a.lien, target: "_blank", rel: "noopener noreferrer" }, "Voir le produit") : null, notion ? el("a", { classe: "bouton", href: a.notion, target: "_blank", rel: "noopener" }, "Ouvrir la fiche") : null) : null,
    a.statut === "Abandonné" ? null : el("div", { classe: "achete" }, el("a", { classe: "bouton fort", href: "../equipement/#achat-" + a.id }, a.statut === "Acheté" ? "L'ajouter à mon équipement" : "Je l'ai acheté")),
    el("h2", {}, "Prix"), a.prix.map((p) => releve(jour(p.date), p.montant, p.ou)), a.cible ? releve("Prix visé", a.cible, "", true) : null,
    a.corrigible && a.prix.length ? bouton(`Retirer le dernier prix (${euros(a.prix.at(-1).montant)})`, () => agir({ action: "retirer-prix", montant: a.prix.at(-1).montant }), "discret") : null,
    a.lien ? bouton("Lire le prix du jour sur la page", lirePage) : null,
    formulaire("nouveauPrix", "Prix vu aujourd'hui", "Noter", enPrix("prix", "Prix noté."), { inputmode: "decimal" }, "fort"),
    formulaire("prixVise", "Prix visé", "Viser", enPrix("cible", "Prix visé enregistré."), { inputmode: "decimal", value: a.cible ? String(a.cible).replace(".", ",") : undefined }),
    el("h2", {}, "Quel produit choisir ?"),
    a.criteres.length && a.produits.length ? [tableau(a, agir), el("p", {}, bilan(a.criteres, a.produits))]
      : el("p", {}, a.criteres.length ? `Mes critères : ${a.criteres.join(" ; ")}.` : a.produits.length ? `À comparer : ${a.produits.map((p) => p.nom).join(" ; ")}. Ajoute un critère.` : "Ajoute ce que le produit doit absolument avoir."),
    a.criteres.length < MAX.criteres ? formulaire("nouveauCritere", "Un critère", "Ajouter", (v) => (v ? modifier(a, { action: "ajouter-critere", nom: v }) : false), { maxlength: 60 }) : null,
    a.produits.length < MAX.produits ? formulaire("nouveauProduit", "Un produit à comparer", "Comparer", (v) => (v ? modifier(a, { action: "ajouter-produit", nom: v }) : false), { maxlength: 80 }) : null,
    retraits.length ? el("details", {}, el("summary", {}, "Retirer un critère ou un produit"), el("div", { classe: "choix" }, retraits.map(([nom, corps]) => { const b = bouton(nom, () => agir(corps)); b.setAttribute("aria-label", "Retirer " + nom); return b; }))) : null,
    el("div", { classe: "encart" }, el("h2", {}, "Demander l'avis d'une IA"), el("p", {}, "Besoin, critères et prix, dans un message prêt à coller."), detail, bouton("Copier la demande", copier, "fort")),
    el("h2", {}, "Quand acheter"), puces(MOMENTS, a.moment, (v) => agir({ action: "moment", valeur: v }), nomMoment),
    el("h2", {}, "Décision"), puces(STATUTS, a.statut, (v) => agir({ action: "statut", valeur: v }))].flat();
}

// --- Écrans ---

function dessiner() {
  if (!articles) return;
  dictee?.abandonner(); dictee = null;
  const a = articles.find((x) => "#a-" + x.id === location.hash), ajout = location.hash === "#ajout";
  $("retour").textContent = a || ajout ? "Shopping list" : "La Gare"; $("retour").href = a || ajout ? "#" : "../";
  $("ecran").replaceChildren(...(a ? vueFiche(a) : ajout ? vueAjout() : vueListe()).filter(Boolean));
}
addEventListener("hashchange", () => { dessiner(); scrollTo(0, 0); });

// Un lien envoyé depuis l'écran Ranger arrive dans l'adresse : il passe dans le brouillon, puis disparaît de l'adresse.
const recu = new URLSearchParams(location.search);
if (recu.has("lien")) { garderBrouillon({ lien: extraireLien([recu.get("lien")]), nom: (recu.get("nom") || "").slice(0, 150) }); history.replaceState(null, "", location.pathname + "#ajout"); }

try { articles = (await api("")).articles; dire(""); dessiner(); } catch (e) { gererErreur(e); }
