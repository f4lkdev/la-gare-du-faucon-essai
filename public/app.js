import { extraireLien, lirePartage } from "./partage.js";
import { creerUnivers } from "./univers.js";

const $ = (id) => document.getElementById(id);
const dire = (id, texte, ok) => { $(id).textContent = texte; $(id).className = "etat" + (ok === undefined ? "" : ok ? " ok" : " non"); };
const montrer = (...ids) => { for (const id of ["connexion", "fini", "formSource"]) $(id).hidden = !ids.includes(id); };

const partage = lirePartage(location.search);
history.replaceState(null, "", location.pathname); // le lien partagé ne reste pas dans l'adresse

const choisis = { intentions: new Set() };
let titreModifie = false, numeroApercu = 0, ecoute = null, pret = false;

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

const univers = creerUnivers({ $, api, dire, gererErreur });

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

async function demarrer() {
  try {
    const o = await api("options");
    const gardes = [...choisis.intentions];
    $("intentions").textContent = "";
    for (const nom of o.intentions) ajouterChoix("intentions", nom, gardes.includes(nom));
    univers.charger(o.univers);
    dire("message", ""); montrer("formSource");
    if (!pret) { pret = true; $("lien").value = partage.lien; $("titre").value = partage.titre; }
    await apercu();
  } catch (e) { gererErreur(e, "message"); }
}

async function apercu() {
  const numero = ++numeroApercu;
  $("doublon").hidden = true;
  const lien = extraireLien([$("lien").value]);
  if (!lien) return;
  try {
    const a = await api("apercu?lien=" + encodeURIComponent(lien));
    if (numero !== numeroApercu) return; // le lien a changé entre-temps
    if (a.titre && !titreModifie && !$("titre").value) $("titre").value = a.titre;
    if (a.doublon) afficherDoublon(a.doublon);
  } catch (e) { if (numero === numeroApercu) gererErreur(e, "resultat"); }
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
  const lien = extraireLien([$("lien").value]);
  if (!lien) { dire("resultat", "Il manque un lien valable.", false); $("lien").focus(); return; }
  if (univers.occupe()) { dire("resultat", "Attends la fin de la modification des univers.", false); return; }
  const choix = univers.choix();
  if (!choix.length) { dire("resultat", "Choisis au moins une sous-branche.", false); return; }
  $("envoyer").disabled = true; dire("resultat", "Envoi en cours…");
  try {
    const r = await api("sources", {
      lien, titre: $("titre").value, note: $("note").value,
      choix, intentions: [...choisis.intentions],
    });
    $("finiTitre").textContent = r.titre; lienNotion("finiLien", r.url);
    dire("resultat", ""); montrer("fini"); scrollTo(0, 0);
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

$("autre").addEventListener("click", () => {
  clearTimeout(minuteurFermer);
  for (const id of ["lien", "titre", "note"]) $(id).value = "";
  choisis.intentions.clear(); univers.vider();
  titreModifie = false;
  for (const id of ["dictee", "aide", "resultat", "aideFermer"]) dire(id, "");
  demarrer();
});

const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
const erreurs = { "not-allowed": "micro refusé", "service-not-allowed": "dictée non autorisée", network: "service de dictée injoignable", "no-speech": "aucune voix entendue", "audio-capture": "micro introuvable" };

$("micro").hidden = !Reconnaissance;
$("micro").addEventListener("click", () => {
  if (ecoute) { try { ecoute.stop(); } catch { /* déjà arrêtée */ } return; }
  const r = new Reconnaissance(), avant = $("note").value.trim();
  let entendu = false, erreur = false;
  r.lang = "fr-FR"; r.continuous = false; r.interimResults = false;
  r.onresult = (e) => {
    const mots = Array.from(e.results).map((x) => x[0].transcript.trim()).join(" ").trim();
    if (mots) { entendu = true; $("note").value = (avant + " " + mots).trim(); }
  };
  r.onerror = (e) => { erreur = true; dire("dictee", "Échec : " + (erreurs[e.error] || e.error), false); };
  r.onend = () => { ecoute = null; $("micro").textContent = "Dicter la note"; if (!erreur) dire("dictee", entendu ? "" : "Rien n'a été reconnu.", entendu); };
  try { r.start(); ecoute = r; $("micro").textContent = "Arrêter"; dire("dictee", "Je t'écoute…"); }
  catch { dire("dictee", "La dictée n'a pas démarré.", false); }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
demarrer();
