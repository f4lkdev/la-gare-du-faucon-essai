import { completerLien, estVertical, identifier, lirePartage, miniatureSure } from "./partage.js";
import { installerApparence } from "./apparence.js";
import { creerAccueil } from "./accueil.js";
import { creerBibliotheque } from "./bibliotheque.js";
import { installerDictee } from "./dictee.js";
import { creerEcrans } from "./ecrans.js";
import { creerUnivers } from "./univers.js";
import { hoteItineraire } from "./carnet/itineraire.js";

const $ = (id) => document.getElementById(id);
const dire = (id, texte, ok) => { $(id).textContent = texte; $(id).className = "etat" + (ok === undefined ? "" : ok ? " ok" : " non"); };
const montrer = (...ids) => { for (const id of ["connexion", "fini", "formSource"]) $(id).hidden = !ids.includes(id); $("hall").hidden = ids.includes("connexion"); };

const partage = lirePartage(location.search);
// Un trajet partagé depuis Maps ou Waze ouvre le carnet, qui propose aussi de revenir ici.
const versCarnet = !new URLSearchParams(location.search).has("sources") && Boolean(hoteItineraire(partage.lien));
if (versCarnet) location.replace("carnet/" + location.search);

const choisis = { intentions: new Set() };
let titreModifie = false, numeroApercu = 0, chaine = "", pret = false, connecte = false;

class ErreurApi extends Error {
  constructor(statut, donnees) { super(donnees.erreur || "Erreur " + statut); this.statut = statut; this.donnees = donnees; }
}

async function api(chemin, corps) {
  let r;
  try {
    r = await fetch("/api/" + chemin, corps && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  } catch { throw new ErreurApi(0, { erreur: "Pas de connexion. Rien n'est perdu : réessaie." }); }
  const donnees = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErreurApi(r.status, donnees);
  return donnees;
}

// La saisie reste dans la page : on la retrouve après avoir redonné le code.
function gererErreur(e, zone) {
  if (e.statut === 401) { montrer("connexion"); dire("message", "Entre ton code pour continuer."); $("code").focus(); }
  else dire(zone, e.message, false);
}

installerApparence($);
const univers = creerUnivers({ $, api, dire, gererErreur });
const biblio = creerBibliotheque({ $, api, dire, gererErreur, lienNotion, univers: univers.liste, allerEcran: (etape) => ecrans.aller(etape) });
const accueil = creerAccueil({
  $, api, gererErreur, univers: univers.liste, rangerLien,
  aller: (etape) => ecrans.aller(etape),
  ouvrirUnivers: (id) => { biblio.choisir(id); ecrans.aller("biblio"); },
});

// Un partage arrive directement sur le rangement, sans passer par l'accueil.
const ecrans = versCarnet ? null : creerEcrans({ depart: partage.recu ? "ranger" : "", afficher });
function afficher(etape) {
  if (!connecte) return; // l'écran demandé s'ouvre une fois le code donné
  const enBiblio = etape === "biblio" || etape === "video", enAccueil = etape === "accueil" || etape === "reglage";
  document.querySelector("main").classList.toggle("en-accueil", enAccueil);
  $("enseigne").textContent = enBiblio ? "Bibliothèque" : "La Gare";
  for (const [id, ici] of [["ongletRanger", etape === "ranger"], ["ongletBiblio", enBiblio]]) if (ici) $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current");
  biblio.afficher(etape); accueil.afficher(etape);
  if (etape === "ranger") scrollTo(0, 0);
}
for (const [id, etape] of [["ongletAccueil", "accueil"], ["ongletRanger", "ranger"], ["ongletBiblio", "biblio"]]) $(id).addEventListener("click", () => ecrans.aller(etape));

// Lien gardé depuis l'accueil : il rejoint le formulaire, sans effacer une note déjà commencée.
function rangerLien(lien, note) {
  if (hoteItineraire(lien)) { location.href = "carnet/?" + new URLSearchParams({ url: lien, text: note }); return; }
  const garde = $("fini").hidden ? $("note").value.trim() : "";
  nouvelAjout();
  $("lien").value = lien; $("note").value = [garde, note].filter(Boolean).join("\n");
  montrer("formSource"); ecrans.aller("ranger"); apercu();
}

function ajouterChoix(zone, nom, actif = false) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = nom;
  const regler = (oui) => {
    if (oui) choisis[zone].add(nom); else choisis[zone].delete(nom);
    b.setAttribute("aria-pressed", String(oui));
  };
  b.addEventListener("click", () => { regler(!choisis[zone].has(nom)); dire("resultat", ""); });
  $(zone).append(b); regler(actif);
}

