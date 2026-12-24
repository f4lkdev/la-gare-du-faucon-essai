// Écran « Petit Robert » : ranger, chercher, réviser, exporter et ajouter des fiches. Tout est lu et écrit dans quatre bases Notion.
import { installerDictee } from "../dictee.js";
import { chercher, enTexteSimple, exporter, GENRES, MAX, melanger, NIVEAUX, occasions, OCCASIONS, pourReviser, ranger, themes, VUES } from "./fiches.js";

const $ = (id) => document.getElementById(id);
const lireStock = (cle) => { try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; } };
const garderStock = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage indisponible */ } };
let fiches = null, soucis = [], recherche = "", revision = null, occupe = false, minuteur = null, dictee = null;
let vue = VUES.some(([v]) => v === lireStock("gare-robert-vue")) ? lireStock("gare-robert-vue") : "genre";
// Le brouillon survit à la fermeture de l'appli.
let brouillon = lireStock("gare-robert-fiche") || {};
const garderBrouillon = (b) => { brouillon = b; garderStock("gare-robert-fiche", b); };
const ouverts = new Set(), longs = new Map(); // groupes dépliés ; textes longs déjà lus

// Crée un élément. Les textes passent par textContent : rien de Notion n'est lu comme du code.
function el(nom, options = {}, ...enfants) {
  const { classe, ...reste } = options, e = document.createElement(nom);
  if (classe) e.className = classe;
  for (const [k, v] of Object.entries(reste)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
  e.append(...enfants.flat(2).filter(Boolean));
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
  try { r = await fetch("/api/robert" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion. Réessaie dans un instant."); }
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(donnees.erreur || "Erreur " + r.status), { statut: r.status });
  return donnees;
}
function gererErreur(e) {
  if (e.statut === 401) dire(el("a", { href: "../" }, "Entre d'abord ton code dans La Gare, puis reviens ici."), true);
  else dire(e.message, true);
}

const pastille = (niveau) => el("i", { classe: "niveau n" + NIVEAUX.indexOf(niveau), role: "img", "aria-label": niveau || "Jamais révisée" });
const compter = (n) => `${n} fiche${n > 1 ? "s" : ""}`;

// Le niveau s'affiche tout de suite. Les envois partent l'un après l'autre ; un échec remet le dernier niveau gardé dans Notion.
let file = Promise.resolve();
function noter(f, niveau) {
  f.garde ??= f.niveau; f.niveau = niveau;
  file = file.then(async () => {
    try { await api("/niveau", { id: f.id, niveau }); f.garde = niveau; }
    catch (e) { if (f.niveau === niveau) { f.niveau = f.garde; if (location.hash === "#f-" + f.id) dessiner(); } if (e.statut === 401) gererErreur(e); else dire(`Niveau pas gardé pour « ${f.titre.slice(0, 40)} ». ${e.message}`, true); }
  });
}

async function copier(texte) {
  try { await navigator.clipboard.writeText(texte); dire("Copié."); } catch { dire("Copie refusée par le navigateur. Essaie « Télécharger »."); }
}
function telecharger(nom, liste) {
  const adresse = URL.createObjectURL(new Blob(["\ufeff" + exporter(liste)], { type: "text/plain;charset=utf-8" }));
  const lien = el("a", { href: adresse, download: `Petit Robert - ${nom.replace(/[\\/:*?"<>|]/g, " ")}.txt` });
  document.body.append(lien); lien.click(); lien.remove(); setTimeout(() => URL.revokeObjectURL(adresse), 10000);
  dire(`${compter(liste.length)} dans le fichier.`);
}

// --- Révision ---

function reviser(liste, titre) {
  if (!liste.length) { dire("Aucune fiche ici pour l'instant."); return; }
  revision = { titre, ids: pourReviser(liste).map((f) => f.id), i: 0, vu: false };
  if (location.hash === "#revision") dessiner(); else location.hash = "revision";
}
function suivante() { revision.i++; revision.vu = false; dessiner(); scrollTo(0, 0); }

const boutonsNiveau = (f, action) => el("div", { classe: "niveaux", role: "group", "aria-label": "Où j'en suis" }, NIVEAUX.map((n) => {
  const b = el("button", { type: "button", "aria-pressed": String(f.niveau === n), onclick: () => action(n) }, el("i", { classe: "niveau n" + NIVEAUX.indexOf(n), "aria-hidden": "true" }), n);
  return b;
}));
const contenu = (f) => [f.auteur ? el("p", { classe: f.texte ? "suite" : "grand" }, f.auteur) : null, f.texte ? el("p", { classe: "grand" }, f.texte) : null, f.plus ? el("p", { classe: "suite" }, f.plus) : null];

function vueRevision() {
  const { ids, i, titre, vu } = revision, f = fiches.find((x) => x.id === ids[i]);
  if (!f) return [el("div", { classe: "carte-revision" }, el("h1", {}, "C'est revu"), el("p", { classe: "indice" }, `${compter(ids.length)}, ${titre}.`)), bouton("Recommencer", () => reviser(ids.map((id) => fiches.find((x) => x.id === id)), titre), "espace"), bouton("Terminer", () => { location.hash = ""; }, "principal")];
  const vide = !f.texte && !f.auteur && !f.plus;
  return [el("p", { classe: "doux" }, `${titre}, ${i + 1} sur ${ids.length}`),
    el("div", { classe: "carte-revision" }, el("h1", { classe: f.titre.length > 60 ? "long" : "" }, f.titre), f.cles ? el("p", { classe: "indice" }, f.cles) : null,
      vu ? (vide ? el("p", { classe: "indice" }, "Aucun texte dans cette fiche.") : contenu(f)) : null),
    vu ? boutonsNiveau(f, (n) => { noter(f, n); suivante(); }) : bouton("Voir le texte", () => { revision.vu = true; dessiner(); }, "principal"),
    bouton("Passer", suivante, "espace")];
}

// --- Listes ---

const ligne = (f) => el("a", { classe: "fiche", href: "#f-" + f.id }, pastille(f.niveau), el("b", {}, f.titre), el("small", {}, (f.genre === "Citation" ? f.auteur : f.texte || f.plus || f.cles).replace(/\n/g, " ")));
const outils = (nom, liste) => el("div", { classe: "outils" }, bouton("Réviser", () => reviser(liste, nom)), bouton("Copier", () => copier(exporter(liste))), bouton("Télécharger", () => telecharger(nom, liste)));

function groupe([nom, liste]) {
  const cle = vue + "/" + nom, corps = el("div");
  // Rempli à l'ouverture seulement.
  const remplir = () => {
    if (corps.childElementCount) return;
    const sous = vue === "theme" ? [...new Set(liste.map((f) => f.sous))].sort((a, b) => a.localeCompare(b, "fr")) : null;
    corps.append(...(!liste.length ? [el("p", { classe: "doux" }, "Rien ici pour l'instant.")] : [...(sous ? sous.flatMap((s) => [s ? el("h3", {}, s) : null, ...liste.filter((f) => f.sous === s).map(ligne)]).filter(Boolean) : liste.map(ligne)), outils(nom, liste)]));
  };
  const d = el("details", { open: ouverts.has(cle), ontoggle: () => { if (d.open) { ouverts.add(cle); remplir(); } else ouverts.delete(cle); } }, el("summary", {}, el("span", {}, nom), el("b", {}, String(liste.length))), corps);
  if (ouverts.has(cle)) remplir();
  return d;
}
function resultats() {
  if (!recherche.trim()) return [el("div", { classe: "vues", role: "group", "aria-label": "Ranger par" }, VUES.map(([v, nom]) => { const b = bouton(nom, () => { vue = v; garderStock("gare-robert-vue", v); $("liste").replaceChildren(...resultats()); }); b.setAttribute("aria-pressed", String(v === vue)); return b; })), ...ranger(fiches, vue).map(groupe)];
  const l = chercher(fiches, recherche);
  return [el("p", { classe: "doux", role: "status" }, l.length ? compter(l.length) : "Aucune fiche. Essaie un autre mot."), ...l.map(ligne), ...(l.length ? [outils("Recherche", l)] : [])];
}
function vueListe() {
  const champ = el("input", { id: "cherche", type: "search", autocomplete: "off", "aria-label": "Chercher une fiche", placeholder: "Un mot, un auteur, une idée" });
  champ.value = recherche; champ.addEventListener("input", () => { recherche = champ.value; $("liste").replaceChildren(...resultats()); });
  return [el("div", { classe: "accueil" }, el("h1", {}, "Petit", el("br"), "Robert"), el("img", { src: "mascotte.webp", width: 449, height: 560, alt: "" })), champ,
    el("div", { classe: "gestes" }, bouton("J'ai un rendez-vous", () => { location.hash = "rendez-vous"; }, "principal"), bouton("Réviser", () => reviser(pourReviser(melanger(fiches)).slice(0, 10), "Mélange")), bouton("Nouvelle fiche", () => { location.hash = "nouvelle"; })),
    soucis.length ? el("div", { classe: "alerte" }, el("strong", {}, "Il manque des fiches"), soucis.map((s) => el("p", {}, s))) : null,
    el("div", { id: "liste" }, resultats())];
}

function vueRendezVous() {
  return [el("h1", {}, "Quel rendez-vous ?"), el("p", { classe: "doux" }, "Tes fiches prévues pour ce moment, les moins sues d'abord. Le titre et les mots-clés, puis le texte."),
    el("div", { classe: "occasions" }, occasions(fiches).map((o) => { const l = fiches.filter((f) => f.occasions.includes(o)); return el("button", { type: "button", onclick: () => reviser(l, o) }, o, el("span", {}, String(l.length))); }))];
}

// --- Fiche ---

function vueFiche(f) {
  const lienSource = /^https?:\/\//i.test(f.source), notion = /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(f.notion), suite = el("div");
  const montrer = ({ long, incomplet }) => suite.replaceChildren(...[long ? el("h2", {}, "Texte complet") : null, long ? el("p", { classe: "suite" }, long) : null, incomplet ? el("p", { classe: "doux" }, "Une partie de cette fiche ne se lit que dans Notion.") : null].filter(Boolean));
  if (longs.has(f.id)) montrer(longs.get(f.id));
  else api("/lire?id=" + encodeURIComponent(f.id)).then((r) => { longs.set(f.id, r); montrer(r); }).catch((e) => { if (suite.isConnected) gererErreur(e); });
  const infos = [[f.genre, ...f.themes, f.sous].filter(Boolean).join(" · "), f.occasions.length ? "Pour : " + f.occasions.join(", ") : "", f.cles ? "Mots-clés : " + f.cles : "", f.etat];
  const niveaux = el("div"), poser = () => niveaux.replaceChildren(boutonsNiveau(f, (n) => { noter(f, n); poser(); }));
  poser();
  return [el("h1", {}, f.titre), contenu(f), suite, niveaux,
    bouton("Copier la fiche", () => copier([enTexteSimple(f), longs.get(f.id)?.long].filter(Boolean).join("\n\n"))),
    notion ? el("a", { classe: "bouton espace", href: f.notion, target: "_blank", rel: "noopener" }, "Modifier dans Notion") : null,
    el("div", { classe: "infos doux" }, infos.filter(Boolean).map((t) => el("p", {}, t)), f.source ? el("p", {}, "Source : ", lienSource ? el("a", { href: f.source, target: "_blank", rel: "noopener noreferrer" }, f.source) : f.source) : null)].flat();
}

// --- Nouvelle fiche ---

function vueNouvelle() {
  const genre = GENRES.some(([g]) => g === brouillon.genre) ? brouillon.genre : "Mot", citation = genre === "Citation", speech = genre === "Speech";
  const champ = (id, texte, nom = "input", options = {}, ...enfants) => {
    const c = el(nom, { id, autocomplete: "off", ...options }, ...enfants);
    c.value = brouillon[id] || ""; c.addEventListener("input", () => garderBrouillon({ ...brouillon, [id]: c.value }));
    return [el("label", { for: id }, texte), c];
  };
  const choix = el("select", { id: "genre", onchange: () => { garderBrouillon({ ...brouillon, genre: choix.value }); dessiner(); $("genre").focus(); } }, GENRES.map(([g]) => el("option", {}, g)));
  choix.value = genre;
  const texte = champ("texte", citation ? "Pourquoi je la garde" : speech ? "Le texte à dire" : genre === "Mot" ? "Définition" : "Texte", "textarea", { rows: 5, maxlength: MAX.texte }), micro = el("button", { type: "button", classe: "micro" });
  dictee = installerDictee({ bouton: micro, champ: texte[1], nom: "Dicter le texte", dire: (t, ok) => dire(t, ok === undefined && Boolean(t)) });
  const envoyer = async (e) => {
    e.preventDefault();
    if (occupe) return;
    dictee?.abandonner();
    const envoi = { ...brouillon, genre };
    if (!envoi.titre?.trim()) { dire("Donne un titre à la fiche."); $("titre").focus(); return; }
    occupe = true; dire("Enregistrement…", true);
    try {
      const { fiche } = await api("", { genre, titre: envoi.titre, texte: envoi.texte || "", auteur: speech ? "" : envoi.auteur || "", theme: speech ? "" : envoi.theme || "", occasion: citation ? "" : envoi.occasion || "" });
      fiches.push(fiche); longs.set(fiche.id, { long: "", incomplet: false });
      // Ce qui a été changé pendant l'envoi reste dans le brouillon.
      if (JSON.stringify({ ...brouillon, genre }) === JSON.stringify(envoi)) garderBrouillon({ genre });
      dire("Fiche gardée."); if (location.hash === "#nouvelle") location.replace("#f-" + fiche.id);
    } catch (err) { gererErreur(err); } finally { occupe = false; }
  };
  return [el("h1", {}, "Nouvelle fiche"), el("form", { novalidate: true, onsubmit: envoyer }, el("label", { for: "genre" }, "Genre"), choix,
    champ("titre", citation ? "La citation" : genre === "Mot" ? "Le mot" : "Titre", citation ? "textarea" : "input", { maxlength: MAX.titre, ...(citation && { rows: 3 }) }),
    speech || genre === "Mot" || genre === "Méthode" || genre === "Astuce" ? null : champ("auteur", "Auteur", "input", { maxlength: 200 }),
    texte[0], el("div", { classe: "note" }, texte[1], micro),
    speech ? null : [...champ("theme", "Thème", "input", { maxlength: MAX.theme, list: "listeThemes", placeholder: "Choisis ou écris un thème" }), el("datalist", { id: "listeThemes" }, themes(fiches).map((t) => el("option", { value: t })))],
    citation ? null : champ("occasion", "Pour quel moment", "select", {}, el("option", { value: "" }, "Aucun en particulier"), OCCASIONS.map((o) => el("option", {}, o))),
    el("button", { classe: "principal" }, "Garder la fiche")),
  el("p", { classe: "doux" }, citation ? "L'auteur sera marqué « à vérifier » dans Notion." : speech ? "Rangé en brouillon dans ta bibliothèque de pitchs." : "Seul le titre est obligatoire.")];
}

// --- Écrans ---

function dessiner() {
  if (!fiches) return;
  const page = location.hash.slice(1), f = page.startsWith("f-") && fiches.find((x) => x.id === page.slice(2));
  if (page === "revision" && !revision) { location.replace("#"); return; }
  dictee?.abandonner(); dictee = null;
  const ecran = f ? vueFiche(f) : page === "revision" ? vueRevision() : page === "rendez-vous" ? vueRendezVous() : page === "nouvelle" ? vueNouvelle() : null;
  $("retour").textContent = ecran ? "Petit Robert" : "La Gare"; $("retour").href = ecran ? "#" : "../";
  $("ecran").replaceChildren(...(ecran || vueListe()).flat(2).filter(Boolean));
}
// La liste garde sa place quand on revient d'une fiche.
let place = 0;
addEventListener("scroll", () => { if (!location.hash.slice(1)) place = scrollY; }, { passive: true });
addEventListener("hashchange", () => { const cible = place; dessiner(); scrollTo(0, location.hash.slice(1) ? 0 : cible); });

try { const r = await api(""); fiches = r.fiches; soucis = r.soucis; dire(""); dessiner(); } catch (e) { gererErreur(e); }
