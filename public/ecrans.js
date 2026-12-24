// Écrans de la page principale et bouton Retour du téléphone. L'historique garde le chemin parcouru.
const ETAPES = ["accueil", "reglage", "ranger", "biblio", "video"];

export function creerEcrans({ depart, afficher }) {
  const lire = (etat) => (Array.isArray(etat?.pile) && etat.pile.length && etat.pile.every((e) => ETAPES.includes(e)) ? etat.pile : null);
  let pile = (!depart && lire(history.state)) || [depart || "accueil"], enRoute = false;
  history.replaceState({ pile }, "", location.pathname); // le lien partagé ne reste pas dans l'adresse
  const ici = () => pile.at(-1);
  addEventListener("popstate", (e) => {
    enRoute = false;
    const nouvelle = lire(e.state); // vide pendant l'organisation des univers, qui gère son propre retour
    if (!nouvelle || nouvelle.join() === pile.join()) return;
    pile = nouvelle; afficher(ici());
  });
  return {
    ici,
    montrer: () => afficher(ici()),
    // Un écran déjà traversé est retrouvé en reculant : le bouton Retour ne tourne jamais en rond.
    aller(etape) {
      const place = pile.lastIndexOf(etape);
      if (enRoute || place === pile.length - 1) return; // un double appui ne recule qu'une fois
      if (place >= 0) { enRoute = true; history.go(place - pile.length + 1); return; }
      pile = [...pile, etape]; history.pushState({ pile }, ""); afficher(etape);
    },
  };
}
