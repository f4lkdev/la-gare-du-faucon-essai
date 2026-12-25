// Tableau de bord des projets : ce qui attend David, l'avancement de chaque projet et ce qui vient d'être fait.
// Seule écriture possible : cocher une tâche, ou la remettre à faire. Le reste se modifie dans Notion.
import { attendAutres, attendDavid, aujourdhui, aVerifier, compter, compterNiveaux, endormi, journal, niveau, niveauProjet, NIVEAUX, nomStatut, parJour, plusJours, ranger, trierTaches } from "./tri.js";
import { motif, teinte } from "./motifs.js";

const $ = (id) => document.getElementById(id), PREMIERES = 5, RELIRE = 120000;
const SVG = "http://www.w3.org/2000/svg";
let donnees = null, filtre = "", vueJournal = "tout", ecritures = 0, derniereLecture = 0;
const ouverts = new Set(); // sections dépliées, gardées quand l'écran se met à jour

// Crée un élément. Les textes passent par textContent : rien de Notion n'est lu comme du code.
function el(nom, options = {}, ...enfants) {
  const { classe, ...reste } = options, e = document.createElement(nom);
  if (classe) e.className = classe;
  for (const [k, v] of Object.entries(reste)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined) e.setAttribute(k, v);
  e.append(...enfants.flat().filter(Boolean));
  return e;
}
function dessin(nom, attributs = {}, ...enfants) {
  const e = document.createElementNS(SVG, nom);
  for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
  e.append(...enfants);
  return e;
}
const dire = (...x) => $("etat").replaceChildren(...x);
const estNotion = (lien) => /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(lien);
const dehors = { target: "_blank", rel: "noopener noreferrer" };
const enDate = (j) => new Date(j + "T12:00:00"), autreAnnee = (j) => j.slice(0, 4) !== aujourdhui().slice(0, 4) && { year: "numeric" };
const date = (j) => enDate(j).toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...autreAnnee(j) });
const ouvertes = (p) => (donnees.taches || []).filter((t) => t.projets.includes(p.id));

// --- Lecture et mise à jour ---

async function demander(chemin, corps) {
  let r;
  try { r = await fetch("/api/projets" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }); } catch { throw new Error("Pas de connexion."); }
  const lu = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(lu.erreur || "Erreur " + r.status), { statut: r.status });
  return lu;
}

async function charger() {
  dire("Ouverture de tes projets…");
  try { donnees = await demander(""); derniereLecture = Date.now(); dire(""); dessiner(); } catch (e) {
    if (e.statut === 401) dire(el("a", { href: "../" }, "Entre d'abord ton code dans La Gare, puis reviens ici."));
    else dire(e.message + " ", el("button", { type: "button", onclick: charger }, "Réessayer"));
  }
}

// Ce qui change dans Notion arrive ici tout seul : au retour sur la page, puis toutes les deux minutes. En cas d'échec, l'écran garde ce qu'il montre.
async function relire() {
  if (!donnees || document.hidden || ecritures) return;
  const depart = derniereLecture = Date.now();
  const lu = await demander("").catch(() => null);
  if (!lu || ecritures || derniereLecture !== depart || JSON.stringify(lu) === JSON.stringify(donnees)) return; // une tâche cochée entre-temps passe avant
  donnees = lu; dessiner();
}
document.addEventListener("visibilitychange", () => { if (Date.now() - derniereLecture > 5000) relire(); });
setInterval(relire, RELIRE);

let effacer;
function annoncer(texte, annuler) {
  clearTimeout(effacer);
  $("annonce").replaceChildren(el("span", {}, texte), ...(annuler ? [el("button", { type: "button", onclick: annuler }, "Annuler")] : []));
  effacer = setTimeout(() => $("annonce").replaceChildren(), 12000);
}

