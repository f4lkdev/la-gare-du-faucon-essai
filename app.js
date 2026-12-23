"use strict";
const $ = (id) => document.getElementById(id);
const etat = (id, texte, ok) => { $(id).textContent = texte; $(id).className = "etat" + (ok === undefined ? "" : ok ? " ok" : " non"); };

const partage = window.Partage.lirePartage(location.search);
for (const champ of ["plateforme", "lien", "video", "titre", "texte"]) $(champ).textContent = partage[champ] || "—";
if (!partage.recu) etat("etat", "Aucun partage reçu. Installe la page, puis partage une vidéo depuis YouTube.");
else if (partage.lien) etat("etat", "Partage reçu, lien trouvé.", true);
else etat("etat", "Partage reçu, mais sans lien.", false);

const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
const erreurs = { "not-allowed": "micro refusé", "service-not-allowed": "dictée non autorisée", network: "service de dictée injoignable", "no-speech": "aucune voix entendue", "audio-capture": "micro introuvable" };
let ecoute = null, resultatDictee = "pas testée";

function finDictee(texte, ok) { resultatDictee = texte; etat("dictee", texte, ok); }

$("micro").addEventListener("click", () => {
  if (ecoute) { try { ecoute.stop(); } catch { /* déjà arrêtée */ } return; }
  if (!Reconnaissance) { finDictee("Dictée absente de ce navigateur", false); return; }
  const r = new Reconnaissance();
  const avant = $("note").value.trim();
  let entendu = false, erreur = false;
  r.lang = "fr-FR"; r.continuous = false; r.interimResults = false;
  r.onresult = (e) => {
    const mots = Array.from(e.results).map((x) => x[0].transcript.trim()).join(" ").trim();
    if (!mots) return;
    entendu = true;
    $("note").value = (avant + " " + mots).trim();
  };
  r.onerror = (e) => { erreur = true; finDictee("Échec : " + (erreurs[e.error] || e.error), false); };
  r.onend = () => {
    ecoute = null; $("micro").textContent = "Dicter la note";
    if (!erreur) finDictee(entendu ? "La dictée fonctionne" : "Rien n'a été reconnu", entendu);
  };
  try { r.start(); ecoute = r; $("micro").textContent = "Arrêter"; etat("dictee", "Je t'écoute…"); }
  catch { finDictee("Échec : la dictée n'a pas démarré", false); }
});

$("copier").addEventListener("click", async () => {
  const installe = matchMedia("(display-mode: standalone)").matches;
  const rapport = [
    "Essai La Gare 0.1.1",
    "Installée : " + (installe ? "oui" : "non"),
    "Partage reçu : " + (partage.recu ? "oui" : "non"),
    "Plateforme : " + (partage.plateforme || "—"),
    "Lien : " + (partage.lien || "—"),
    "Identifiant vidéo : " + (partage.video || "—"),
    "Titre reçu : " + (partage.titre || "—"),
    "Texte reçu : " + (partage.texte || "—"),
    "Dictée : " + resultatDictee,
    "Navigateur : " + navigator.userAgent,
  ].join("\n");
  try { await navigator.clipboard.writeText(rapport); etat("copie", "Copié. Colle-le dans la conversation avec Claude.", true); }
  catch { etat("copie", "Copie impossible : fais une capture d'écran.", false); }
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
