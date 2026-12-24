// Écran « Notes » : écrire ou dicter, relire, corriger, supprimer. Tout est gardé dans la base Notion « Notes rapides (à classer) ».
import { installerDictee } from "../dictee.js";
import { MAX_NOTE, segments } from "./texte.js";

const $ = (id) => document.getElementById(id);
const BROUILLON = "gare-note";
let notes = null, occupe = false, minuteur = null, dictee = null, edition = null, dessin = 0;

// Le brouillon survit à la fermeture de l'appli : une note commencée n'est jamais perdue.
let brouillon = "";
try { brouillon = localStorage.getItem(BROUILLON) || ""; } catch { /* stockage indisponible */ }
function garderBrouillon(texte) {
  brouillon = texte;
  try { if (texte) localStorage.setItem(BROUILLON, texte); else localStorage.removeItem(BROUILLON); } catch { /* la saisie reste dans la page */ }
}

// Crée un élément. Les textes passent par textContent : rien de Notion n'est lu comme du code.
function el(nom, options = {}, ...enfants) {
  const { classe, ...reste } = options, e = document.createElement(nom);
  if (classe) e.className = classe;
  for (const [k, v] of Object.entries(reste)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  e.append(...enfants.flat().filter(Boolean));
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
  try { r = await fetch("/api/notes-rapides" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion. Ton texte est gardé : réessaie."); }
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(donnees.erreur || "Erreur " + r.status), { statut: r.status });
  return donnees;
}
function gererErreur(e) {
  if (e.statut === 401) dire(el("a", { href: "../" }, "Entre d'abord ton code dans La Gare, puis reviens ici."), true);
  else dire(e.message, true);
}
// Une demande à la fois : un double appui ne crée pas deux notes.
async function envoyer(chemin, corps, message) {
  if (occupe) return null;
  occupe = true; dire("Enregistrement…", true);
  try { const r = await api(chemin, corps); dire(message); return r; }
  catch (e) { gererErreur(e); return null; }
  finally { occupe = false; }
}

const quand = (iso) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const infos = (n) => quand(n.date) + (n.destination ? ` · Proposé : ${n.destination}` : "");

function saisie(valeur, surSaisie, nom) {
  const zone = el("textarea", { rows: 4, maxlength: MAX_NOTE, "aria-label": nom, placeholder: "Une idée, un rappel, un lien…" }), micro = el("button", { type: "button", classe: "micro" });
  zone.value = valeur; zone.addEventListener("input", () => surSaisie(zone.value));
  dictee = installerDictee({ bouton: micro, champ: zone, dire: (t, ok) => dire(t, ok === undefined && Boolean(t)) });
  return [zone, el("div", { classe: "note" }, zone, micro)];
}

// --- Écrans ---

function vueListe() {
  const [zone, cadre] = saisie(brouillon, garderBrouillon, "Nouvelle note");
  const garder = async () => {
    const texte = zone.value.trim();
    if (!texte) { dire("La note est vide."); zone.focus(); return; }
    dictee.abandonner();
    const r = await envoyer("", { texte }, "Note gardée.");
    if (!r) return;
    notes?.unshift(r.note);
    // Ce qui a été tapé pendant l'envoi reste dans le champ.
    if (zone.value.trim() === texte) { zone.value = ""; garderBrouillon(""); }
    if (zone.isConnected) $("liste").replaceChildren(...lignes());
  };
  return [el("h1", {}, "Notes"), cadre, bouton("Garder la note", garder, "principal"), el("div", { id: "liste" }, lignes())];
}
function lignes() {
  if (!notes) return [];
  if (!notes.length) return [el("p", { classe: "doux" }, "Aucune note à classer.")];
  return [el("h2", {}, "À classer"), ...notes.map((n) => el("a", { classe: "ligne", href: "#n-" + n.id }, el("b", {}, n.titre), el("small", {}, infos(n))))];
}

function vueNote(n) {
  const remplacer = (note) => { const i = notes.findIndex((x) => x.id === note.id); if (i >= 0) notes[i] = note; };
  if (edition?.id === n.id) {
    const [zone, cadre] = saisie(edition.texte, (t) => { edition.texte = t; }, "Texte de la note");
    const enregistrer = async () => {
      if (!zone.value.trim()) { dire("La note est vide."); return; }
      dictee.abandonner();
      const r = await envoyer("/modifier", { id: n.id, avant: n.texte, texte: zone.value }, "Note modifiée.");
      if (r) { remplacer(r.note); edition = null; dessiner(); }
    };
    return [el("h1", {}, "Modifier"), cadre, bouton("Enregistrer", enregistrer, "principal"), bouton("Annuler", () => { edition = null; dessiner(); }, "supprimer")];
  }
  const notion = /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(n.notion);
  const supprimer = bouton("Supprimer", async () => {
    if (!supprimer.classList.contains("sur")) { supprimer.classList.add("sur"); supprimer.textContent = "Confirmer la suppression"; return; }
    if (await envoyer("/modifier", { id: n.id, supprimer: true }, "Note mise à la corbeille de Notion.")) { notes = notes.filter((x) => x.id !== n.id); location.replace("#"); }
  }, "supprimer");
  return [el("h1", {}, "Note"), el("p", { classe: "doux" }, infos(n)),
    el("p", { classe: "texte" }, segments(n.texte).map((s) => (s.lien ? el("a", { href: s.lien, target: "_blank", rel: "noopener noreferrer" }, s.texte) : s.texte))),
    n.modifiable ? null : el("p", { classe: "doux" }, "Cette note contient autre chose que du texte. Ouvre-la dans Notion pour tout voir et la modifier."),
    n.modifiable ? bouton("Modifier", () => { edition = { id: n.id, texte: n.texte }; dessiner(); }, "principal") : null,
    notion ? el("a", { classe: "bouton ouvrir", href: n.notion, target: "_blank", rel: "noopener" }, "Ouvrir dans Notion") : null, supprimer];
}

async function dessiner() {
  const numero = ++dessin, id = location.hash.startsWith("#n-") ? location.hash.slice(3) : "";
  dictee?.abandonner();
  $("retour").textContent = id ? "Notes" : "La Gare"; $("retour").href = id ? "#" : "../";
  if (!id) { edition = null; $("ecran").replaceChildren(...vueListe()); return; }
  let n = notes?.find((x) => x.id === id);
  if (n?.texte === undefined) {
    $("ecran").replaceChildren(el("h1", {}, "Note")); dire("Ouverture…", true);
    try { n = (await api("/lire?id=" + encodeURIComponent(id))).note; }
    catch (e) { if (numero === dessin) gererErreur(e); return; }
    const i = notes?.findIndex((x) => x.id === id) ?? -1;
    if (i >= 0) notes[i] = n;
    if (numero !== dessin) return; // un autre écran a été ouvert entre-temps
    dire("");
  }
  $("ecran").replaceChildren(...vueNote(n).filter(Boolean));
}
addEventListener("hashchange", () => { dessiner(); scrollTo(0, 0); });

// L'écran d'écriture est prêt tout de suite ; la liste arrive ensuite.
dessiner();
try {
  const recues = (await api("")).notes, dejaLa = notes || [];
  notes = [...dejaLa.filter((n) => !recues.some((x) => x.id === n.id)), ...recues];
  if ($("liste")) $("liste").replaceChildren(...lignes());
} catch (e) { gererErreur(e); }