// L'écran ne change qu'une fois l'écriture confirmée par Notion.
async function marquer(t, fait, retour = {}) {
  if (ecritures) { annoncer("Un enregistrement est déjà en cours. Attends un instant, puis recommence."); return; }
  ecritures++; annoncer(fait ? "J'enregistre…" : "Je remets à faire…");
  try {
    const { tache } = await demander("/tache", { id: t.id, fait, ...retour });
    const sans = (l) => l && l.filter((x) => x.id !== t.id);
    donnees.taches = sans(donnees.taches); donnees.faites = sans(donnees.faites);
    (tache.statut === "Fait" ? donnees.faites : donnees.taches)?.push(tache);
    dessiner();
    annoncer((fait ? "Fait : " : "Remise à faire : ") + t.nom, () => marquer(tache, !fait, fait ? { statut: t.statut } : { le: t.fait || null }));
  } catch (e) { annoncer(e.message + " Rien n'a changé à l'écran."); } finally { ecritures--; derniereLecture = Date.now(); }
}

// --- Morceaux ---

// Le visuel d'un projet : la couverture de sa fiche Notion, sinon un petit néon dessiné d'après son titre.
function visuel(p) {
  const neon = () => {
    const traits = motif(p.nom), tracer = (classe) => dessin("g", { class: classe }, ...traits.map(([nom, a]) => dessin(nom, a)));
    return dessin("svg", { viewBox: "-9 -9 42 42", class: "neon t" + teinte(p.nom), "aria-hidden": "true" }, tracer("halo"), tracer("tube"));
  };
  const cadre = el("span", { classe: "visuel" });
  cadre.append(p.visuel ? el("img", { src: `/api/projets/visuel?id=${p.id}&v=${encodeURIComponent(p.visuel)}`, alt: "", loading: "lazy", onerror: () => cadre.replaceChildren(neon()) }) : neon());
  return cadre;
}
const etiquette = (cle, texte = NIVEAUX.find(([n]) => n === cle)?.[1]) => el("span", { classe: "etiquette n-" + cle }, texte);
const ligne = (...x) => x.filter(Boolean).join(" · ");
const nomProjet = (x) => donnees.projets?.find((p) => x.projets.includes(p.id))?.nom;
const lien = (x, ...enfants) => el(estNotion(x.notion) ? "a" : "div", { classe: "texte", ...(estNotion(x.notion) && { href: x.notion, ...dehors }) }, ...enfants);

function ligneTache(t, jour, avecProjet = true) {
  const n = niveau(t, jour), qui = !["", "David"].includes(t.qui) && (t.qui === "David puis IA" ? "Toi, puis l'IA" : t.qui);
  const infos = ligne(t.echeance && (n === "retard" ? "prévu le " : "pour le ") + date(t.echeance), t.statut !== "À faire" && t.statut, qui, avecProjet && nomProjet(t));
  return el("div", { classe: "rangee tache n-" + n },
    el("button", { type: "button", classe: "coche", "aria-label": "Marquer comme fait : " + t.nom, "data-cle": t.id, onclick: () => marquer(t, true) }),
    lien(t, el("b", {}, t.nom), el("small", {}, etiquette(n), infos)));
}
function ligneFaite(e, avecProjet = true) {
  const tache = e.genre === "tache", origine = tache && NIVEAUX.find(([n]) => n === niveau({ ...e, echeance: "" }, aujourdhui()))[0];
  const infos = ligne(!tache && "Étape", tache && e.qui && e.qui !== "David" && e.qui, avecProjet && nomProjet(e), !e.date && "date inconnue", tache && !e.preuve && "sans lien ni note");
  return el("div", { classe: "rangee tache n-fait" }, el("span", { classe: tache ? "coche faite" : "coche etape", "aria-hidden": "true" }),
    lien(e, el("b", {}, e.nom), el("small", {}, etiquette("fait", "Fait"), origine === "urgent" && etiquette("urgent"), infos)),
    tache && el("button", { type: "button", classe: "refaire", "aria-label": "Pas fait, remettre à faire : " + e.nom, "data-cle": e.id, onclick: () => marquer(e, false) }, "Pas fait"));
}
const plie = (nom, lignes) => lignes.length ? el("details", { ...(ouverts.has(nom) && { open: "" }), ontoggle: (e) => ouverts[e.currentTarget.open ? "add" : "delete"](nom) }, el("summary", {}, el("span", {}, nom), el("b", {}, String(lignes.length))), lignes) : null;

