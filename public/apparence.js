// Fenêtre « Apparence » : couleurs et mode clair ou sombre.
import { dessinerIcone } from "./icones.js";

const THEMES = [["lavande", "Blanc et lavande"], ["violet", "Violet et or"], ["tricolore", "Signal tricolore"], ["graphite", "Graphite et lavande"]];
const MODES = [["auto", "Automatique"], ["clair", "Clair"], ["sombre", "Sombre"]];

export function installerApparence($) {
  const fenetre = $("apparence");
  function dessiner() {
    const { theme, mode } = window.themeGare.lire(), focus = document.activeElement?.dataset?.choix;
    const remplir = (zone, liste, cle, actuel) => zone.replaceChildren(...liste.map(([valeur, nom]) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.choix = valeur; b.setAttribute("aria-pressed", String(valeur === actuel));
      if (cle === "theme") {
        // Aperçu : une petite gare dans les couleurs du thème.
        const vue = document.createElement("span");
        vue.className = "vue"; vue.dataset.theme = valeur; vue.dataset.mode = window.themeGare.modeReel();
        vue.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
        b.append(vue);
      }
      b.append(nom);
      b.addEventListener("click", () => {
        const garde = window.themeGare.regler({ [cle]: valeur });
        $("aideApparence").textContent = garde ? "" : "Ce navigateur ne garde pas les réglages : le choix sera perdu à la fermeture.";
        dessiner();
      });
      return b;
    }));
    remplir($("themes"), THEMES, "theme", theme); remplir($("modes"), MODES, "mode", mode);
    if (focus) fenetre.querySelector(`[data-choix="${focus}"]`)?.focus();
  }
  $("ouvrirApparence").append(dessinerIcone("🎨"));
  $("ouvrirApparence").addEventListener("click", () => { dessiner(); fenetre.showModal(); });
  $("fermerApparence").addEventListener("click", () => fenetre.close());
  fenetre.addEventListener("click", (e) => { if (e.target === fenetre) fenetre.close(); }); // appui à côté
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (fenetre.open) dessiner(); });
}
