// Écran « Projets » : ce qui attend David, puis l'avancement de chaque projet. Lecture seule : tout se modifie dans Notion.
import { attendDavid, aujourdhui, compter, enRetard, nomStatut, ranger, trierTaches } from "./tri.js";

const $ = (id) => document.getElementById(id), PREMIERES = 5;
let donnees = null;

// Crée un élément. Les textes passent par textContent : rien de Notion n'est lu comme du code.
function el(nom, options = {}, ...enfants) {
  const { classe, ...reste } = options, e = document.createElement(nom);
  if (classe) e.className = classe;
  for (const [k, v] of Object.entries(reste)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined) e.setAttribute(k, v);
  e.append(...enfants.flat().filter(Boolean));
  return e;
}
const dire = (...x) => $("etat").replaceChildren(...x);
const estNotion = (lien) => /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(lien);
const dehors = { target: "_blank", rel: "noopener noreferrer" };
const date = (j) => new Date(j + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...(j.slice(0, 4) !== aujourdhui().slice(0, 4) && { year: "numeric" }) });

async function charger() {
  dire("Ouverture de tes projets…");
  try {
    const r = await fetch("/api/projets"), lu = await r.json().catch(() => ({}));
    if (r.status === 401) { dire(el("a", { href: "../" }, "Entre d'abord ton code dans La Gare, puis reviens ici.")); return; }
    if (!r.ok) throw new Error(lu.erreur || "Erreur " + r.status);
    donnees = lu; dire(""); dessiner();
  } catch (e) {
    dire(e instanceof TypeError ? "Pas de connexion. " : e.message + " ", el("button", { type: "button", onclick: charger }, "Réessayer"));
  }
}

// --- Morceaux ---

function ligneTache(t, jour, avecProjet = true) {
  const retard = enRetard(t, jour), projet = avecProjet && donnees.projets?.find((p) => t.projets.includes(p.id))?.nom;
  const infos = [projet, !["", "David"].includes(t.qui) && (t.qui === "David puis IA" ? "Toi, puis l'IA" : t.qui), t.statut !== "À faire" && t.statut, t.priorite === "🔴 Urgent" && "Urgent", !retard && t.echeance && "Pour le " + date(t.echeance)].filter(Boolean).join(" · ");
  return el(estNotion(t.notion) ? "a" : "div", { classe: "rangee" + (retard ? " retard" : ""), ...(estNotion(t.notion) && { href: t.notion, ...dehors }) },
    el("b", {}, t.nom), retard && el("strong", {}, "En retard, prévu le " + date(t.echeance)), infos && el("small", {}, infos));
}
const plie = (nom, lignes, ouvert) => el("details", { ...(ouvert && { open: "" }) }, el("summary", {}, el("span", {}, nom), el("b", {}, String(lignes.length))), lignes);
const ligneProjet = (p) => el("a", { classe: "rangee projet", href: "#p-" + p.id }, el("b", {}, p.nom), el("span", {}, p.ici || p.action || "Avancement pas encore noté."), p.bouge && el("small", {}, "Dernière nouvelle : " + date(p.bouge)));
const alerte = () => donnees.soucis.length && el("div", { classe: "alerte", role: "alert" }, donnees.soucis.map((s) => el("p", {}, s)));

// --- Écrans ---

function vueListe() {
  const jour = aujourdhui(), { projets, taches } = donnees;
  const attente = () => {
    const { maintenant, plusTard, retards } = attendDavid(taches, jour), lignes = maintenant.map((t) => ligneTache(t, jour)), reste = lignes.splice(PREMIERES);
    return [el("p", { classe: "doux" }, maintenant.length ? compter(maintenant.length, "tâche") + (retards ? `, dont ${retards} en retard` : "") : "Rien d'urgent ne t'attend."),
      lignes, reste.length ? plie("Voir la suite", reste) : null, plusTard.length ? plie("Plus tard", plusTard.map((t) => ligneTache(t, jour))) : null];
  };
  return [el("h1", {}, "Projets"), alerte(), el("div", { classe: "colonnes" },
    el("section", {}, el("h2", {}, "Ce qui m'attend"), taches ? attente().flat() : el("p", { classe: "doux" }, "Tâches indisponibles.")),
    el("section", {}, projets ? ranger(projets).map(([nom, l]) => (nom === "Actifs" ? [el("h2", {}, nom), ...l.map(ligneProjet)] : plie(nom, l.map(ligneProjet)))).flat() : [el("h2", {}, "Projets"), el("p", { classe: "doux" }, "Projets indisponibles.")]))];
}

function vueProjet(p) {
  const jour = aujourdhui(), taches = donnees.taches && trierTaches(donnees.taches.filter((t) => t.projets.includes(p.id)), jour);
  const etape = (e) => el("li", {}, el("small", {}, e.date ? date(e.date) : "Sans date"), el("span", {}, e.nom));
  return [el("h1", {}, p.nom), p.statut && el("p", { classe: "doux" }, nomStatut(p.statut)), alerte(),
    el("section", { classe: "point" }, el("h2", {}, "On en est ici"), el("p", {}, p.ici || "Pas encore noté dans Notion."), el("h2", {}, "Prochaine action"), el("p", {}, p.action || "Pas encore notée dans Notion.")),
    el("h2", {}, "Tâches"), taches ? (taches.length ? taches.map((t) => ligneTache(t, jour, false)) : el("p", { classe: "doux" }, "Aucune tâche ouverte.")) : el("p", { classe: "doux" }, "Tâches indisponibles."),
    p.prevues.length ? [el("h2", {}, "Étapes à venir"), el("ol", {}, p.prevues.map(etape))] : null,
    p.passees.length ? [el("h2", {}, "Dernières étapes"), el("ol", {}, p.passees.map(etape)), p.nbPassees > p.passees.length && el("p", { classe: "doux" }, `${p.nbPassees} étapes en tout, dans Notion.`)] : null,
    el("div", { classe: "liens" }, estNotion(p.page) && el("a", { classe: "bouton", href: p.page, ...dehors }, "Page du projet"), estNotion(p.notion) && el("a", { classe: "bouton", href: p.notion, ...dehors }, "Fiche dans Notion"))];
}

function dessiner() {
  if (!donnees) return;
  const page = location.hash.slice(1), p = page.startsWith("p-") && donnees.projets?.find((x) => x.id === page.slice(2));
  $("retour").textContent = p ? "Projets" : "La Gare"; $("retour").href = p ? "#" : "../";
  document.querySelector("main").classList.toggle("large", !p);
  $("ecran").replaceChildren(...(p ? vueProjet(p) : vueListe()).flat(2).filter(Boolean));
}
// La liste garde sa place quand on revient d'un projet.
let place = 0;
addEventListener("scroll", () => { if (!location.hash.slice(1)) place = scrollY; }, { passive: true });
addEventListener("hashchange", () => { const cible = place; dessiner(); scrollTo(0, location.hash.slice(1) ? 0 : cible); });

charger();