// Le hall : la miniature de la vidéo, sinon le nom de la plateforme.
function montrerHall(lien, adresse = "") {
  const image = $("miniature"), sure = miniatureSure(adresse);
  $("hall").classList.toggle("vertical", sure && estVertical(lien));
  image.hidden = !sure;
  if (sure) image.src = adresse; else image.removeAttribute("src");
  $("quai").hidden = sure;
  $("quai").textContent = !lien ? "Colle un lien, ou écris une note" : identifier(lien).video ? "Miniature en route…" : "Lien " + nomLien(lien);
}
function nomLien(lien) {
  const { plateforme } = identifier(lien);
  return plateforme && plateforme !== "Autre" ? plateforme : new URL(lien).hostname.replace(/^www\./, "");
}
$("miniature").addEventListener("error", () => { $("miniature").hidden = true; $("quai").hidden = false; $("quai").textContent = "Miniature indisponible"; $("hall").classList.remove("vertical"); });

// Titre et lien sont repliés quand ils sont remplis ; ils restent ouverts s'il manque quelque chose.
function replier(oui) {
  const titre = $("titre").value.trim(), complet = Boolean(oui && titre && completerLien($("lien").value));
  $("resume").hidden = !complet; $("champsLien").hidden = complet;
  $("resumeTitre").textContent = titre; $("resumeChaine").textContent = chaine;
}
$("modifier").addEventListener("click", () => { replier(false); $("titre").focus(); });

async function demarrer() {
  try {
    const o = await api("options");
    const gardes = [...choisis.intentions];
    $("intentions").textContent = "";
    for (const nom of o.intentions) ajouterChoix("intentions", nom, gardes.includes(nom));
    univers.charger(o.univers);
    dire("message", ""); montrer("formSource"); $("onglets").hidden = false;
    if (!connecte) { connecte = true; ecrans.montrer(); }
    else if (ecrans.ici() === "accueil" || ecrans.ici() === "reglage") accueil.afficher(ecrans.ici());
    else biblio.reprendre();
    if (!pret) { pret = true; $("lien").value = partage.lien; $("titre").value = partage.titre; $("note").value = partage.note; }
    await apercu();
  } catch (e) { gererErreur(e, "message"); }
}

// Sans lien, ce qui est écrit part dans les notes rapides au lieu d'être refusé.
const texteSansLien = () => (completerLien($("lien").value) ? "" : ["titre", "lien", "note"].map((id) => $(id).value.trim()).filter(Boolean).join("\n"));
const nommerEnvoi = () => { $("envoyer").textContent = texteSansLien() ? "Garder comme note" : "Envoyer dans Sources"; };
for (const id of ["lien", "titre", "note"]) $(id).addEventListener("input", nommerEnvoi);

function finir(quoi, titre, detail, adresse) {
  $("finiQuoi").textContent = quoi; $("finiTitre").textContent = titre; $("finiRange").textContent = detail; lienNotion("finiLien", adresse);
  dire("resultat", ""); montrer("fini"); scrollTo(0, 0);
}

async function apercu() {
  const numero = ++numeroApercu;
  $("doublon").hidden = true; chaine = "";
  const lien = completerLien($("lien").value);
  montrerHall(lien); replier(true); nommerEnvoi();
  $("versAchats").hidden = !lien || identifier(lien).plateforme !== "Autre";
  if (!lien) return;
  try {
    const a = await api("apercu?lien=" + encodeURIComponent(lien));
    if (numero !== numeroApercu) return; // le lien a changé entre-temps
    if (a.titre && !titreModifie && !$("titre").value) $("titre").value = a.titre;
    chaine = a.chaine || "";
    montrerHall(lien, a.miniature);
    if (!$("champsLien").contains(document.activeElement)) replier(true); // ne pas refermer pendant la saisie
    if (a.doublon) afficherDoublon(a.doublon);
  } catch (e) { if (numero === numeroApercu) { if (identifier(lien).video) $("quai").textContent = "Miniature indisponible"; gererErreur(e, "resultat"); } }
}

