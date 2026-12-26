// Accueil : tuiles et widgets, dans l'ordre choisi par David. Le réglage reste sur l'appareil.
import { estRegle, euros } from "./achats/suivi.js";
import { installerDictee } from "./dictee.js";
import { installerGlisser } from "./glisser.js";
import { dessinerIcone } from "./icones.js";
import { adresseMiniature } from "./partage.js";
import { actifs, attendDavid, aujourdhui, compter } from "./projets/tri.js";
import { absents, ajouter, BLOCS, changerTaille, choisirFiche, deplacer, enCeMoment, estUnivers, lireReglage, ordonner, prochainTrajet, reglable, retirer, trier, universDe } from "./reglage-accueil.js";

const CLE = "gare-accueil-1", MOMENT = "gare-moment", BROUILLON = "gare-saisie", FRAICHEUR = 60000;
const lireStock = (cle) => { try { return localStorage.getItem(cle); } catch { return null; } };
const garderStock = (cle, v) => { try { if (v) localStorage.setItem(cle, v); else localStorage.removeItem(cle); return true; } catch { return false; } };
const jour = (d) => new Date(d).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long" });
const dateDuJour = () => new Date().toLocaleDateString("fr-CA");

export function creerAccueil({ $, api, gererErreur, univers, aller, ouvrirUnivers, rangerLien }) {
  let blocs = lireReglage(lireStock(CLE)), dictee = null, brouillon = lireStock(BROUILLON) || "", envoi = false, etatSaisie = ["", undefined], fiche = null, reponse = false, moment = lireStock(MOMENT) !== "non", surAccueil = false;
  const donnees = new Map(); // module -> { date, valeur, erreur, attente }

  // Les textes passent par textContent : rien de Notion n'est lu comme du code.
  function el(nom, options = {}, ...enfants) {
    const { classe, ...reste } = options, e = document.createElement(nom);
    if (classe) e.className = classe;
    for (const [k, v] of Object.entries(reste)) if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
    e.append(...enfants.flat().filter(Boolean));
    return e;
  }
  const bouton = (contenu, action, options = {}) => el("button", { type: "button", onclick: action, ...options }, contenu);
  const signaler = (garde) => {
    $("accueilEtat").textContent = garde ? "" : "Ce navigateur ne garde pas les réglages : ils seront perdus à la fermeture.";
  };
  const garder = (nouveaux) => { blocs = nouveaux; signaler(garderStock(CLE, JSON.stringify(blocs))); };
  const garderMoment = (oui) => { moment = oui; signaler(garderStock(MOMENT, oui ? "" : "non")); }; // clé à part : le réglage des blocs garde son format
  const trouver = (id) => univers().find((u) => u.id === universDe(id));
  const nomDe = (id) => (estUnivers(id) ? trouver(id)?.nom : BLOCS[id].nom);
  const iconeDe = (id) => (estUnivers(id) ? trouver(id)?.icone : BLOCS[id].icone);
  const visibles = () => blocs.filter((b) => !estUnivers(b.id) || trouver(b.id)); // un univers supprimé n'a plus de tuile
  const ouvrir = (id, suite = "") => {
    if (estUnivers(id)) ouvrirUnivers(universDe(id));
    else if (BLOCS[id].page) location.href = ((suite && BLOCS[id].articles) || BLOCS[id].page) + suite;
    else aller(id);
  };

  // --- Contenu des widgets, demandé seulement s'ils sont affichés ---

  const LECTURES = {
    biblio: async () => (await api("bibliotheque")).fiches.slice(0, 3),
    notes: async () => (await api("notes-rapides")).notes,
    achats: async () => (await api("achats")).articles.filter((a) => !estRegle(a)),
    robert: async () => (await api("robert")).fiches,
    projets: () => api("projets"),
    carnet: async () => {
      const trajets = [];
      let suite = "", tours = 0;
      do { const r = await api("carnet/trajets" + (suite ? "?suite=" + encodeURIComponent(suite) : "")); trajets.push(...r.trajets); suite = r.suite; } while (suite && ++tours < 5);
      return prochainTrajet(trajets, dateDuJour());
    },
  };
  async function charger(id) {
    const d = donnees.get(id) || {};
    if (d.attente || (d.date && Date.now() - d.date < FRAICHEUR)) return;
    d.attente = true; donnees.set(id, d);
    try { d.valeur = await LECTURES[id](); d.erreur = ""; d.date = Date.now(); }
    catch (e) { d.erreur = e.message; if (e.statut === 401) gererErreur(e, "message"); }
    d.attente = false;
    const zone = $("accueil").querySelector(`[data-corps="${id}"]`);
    if (zone && donnees.get(id) === d) remplir(id, zone);
    dessinerMoment();
  }

  // --- En ce moment : une ligne hors des blocs, pour ne rien changer à leur ordre ni à l'appui long ---

  const enWidget = () => blocs.filter((b) => b.taille === "widget").map((b) => b.id);
  const lusPourMoment = () => (moment ? ["carnet", "notes"].filter((id) => !enWidget().includes(id)) : []);
  function dessinerMoment() {
    const zone = $("accueilMoment"), lus = lusPourMoment();
    if (!moment || !surAccueil) { zone.hidden = true; return; }
    if (lus.some((id) => donnees.get(id)?.attente)) return; // tout arrive d'un coup : la page ne bouge qu'une fois
    const valeur = (id) => { const d = donnees.get(id); return d?.date && !d.erreur ? d.valeur : null; };
    const liste = enCeMoment({ trajet: valeur("carnet"), notes: valeur("notes")?.length, aujourdhui: dateDuJour(), widgets: enWidget() });
    zone.replaceChildren(...liste.map(({ id, texte }) => bouton([dessinerIcone(BLOCS[id].icone), el("span", {}, texte)], () => ouvrir(id, id === "achats" ? "#" : "")))); // les soldes concernent la Shopping list
    zone.hidden = !liste.length;
  }

  const ligne = (id, titre, detail, suite, avant) => bouton([avant, el("span", {}, el("b", {}, titre), detail && el("small", {}, detail))], () => ouvrir(id, suite), { classe: "ligne" });
  function image(f) {
    if (!f.video) return null;
    const i = el("img", { alt: "", loading: "lazy", src: adresseMiniature(f.video, "hqdefault") });
    i.addEventListener("error", () => i.remove());
    return i;
  }
  const CORPS = {
    biblio: (l) => (l.length ? l.map((f) => ligne("biblio", f.titre, f.chaine || f.plateforme, "", image(f))) : "Aucune vidéo pour l'instant."),
    notes: (l) => (l.length ? l.slice(0, 3).map((n) => ligne("notes", n.titre, jour(n.date), "#n-" + n.id)) : "Aucune note à classer."),
    achats: (l) => (l.length ? l.slice(0, 3).map((a) => ligne("achats", a.nom, detailAchat(a), "#a-" + a.id)) : "Aucun article suivi."),
    carnet: (t) => (t ? ligne("carnet", t.Trajet || "Trajet sans nom", [t.Statut, t["date:Dates:start"] && jour(t["date:Dates:start"])].filter(Boolean).join(", ")) : "Aucun trajet prévu."),
    projets: ({ projets, taches, soucis }) => {
      const a = taches && attendDavid(taches, aujourdhui()), n = a?.maintenant.length;
      return [
        a ? ligne("projets", n ? compter(n, "tâche") + (n > 1 ? " t'attendent" : " t'attend") : "Rien d'urgent ne t'attend", a.retards ? a.retards + " en retard" : "") : "Tâches indisponibles.",
        ...(projets ? actifs(projets).slice(0, 3).map((p) => ligne("projets", p.nom, p.ici || p.action, "#p-" + p.id)) : ["Projets indisponibles."]),
        ...soucis,
      ];
    },
    robert: (l) => {
      fiche = l.find((f) => f.id === fiche?.id) || choisirFiche(l);
      if (!fiche) return "Aucune fiche pour l'instant.";
      const autre = () => { fiche = choisirFiche(l, fiche.id); reponse = false; redessiner("robert"); };
      return [
        el("p", { classe: "fiche" }, el("b", {}, fiche.titre)),
        reponse && el("p", { classe: "reponse" }, fiche.texte || fiche.auteur || "Le texte est dans la fiche."),
        el("div", { classe: "paire" }, reponse ? bouton("Ouvrir la fiche", () => ouvrir("robert", "#f-" + fiche.id)) : bouton("Voir la réponse", () => { reponse = true; redessiner("robert"); }), bouton("Une autre", autre)),
      ];
    },
  };
  const detailAchat = (a) => [a.meilleur ? "Meilleur prix vu : " + euros(a.meilleur) : "Pas encore de prix", a.cible && "visé : " + euros(a.cible)].filter(Boolean).join(", ");
  const redessiner = (id) => { const zone = $("accueil").querySelector(`[data-corps="${id}"]`); if (zone) remplir(id, zone); };
  function remplir(id, zone) {
    const d = donnees.get(id) || {};
    if (d.date) zone.replaceChildren(...[CORPS[id](d.valeur)].flat().filter(Boolean).map((x) => (typeof x === "string" ? el("p", { classe: "doux" }, x) : x)));
    else if (d.erreur) zone.replaceChildren(el("p", { classe: "non" }, d.erreur), bouton("Réessayer", () => { charger(id); remplir(id, zone); }));
    else zone.replaceChildren(el("p", { classe: "doux" }, "Chargement…"));
  }

  // --- Blocs ---

  const conseil = () => { const t = trier(brouillon); return t.lien ? "Lien : La Gare va le ranger." : t.note ? "Texte : dans tes notes." : ""; };
  function saisie() {
    const zone = el("textarea", { rows: 3, maxlength: 10000, "aria-label": "Garder un lien ou une note", placeholder: "Colle un lien\nou écris une note" }), micro = el("button", { type: "button", classe: "micro" });
    const aide = el("p", { classe: "etat", role: "status" }), valider = bouton("Garder", envoyer, { classe: "principal" });
    const dire = (texte, ok) => { etatSaisie = [texte, ok]; aide.textContent = texte || conseil(); aide.className = "etat" + (ok === undefined ? " doux" : ok ? " ok" : " non"); };
    const vider = () => { brouillon = ""; zone.value = ""; garderStock(BROUILLON, ""); bloc.classList.remove("rempli"); };
    async function envoyer() {
      const { lien, note } = trier(zone.value);
      if (envoi) return;
      if (!lien && !note) { dire("Écris d'abord quelque chose, ou colle un lien.", false); zone.focus(); return; }
      dictee.abandonner();
      if (lien) { vider(); dire(""); rangerLien(lien, note); return; }
      envoi = true; valider.disabled = true; zone.readOnly = true; dire("Enregistrement…");
      try { await api("notes-rapides", { texte: note }); vider(); donnees.delete("notes"); dire("Gardé dans tes notes.", true); }
      catch (e) { dire(e.message, false); if (e.statut === 401) gererErreur(e, "message"); }
      envoi = false; valider.disabled = false; zone.readOnly = false;
      if (enWidget().includes("notes") || lusPourMoment().includes("notes")) charger("notes");
    }
    zone.value = brouillon;
    zone.addEventListener("input", () => { brouillon = zone.value; garderStock(BROUILLON, brouillon); bloc.classList.toggle("rempli", Boolean(brouillon)); dire(""); });
    dictee = installerDictee({ bouton: micro, champ: zone, dire });
    const toit = document.createElementNS("http://www.w3.org/2000/svg", "svg"), trace = document.createElementNS("http://www.w3.org/2000/svg", "path");
    toit.setAttribute("viewBox", "0 0 404 34"); toit.setAttribute("class", "toit"); toit.setAttribute("aria-hidden", "true"); toit.setAttribute("preserveAspectRatio", "none"); // sa hauteur est bornée sur grand écran
    trace.setAttribute("d", "M202 0 404 34H0Z"); toit.append(trace);
    const bloc = el("section", { classe: "bloc facade" + (brouillon ? " rempli" : ""), "data-bloc": "saisie" }, toit, el("div", { classe: "note" }, zone, micro), el("div", { classe: "socle" }), aide, valider);
    dire(...etatSaisie);
    return bloc;
  }
  const tuile = (id, action = () => ouvrir(id)) => bouton([dessinerIcone(iconeDe(id)), el("span", {}, nomDe(id))], action, { classe: "tuile", "data-bloc": id });
  function widget(id) {
    const tete = el("div", { classe: "entete" }, el("h2", {}, nomDe(id)));
    if (id === "univers") {
      const liste = ordonner(univers().map((u) => ({ id: "u:" + u.id })), blocs.find((b) => b.id === id).ordre || []); // ordre choisi sur cet appareil
      return el("section", { classe: "bloc", "data-bloc": id }, tete, liste.length ? el("div", { classe: "tuiles" }, liste.map((u) => tuile(u.id))) : el("p", { classe: "doux" }, "Aucun univers. Ajoutes-en un depuis Liens."));
    }
    const corps = el("div", { classe: "corps", "data-corps": id });
    tete.append(bouton("Ouvrir", () => ouvrir(id), { "aria-label": "Ouvrir " + nomDe(id) }));
    remplir(id, corps);
    return el("section", { classe: "bloc garni", "data-bloc": id }, tete, corps);
  }

  function dessinerAccueil() {
    dictee?.abandonner(); dictee = null;
    const zone = [];
    for (const { id, taille } of visibles()) zone.push(id === "saisie" ? saisie() : taille === "tuile" ? tuile(id) : widget(id));
    zone.push(bouton("Personnaliser l'accueil", () => aller("reglage"), { classe: "bloc personnaliser" }));
    $("accueilBlocs").className = "tuiles"; $("accueilBlocs").replaceChildren(...zone);
    for (const id of new Set([...enWidget(), ...lusPourMoment()])) if (LECTURES[id]) charger(id);
    dessinerMoment();
  }

  // --- Personnaliser ---

  function dessinerReglage(focus = "") {
    dictee?.abandonner(); dictee = null;
    const liste = visibles();
    const changer = (nouveaux, retour) => { garder(nouveaux); dessinerReglage(retour); };
    const geste = (cle, nom, dessin, action, classe) => bouton(dessinerIcone(dessin), action, { "aria-label": nom, "data-geste": cle, classe });
    // Les blocs cachés (univers supprimés) sont oubliés dès qu'on change l'ordre.
    const rangs = liste.map(({ id, taille }, i) => el("div", { classe: "rang reglage" }, dessinerIcone(iconeDe(id)),
      el("span", {}, nomDe(id), reglable(id) && el("span", { classe: "tailles", role: "group", "aria-label": "Taille de " + nomDe(id) },
        [["tuile", "Icône"], ["widget", "Widget"]].map(([t, nom]) => bouton(nom, () => changer(changerTaille(liste, id, t), id + t), { "aria-pressed": String(t === taille), "data-geste": id + t })))),
      i > 0 && geste(id + "haut", "Monter " + nomDe(id), "haut", () => changer(deplacer(liste, id, -1), id + "haut")),
      i < liste.length - 1 && geste(id + "bas", "Descendre " + nomDe(id), "bas", () => changer(deplacer(liste, id, 1), id + "bas")),
      geste(id + "retirer", "Retirer " + nomDe(id), "moins", () => changer(retirer(liste, id)))));
    const libres = [...absents(liste), ...univers().map((u) => "u:" + u.id).filter((id) => !liste.some((b) => b.id === id))];
    $("accueilBlocs").className = "";
    $("accueilBlocs").replaceChildren(...[
      el("div", { classe: "entete" }, el("h2", {}, "Personnaliser l'accueil"), bouton("Terminé", () => aller("accueil"))),
      el("p", { classe: "conseil" }, "Sur l'accueil, reste appuyé sur une icône ou un titre pour le déplacer. Une icône ouvre le module. Un widget montre aussi son contenu. Le réglage vaut pour cet appareil."),
      el("div", { classe: "rang reglage" }, dessinerIcone("⭐"), el("span", {}, "En ce moment", el("small", { classe: "conseil" }, "Trajet proche, soldes et notes à classer, en haut de l'accueil."),
        el("span", { classe: "tailles", role: "group", "aria-label": "Ligne En ce moment" },
          [[true, "Affichée"], [false, "Masquée"]].map(([oui, nom]) => bouton(nom, () => { garderMoment(oui); dessinerReglage("moment" + oui); }, { "aria-pressed": String(oui === moment), "data-geste": "moment" + oui }))))),
      ...rangs,
      libres.length && el("h2", { classe: "titreAjout" }, "Ajouter"),
      libres.length && el("div", { classe: "choix" }, libres.map((id) => bouton([dessinerIcone(iconeDe(id)), nomDe(id)], () => changer(ajouter(liste, id)), { "aria-label": "Ajouter " + nomDe(id) }))),
      bouton("Revenir à l'accueil de départ", () => { garderMoment(true); changer(lireReglage(null)); }, { classe: "depart" }),
    ].filter(Boolean));
    const retrouver = focus && ($("accueilBlocs").querySelector(`[data-geste="${CSS.escape(focus)}"]`) || $("accueilBlocs").querySelector(`[data-geste="${CSS.escape(focus.replace(/haut$|bas$/, (x) => (x === "haut" ? "bas" : "haut")))}"]`));
    if (retrouver) retrouver.focus();
  }

  // Appui long sur l'accueil. L'écran est déjà dans le bon ordre : il suffit de le garder.
  installerGlisser($("accueilBlocs"), (zone, ids) => {
    if (zone === $("accueilBlocs")) garder(ordonner(blocs, ids));
    else garder(blocs.map((b) => (b.id === "univers" ? { ...b, ordre: ids } : b)));
  });

  return {
    afficher(etape) {
      const visible = etape === "accueil" || etape === "reglage";
      $("accueil").hidden = !visible; surAccueil = etape === "accueil";
      if (!visible) { dictee?.abandonner(); return; }
      if (surAccueil) dessinerAccueil(); else { dessinerMoment(); dessinerReglage(); }
      scrollTo(0, 0);
    },
    perimer(id) { donnees.delete(id); },
  };
}
