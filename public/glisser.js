// Déplacer un bloc en restant appuyé dessus, comme une icône d'Android. Seuls ses voisins changent de place
// dans la page : le bloc tenu n'en est jamais retiré, sinon le téléphone perdrait le doigt.
const APPUI = 400, TREMBLEMENT = 10, BORD = 70;

// Où poser le bloc « moi » ? Renvoie son nouveau rang, ou -1 s'il ne bouge pas.
// « ignore » : bloc arrivé sous le doigt à cause du dernier échange. Sans lui, deux blocs s'échangeraient sans fin.
export const sous = (b, x, y) => x >= b.x && x < b.x + b.l && y >= b.y && y < b.y + b.h;
export function viser(boites, moi, x, y, ignore = -1) {
  if (sous(boites[moi], x, y)) return -1;
  const cible = boites.findIndex((b, i) => i !== moi && sous(b, x, y));
  if (cible >= 0) return cible === ignore ? -1 : cible;
  // Dans un vide : juste après le dernier bloc qui précède le doigt, dans le sens de la lecture.
  let rang = 0;
  boites.forEach((b, i) => { if (i !== moi && (b.y + b.h <= y || (b.y <= y && b.x + b.l <= x))) rang = i < moi ? i + 1 : i; });
  return rang === moi ? -1 : rang;
}

// Sur une même ligne, chaque bloc compte pour toute la hauteur de la ligne : le vide sous un widget court est encore sa place.
export const etirer = (boites) => boites.map((b) => ({ ...b, h: Math.max(...boites.filter((o) => o.y === b.y).map((o) => o.h)) }));

export function installerGlisser(racine, poser) {
  let prise = null;
  const blocsDe = (zone) => [...zone.children].filter((e) => e.dataset.bloc);
  const boite = (e) => ({ x: e.offsetLeft, y: e.offsetTop, l: e.offsetWidth, h: e.offsetHeight }); // place réelle, sans les animations
  const doux = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;

  function suivre() {
    const { bloc, zone } = prise, cadre = zone.getBoundingClientRect(), x = prise.x - cadre.left, y = prise.y - cadre.top;
    const blocs = blocsDe(zone), moi = blocs.indexOf(bloc), avant = etirer(blocs.map(boite));
    if (prise.ignore && !sous(avant[blocs.indexOf(prise.ignore)], x, y)) prise.ignore = null;
    const rang = viser(avant, moi, x, y, blocs.indexOf(prise.ignore));
    if (rang >= 0) {
      if (rang > moi) for (const e of blocs.slice(moi + 1, rang + 1)) bloc.before(e);
      else bloc.after(...blocs.slice(rang, moi));
      prise.bouge = true;
      const apres = etirer(blocs.map(boite));
      prise.ignore = blocs.find((e, i) => e !== bloc && sous(apres[i], x, y)) || null;
      if (doux()) blocs.forEach((e, i) => {
        const b = apres[i], dx = avant[i].x - b.x, dy = avant[i].y - b.y;
        if (e !== bloc && (dx || dy)) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 160, easing: "ease-out" });
      });
    }
    bloc.style.transform = `translate(${x - prise.dx - bloc.offsetLeft}px, ${y - prise.dy - bloc.offsetTop}px) scale(1.05)`;
  }

  // Près du haut ou du bas de l'écran, la page défile toute seule.
  function defiler() {
    if (!prise?.tenu) return;
    const pas = prise.y < BORD ? (prise.y - BORD) / 6 : prise.y > innerHeight - BORD ? (prise.y - innerHeight + BORD) / 6 : 0;
    if (pas) { scrollBy(0, pas); suivre(); }
    requestAnimationFrame(defiler);
  }
  function prendre() {
    const { bloc, zone } = prise, cadre = zone.getBoundingClientRect();
    if (!bloc.isConnected) { prise = null; return; }
    Object.assign(prise, { tenu: true, dx: prise.x - cadre.left - bloc.offsetLeft, dy: prise.y - cadre.top - bloc.offsetTop });
    bloc.classList.add("tenu"); navigator.vibrate?.(15);
    suivre(); requestAnimationFrame(defiler);
  }
  function lacher() {
    if (!prise) return;
    const { bloc, zone, tenu, bouge, minuteur } = prise;
    clearTimeout(minuteur); prise = null;
    if (!tenu) return;
    bloc.classList.remove("tenu"); bloc.style.transform = "";
    // Le relâchement ne doit pas ouvrir le module.
    const avaler = (e) => { e.preventDefault(); e.stopPropagation(); };
    addEventListener("click", avaler, { capture: true, once: true }); setTimeout(() => removeEventListener("click", avaler, true), 50);
    if (bouge && bloc.isConnected) poser(zone, blocsDe(zone).map((e) => e.dataset.bloc));
  }

  racine.addEventListener("pointerdown", (e) => {
    if (prise) { if (!e.isPrimary) lacher(); return; }
    const bloc = e.target.closest("[data-bloc]");
    if (!bloc || !e.isPrimary || e.button || e.target.closest("textarea, .micro")) return; // dans le texte, l'appui long sélectionne
    prise = { bloc, zone: bloc.parentElement, x: e.clientX, y: e.clientY, departX: e.clientX, departY: e.clientY, id: e.pointerId, ignore: null };
    prise.minuteur = setTimeout(prendre, APPUI);
  });
  addEventListener("pointermove", (e) => {
    if (!prise || e.pointerId !== prise.id) return;
    prise.x = e.clientX; prise.y = e.clientY;
    if (prise.tenu) suivre();
    else if (Math.hypot(e.clientX - prise.departX, e.clientY - prise.departY) > TREMBLEMENT) lacher(); // c'est un défilement
  });
  for (const nom of ["pointerup", "pointercancel"]) addEventListener(nom, (e) => { if (prise && e.pointerId === prise.id) lacher(); });
  racine.addEventListener("touchmove", (e) => { if (prise?.tenu) e.preventDefault(); }, { passive: false }); // la page ne défile pas pendant le déplacement
  racine.addEventListener("contextmenu", (e) => { if (prise) e.preventDefault(); });
  racine.addEventListener("dragstart", (e) => e.preventDefault());
}