function lienNotion(id, adresse) {
  const sure = /^https:\/\/([a-z0-9-]+\.)*notion\.(so|com)\//.test(adresse || "");
  $(id).hidden = !sure;
  if (sure) $(id).href = adresse;
}

function afficherDoublon(d) {
  $("doublonTitre").textContent = d.titre + (d.statut ? " · " + d.statut : "");
  lienNotion("doublonLien", d.url);
  $("doublon").hidden = false;
  $("doublon").scrollIntoView({ block: "nearest" });
}

$("formCode").addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await api("connexion", { code: $("code").value }); $("code").value = ""; await demarrer(); }
  catch (err) { dire("message", err.message, false); }
});

$("lien").addEventListener("change", () => { dire("resultat", ""); if (!titreModifie) $("titre").value = ""; apercu(); });
$("titre").addEventListener("input", () => { titreModifie = Boolean($("titre").value.trim()); });

// La touche Entrée du clavier ne doit pas envoyer par erreur.
for (const id of ["lien", "titre"]) $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $(id).blur(); } });

$("formSource").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("envoyer").disabled) return;
  const lien = completerLien($("lien").value);
  const seul = texteSansLien();
  if (!lien && !seul) { dire("resultat", "Colle un lien, ou écris une note.", false); $("note").focus(); return; }
  if (univers.occupe()) { dire("resultat", "Attends la fin de la modification des univers.", false); return; }
  const choix = univers.choix(); // vide : la vidéo part dans Sources sans classement
  $("envoyer").disabled = true; dire("resultat", "Envoi en cours…");
  try {
    if (!lien) {
      const classement = [univers.resume(), [...choisis.intentions].join(", ")].filter(Boolean).join(". ");
      const { note } = await api("notes-rapides", { texte: seul + (classement && "\n\nÀ ranger : " + classement) });
      accueil.perimer("notes");
      finir("C'est gardé dans tes notes", note.titre, "À classer plus tard.", note.notion);
      return;
    }
    const r = await api("sources", {
      lien, titre: $("titre").value, note: $("note").value,
      choix, intentions: [...choisis.intentions],
    });
    finir("C'est rangé dans Sources", r.titre, [univers.resume() || "Sans classement", [...choisis.intentions].join(", ")].filter(Boolean).join(". ") + ".", r.url);
    biblio.perimer(); accueil.perimer("biblio");
  } catch (err) {
    if (err.statut === 409 && err.donnees.doublon) { dire("resultat", "Rien n'a été ajouté : cette source existe déjà.", false); afficherDoublon(err.donnees.doublon); }
    else gererErreur(err, "resultat");
  } finally { $("envoyer").disabled = false; }
});

// Le navigateur peut refuser de fermer la fenêtre : on indique alors quoi faire.
let minuteurFermer = null;
$("fermer").addEventListener("click", () => {
  clearTimeout(minuteurFermer);
  window.close();
  minuteurFermer = setTimeout(() => dire("aideFermer", "Utilise le bouton Retour du téléphone pour revenir à l'appli précédente."), 400);
});

function nouvelAjout() {
  clearTimeout(minuteurFermer);
  for (const id of ["lien", "titre", "note"]) $(id).value = "";
  choisis.intentions.clear(); univers.vider();
  titreModifie = false;
  for (const id of ["dictee", "aide", "resultat", "aideFermer"]) dire(id, "");
}
$("autre").addEventListener("click", () => { nouvelAjout(); demarrer(); });

installerDictee({ bouton: $("micro"), champ: $("note"), dire: (texte, ok) => dire("dictee", texte, ok) });

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
// Un produit va dans la base Achats, pas dans Sources.
$("versAchats").addEventListener("click", () => { location.href = "achats/?" + new URLSearchParams({ lien: completerLien($("lien").value), nom: $("titre").value.trim() }); });
// Retour depuis un module gardé en mémoire par le téléphone : les widgets sont relus.
addEventListener("pageshow", (e) => { if (e.persisted && connecte && ecrans.ici() === "accueil") { for (const m of ["notes", "carnet", "achats", "robert"]) accueil.perimer(m); accueil.afficher("accueil"); } });
if (!versCarnet) demarrer();
