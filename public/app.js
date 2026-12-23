import { extraireLien, lirePartage } from "./partage.js";

const $ = (id) => document.getElementById(id);
const dire = (id, texte, ok) => { $(id).textContent = texte; $(id).className = "etat" + (ok === undefined ? "" : ok ? " ok" : " non"); };
const montrer = (...ids) => { for (const id of ["connexion", "fini", "formSource"]) $(id).hidden = !ids.includes(id); };
const simple = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const partage = lirePartage(location.search);
history.replaceState(null, "", location.pathname); // le lien partagé ne reste pas dans l'adresse

const choisis = { univers: new Set(), playlists: new Set(), intentions: new Set() };
let titreModifie = false, numeroApercu = 0, ecoute = null, confirmer = "", pret = false;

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

function ajouterChoix(zone, nom, actif = false) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = nom;
  const regler = (oui) => {
    if (oui) choisis[zone].add(nom); else choisis[zone].delete(nom);
    b.setAttribute("aria-pressed", String(oui));
    if (zone === "univers") {
      const musique = choisis.univers.has("Musique");
      $("blocPlaylists").hidden = !musique || !$("playlists").children.length;
    }
  };
  b.addEventListener("click", () => { regler(!choisis[zone].has(nom)); dire("resultat", ""); });
  $(zone).append(b); regler(actif);
}

async function demarrer() {
  try {
    const o = await api("options");
    for (const zone of ["univers", "playlists", "intentions"]) {
      const gardes = [...choisis[zone]];
      $(zone).textContent = "";
      for (const nom of new Set([...o[zone], ...gardes])) ajouterChoix(zone, nom, gardes.includes(nom));
    }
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

function ajouterUnivers() {
  const nom = $("nouveau").value.replace(/,/g, " ").replace(/\s+/g, " ").trim();
  if (!nom) { dire("aide", "Écris d'abord le nom de l'univers.", false); return; }
  const boutons = [...$("univers").children], cle = simple(nom);
  const pareil = boutons.find((b) => b.textContent === nom || (cle && simple(b.textContent) === cle));
  if (pareil) {
    if (pareil.getAttribute("aria-pressed") === "false") pareil.click();
    dire("aide", "« " + pareil.textContent + " » existe déjà : il est sélectionné.", true);
  } else {
    const proche = cle.length > 2 && boutons.find((b) => simple(b.textContent).includes(cle) || cle.includes(simple(b.textContent)));
    if (proche && confirmer !== nom) {
      confirmer = nom;
      dire("aide", "Ça ressemble à « " + proche.textContent + " ». Appuie encore sur Ajouter pour créer « " + nom + " ».", false);
      return;
    }
    ajouterChoix("univers", nom, true);
    dire("aide", "« " + nom + " » sera créé à l'envoi.", true);
  }
  $("nouveau").value = ""; confirmer = "";
}
$("ajouter").addEventListener("click", ajouterUnivers);
$("nouveau").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ajouterUnivers(); } });

// La touche Entrée du clavier ne doit pas envoyer par erreur.
for (const id of ["lien", "titre"]) $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $(id).blur(); } });

$("formSource").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("envoyer").disabled) return;
  const lien = extraireLien([$("lien").value]);
  if (!lien) { dire("resultat", "Il manque un lien valable.", false); $("lien").focus(); return; }
  if (!choisis.univers.size) { dire("resultat", "Choisis au moins un univers.", false); return; }
  $("envoyer").disabled = true; dire("resultat", "Envoi en cours…");
  try {
    const r = await api("sources", {
      lien, titre: $("titre").value, note: $("note").value,
      univers: [...choisis.univers], intentions: [...choisis.intentions],
      playlists: choisis.univers.has("Musique") ? [...choisis.playlists] : [],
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
  for (const id of ["lien", "titre", "note", "nouveau"]) $(id).value = "";
  for (const zone in choisis) choisis[zone].clear();
  titreModifie = false; confirmer = "";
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
