"use strict";
// Chargé avant la page, pour qu'elle s'ouvre directement dans les bonnes couleurs.
// Le choix reste sur l'appareil : rien n'est envoyé au serveur ni à Notion.
window.themeGare = (() => {
  // « -2 » : le blanc et lavande devient le départ pour tous, même après un ancien choix.
  const CLE = "gare-apparence-2", THEMES = ["lavande", "violet", "tricolore", "graphite"], MODES = ["auto", "clair", "sombre"];
  const systeme = matchMedia("(prefers-color-scheme: dark)");
  let choix = { theme: "lavande", mode: "clair" };
  const garder = (c) => { if (THEMES.includes(c?.theme)) choix.theme = c.theme; if (MODES.includes(c?.mode)) choix.mode = c.mode; };
  try { garder(JSON.parse(localStorage.getItem(CLE))); } catch { /* stockage indisponible : couleurs de départ */ }

  const modeReel = () => (choix.mode === "auto" ? (systeme.matches ? "sombre" : "clair") : choix.mode);
  function appliquer() {
    const page = document.documentElement;
    page.dataset.theme = choix.theme; page.dataset.mode = modeReel();
    // La barre du téléphone prend la couleur du fond, une fois les styles chargés.
    const fond = getComputedStyle(page).getPropertyValue("--fond").trim();
    if (fond) document.querySelector('meta[name="theme-color"]').content = fond;
  }
  function regler(nouveau) {
    garder(nouveau); appliquer();
    try { localStorage.setItem(CLE, JSON.stringify(choix)); return true; } catch { return false; }
  }
  systeme.addEventListener("change", appliquer);
  addEventListener("load", appliquer);
  appliquer();
  return { lire: () => ({ ...choix }), modeReel, regler };
})();