function ligneProjet(p, jour, actif) {
  const taches = ouvertes(p), n = niveauProjet(taches, jour), dort = actif && endormi(p, jour);
  return el("a", { classe: "rangee projet" + (n ? " n-" + n : ""), href: "#p-" + p.id }, visuel(p), el("span", { classe: "texte" }, el("b", {}, p.nom), el("span", { classe: "ici" }, p.ici || p.action || "Avancement pas encore noté."),
    (n || dort || (actif && donnees.taches)) && el("small", {}, n && etiquette(n), dort && etiquette("dort", "Sans nouvelles depuis 30 jours"), taches.length ? compter(taches.length, "tâche") : actif && donnees.taches && "aucune tâche ouverte"),
    p.bouge && el("small", {}, "Dernière nouvelle : " + date(p.bouge))));
}
const alerte = () => donnees.soucis.length && el("div", { classe: "alerte", role: "alert" }, donnees.soucis.map((s) => el("p", {}, s)));
const choix = (liste, actuel, choisir) => el("div", { classe: "filtres" }, liste.map(([cle, nom, nombre, n]) => el("button", { type: "button", classe: n ? "n-" + n : "", "aria-pressed": String(cle === actuel), "data-cle": "f-" + cle, onclick: () => { choisir(cle); dessiner(); } }, nom, nombre !== undefined && el("b", {}, String(nombre)))));

// --- Écrans ---

function attente(jour) {
  const { maintenant, plusTard, retards } = attendDavid(donnees.taches, jour), toutes = [...maintenant, ...plusTard], niveaux = compterNiveaux(toutes, jour);
  if (!niveaux.some((n) => n.cle === filtre)) filtre = "";
  const lignes = (filtre ? toutes.filter((t) => niveau(t, jour) === filtre) : maintenant).map((t) => ligneTache(t, jour)), reste = filtre ? [] : lignes.splice(PREMIERES);
  return [el("p", { classe: "doux" }, maintenant.length ? compter(maintenant.length, "tâche") + (retards ? `, dont ${retards} en retard` : "") : "Rien d'urgent ne t'attend."),
    toutes.length ? choix(niveaux.map((n) => [n.cle, n.nom, n.nombre, n.cle]), filtre, (cle) => { filtre = cle === filtre ? "" : cle; }) : null,
    lignes, plie("Voir la suite", reste), filtre ? null : plie("Plus tard", plusTard.map((t) => ligneTache(t, jour))), filtre ? null : plie("J'attends une IA ou quelqu'un", attendAutres(donnees.taches, jour).map((t) => ligneTache(t, jour)))];
}

function recent(jour) {
  const { faites, etapes } = donnees, depuis = plusJours(jour, -7), tout = journal(faites, etapes).filter((e) => e.date >= depuis);
  return [el("h2", {}, "Fait récemment"), faites ? null : el("p", { classe: "doux" }, "Tâches faites indisponibles."),
    tout.length ? tout.slice(0, PREMIERES).map((e) => ligneFaite(e)) : el("p", { classe: "doux" }, "Rien de noté ces sept derniers jours."),
    el("a", { classe: "bouton suite", href: "#historique" }, "Tout l'historique")];
}

function vueListe() {
  const jour = aujourdhui(), { projets, taches } = donnees;
  return [alerte(), el("div", { classe: "colonnes" },
    el("section", {}, el("h2", {}, "Ce qui m'attend"), taches ? attente(jour).flat() : el("p", { classe: "doux" }, "Tâches indisponibles.")),
    el("section", { classe: "projets" }, projets ? ranger(projets).map(([nom, l]) => { const actif = nom === "Actifs", lignes = l.map((p) => ligneProjet(p, jour, actif)); return actif ? [el("h2", {}, nom), ...lignes] : plie(nom, lignes); }).flat() : [el("h2", {}, "Projets"), el("p", { classe: "doux" }, "Projets indisponibles.")]),
    el("section", {}, recent(jour).flat()))];
}

