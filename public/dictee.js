// Dictée vocale du navigateur, pour une zone de note et son bouton micro.
import { dessinerIcone } from "./icones.js";

const Reconnaissance = window.SpeechRecognition || window.webkitSpeechRecognition;
const erreurs = { "not-allowed": "micro refusé", "service-not-allowed": "dictée non autorisée", network: "service de dictée injoignable", "no-speech": "aucune voix entendue", "audio-capture": "micro introuvable" };

export function installerDictee({ bouton, champ, dire, nom = "Dicter la note" }) {
  let ecoute = null;
  const etat = (actif) => { bouton.setAttribute("aria-label", actif ? "Arrêter la dictée" : nom); bouton.classList.toggle("ecoute", actif); bouton.replaceChildren(dessinerIcone(actif ? "stop" : "micro")); };
  etat(false);
  bouton.hidden = !Reconnaissance;
  bouton.addEventListener("click", () => {
    if (ecoute) { try { ecoute.stop(); } catch { /* déjà arrêtée */ } return; }
    const r = new Reconnaissance(), avant = champ.value.trim();
    let entendu = false, erreur = false;
    r.lang = "fr-FR"; r.continuous = false; r.interimResults = false;
    r.onresult = (e) => {
      if (ecoute !== r) return; // dictée abandonnée : ne rien écrire ailleurs
      const mots = Array.from(e.results).map((x) => x[0].transcript.trim()).join(" ").trim();
      if (mots) { entendu = true; champ.value = (avant + " " + mots).trim(); champ.dispatchEvent(new Event("input")); }
    };
    r.onerror = (e) => { if (ecoute === r) { erreur = true; dire("Échec : " + (erreurs[e.error] || e.error), false); } };
    r.onend = () => { if (ecoute !== r) return; ecoute = null; etat(false); if (!erreur) dire(entendu ? "" : "Rien n'a été reconnu.", entendu); };
    try { r.start(); ecoute = r; etat(true); dire("Je t'écoute…"); }
    catch { dire("La dictée n'a pas démarré.", false); }
  });
  return { abandonner() { const r = ecoute; if (!r) return; ecoute = null; etat(false); dire(""); try { r.abort(); } catch { /* déjà arrêtée */ } } };
}