function vueHistorique() {
  const jour = aujourdhui(), tout = journal(donnees.faites, donnees.etapes), filtres = { tout: () => true, taches: (e) => e.genre === "tache", etapes: (e) => e.genre === "etape", verifier: aVerifier };
  const nombre = (cle) => tout.filter(filtres[cle]).length, titre = (j) => { if (!j) return "Date inconnue"; if (j === jour) return "Aujourd'hui"; return j === plusJours(jour, -1) ? "Hier" : enDate(j).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...autreAnnee(j) }); };
  const vus = tout.filter(filtres[vueJournal]);
  return [el("h1", {}, "Historique"), alerte(), el("p", { classe: "doux" }, "Une tâche marquée faite par erreur ? « Pas fait » la remet dans ta liste."),
    choix([["tout", "Tout"], ["taches", "Tâches"], ["etapes", "Étapes"], ["verifier", "À vérifier"]].map(([cle, nom]) => [cle, nom, nombre(cle)]), vueJournal, (cle) => { vueJournal = cle; }),
    vueJournal === "verifier" && el("p", { classe: "doux" }, "Tâches marquées faites sans date, ou sans lien ni note qui le montre."),
    vus.length ? parJour(vus).map(([j, l]) => [el("h2", { classe: "jour" }, titre(j)), l.map((e) => ligneFaite(e))]).flat() : el("p", { classe: "doux" }, "Rien à montrer ici.")];
}

function vueProjet(p) {
  const jour = aujourdhui(), taches = donnees.taches && trierTaches(ouvertes(p), jour), n = niveauProjet(taches || [], jour), faites = journal((donnees.faites || []).filter((t) => t.projets.includes(p.id)));
  const etape = (e) => el("li", {}, el("small", {}, e.date ? date(e.date) : "Sans date"), el("span", {}, e.nom));
  return [el("div", { classe: "tete" }, visuel(p), el("div", {}, el("h1", {}, p.nom), p.statut && el("p", { classe: "doux" }, nomStatut(p.statut)), n && el("p", {}, etiquette(n)))), alerte(),
    el("section", { classe: "point" }, el("h2", {}, "On en est ici"), el("p", {}, p.ici || "Pas encore noté dans Notion."), el("h2", {}, "Prochaine action"), el("p", {}, p.action || "Pas encore notée dans Notion.")),
    el("h2", {}, "Tâches"), taches ? (taches.length ? taches.map((t) => ligneTache(t, jour, false)) : el("p", { classe: "doux" }, "Aucune tâche ouverte.")) : el("p", { classe: "doux" }, "Tâches indisponibles."),
    plie("Tâches faites", faites.map((t) => ligneFaite(t, false))),
    p.prevues.length ? [el("h2", {}, "Étapes à venir"), el("ol", {}, p.prevues.map(etape))] : null,
    p.passees.length ? [el("h2", {}, "Dernières étapes"), el("ol", {}, p.passees.map(etape)), p.nbPassees > p.passees.length && el("p", { classe: "doux" }, `${p.nbPassees} étapes en tout, dans l'historique.`)] : null,
    el("div", { classe: "liens" }, estNotion(p.page) && el("a", { classe: "bouton", href: p.page, ...dehors }, "Page du projet"), estNotion(p.notion) && el("a", { classe: "bouton", href: p.notion, ...dehors }, "Fiche dans Notion"))];
}

function dessiner() {
  if (!donnees) return;
  const page = location.hash.slice(1), p = page.startsWith("p-") && donnees.projets?.find((x) => x.id === page.slice(2)), liste = !p && page !== "historique", cle = document.activeElement?.dataset?.cle;
  $("retour").textContent = liste ? "La Gare" : "Tableau de bord"; $("retour").href = liste ? "../" : "#";
  $("decor").hidden = !liste;
  document.querySelector("main").classList.toggle("large", liste);
  $("ecran").replaceChildren(...(p ? vueProjet(p) : liste ? vueListe() : vueHistorique()).flat(2).filter(Boolean));
  if (cle) document.querySelector(`[data-cle="${CSS.escape(cle)}"]`)?.focus({ preventScroll: true });
}
// La liste garde sa place quand on revient d'un projet.
let place = 0;
addEventListener("scroll", () => { if (!location.hash.slice(1)) place = scrollY; }, { passive: true });
addEventListener("hashchange", () => { const cible = place; dessiner(); scrollTo(0, location.hash.slice(1) ? 0 : cible); });

charger();
