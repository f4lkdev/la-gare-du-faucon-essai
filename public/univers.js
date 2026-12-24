// Barre des univers, sous-branches et mode Organiser.
import { cleNom } from "./partage.js";
import { ICONES, MODELES } from "./modeles.js";
import { dessinerIcone, NOMS } from "./icones.js";

const GENERAL = ""; // l'univers seul, sans sous-branche

export function creerUnivers({ $, api, dire, gererErreur }) {
  let liste = [], actif = null, mode = "choix", aSupprimer = null, icone = ICONES[0], occupe = false, ajout = false;
  const choisis = new Map(); // identifiant de l'univers -> sous-branches choisies

  const el = (parent, type, texte, classe) => {
    const e = document.createElement(type);
    if (texte) e.textContent = texte;
    if (classe) e.className = classe;
    parent.append(e);
    return e;
  };
  const bouton = (parent, texte, action, { classe, nom, presse, dessin } = {}) => {
    const b = el(parent, "button", "", classe);
    if (dessin) b.append(dessinerIcone(dessin));
    b.append(texte);
    b.type = "button"; b.disabled = occupe;
    if (nom) b.setAttribute("aria-label", nom);
    if (presse !== undefined) b.setAttribute("aria-pressed", String(presse));
    b.addEventListener("click", action);
    return b;
  };
  function champ(parent, { nom, valeur = "", libelle, action }) {
    const ligne = el(parent, "div", "", "ajout"), i = el(ligne, "input");
    i.type = "text"; i.maxLength = 60; i.value = valeur; i.placeholder = nom; i.disabled = occupe;
    i.setAttribute("aria-label", nom);
    const valider = () => { const v = i.value.trim(); if (v) action(v); else dire("aide", "Écris d'abord un nom.", false); };
    i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); valider(); } });
    bouton(ligne, libelle, valider);
    return ligne;
  }
  const univers = () => liste.find((u) => u.id === actif);
  const enGestion = () => mode === "liste" || mode === "modif";
  let actifAvant = null; // univers ouvert avant d'entrer dans Organiser
  function aller(nouveau) {
    const avant = enGestion();
    if (!avant) actifAvant = actif;
    mode = nouveau; aSupprimer = null; ajout = false;
    if (avant && !enGestion()) actif = lire(actifAvant) ? actifAvant : null; // organiser un univers ne le sélectionne pas
    dire("aide", ""); dessiner();
    if (avant || enGestion()) scrollTo(0, 0);
  }
  // Organiser est un écran à part : le bouton Retour du téléphone fonctionne aussi.
  const ouvrir = (nouveau) => { history.pushState({ gare: nouveau }, ""); aller(nouveau); };
  let ensuite = null; // écran demandé en quittant Organiser, au lieu du choix habituel
  const quitterVers = (nouveau) => { if (ensuite) return; ensuite = nouveau; history.back(); }; // un double appui ne recule qu'une fois
  addEventListener("popstate", (e) => { const cible = ensuite || e.state?.gare || "choix"; ensuite = null; if (enGestion() || cible !== "choix") aller(cible); });

  function basculer(u, branche, oui) {
    const s = choisis.get(u.id) || new Set();
    if (oui ?? !s.has(branche)) {
      // « Général » et les sous-branches s'excluent.
      if (branche === GENERAL) s.clear(); else s.delete(GENERAL);
      s.add(branche);
    } else s.delete(branche);
    if (s.size) choisis.set(u.id, s); else choisis.delete(u.id);
  }

  // Rien de choisi : l'univers ouvert à l'écran est pris, dans « Général ».
  const retenus = () => (choisis.size || mode !== "choix" || !univers() ? choisis : new Map([[actif, new Set([GENERAL])]]));

  // Redessine sans perdre ce qui est en train d'être écrit.
  function redessiner() {
    const saisies = new Map([...$("panneau").querySelectorAll("input")].map((i) => [i.getAttribute("aria-label"), i.value]));
    dessiner();
    for (const i of $("panneau").querySelectorAll("input")) if (saisies.has(i.getAttribute("aria-label"))) i.value = saisies.get(i.getAttribute("aria-label"));
  }

  // Une seule modification à la fois. En cas d'échec, la saisie et le dernier état connu restent à l'écran.
  async function modifier(action, reussite) {
    if (occupe) return;
    occupe = true; dire("aide", "Enregistrement…"); redessiner();
    let message = "", ok = true;
    try { message = (await action()) || reussite || ""; }
    catch (e) { ok = false; message = null; gererErreur(e, "aide"); }
    occupe = false; if (ok) dessiner(); else redessiner();
    if (message !== null) dire("aide", message, message ? ok : undefined);
  }
  const envoyer = (action, corps) => api("univers/modifier", { action, ...corps });
  const lire = (id) => liste.find((u) => u.id === id);

  // Annuler : chaque changement réussi garde de quoi revenir en arrière. On défait toujours le plus récent d'abord.
  const pile = [];
  const retenir = (texte, defaire) => pile.push({ texte, defaire });
  const annuler = () => modifier(async () => {
    const { texte, defaire } = pile.at(-1);
    try { await defaire(); }
    catch (e) { if ([400, 404, 409].includes(e.statut)) pile.pop(); throw e; } // devenu impossible : ne pas bloquer les suivants
    pile.pop(); nettoyer();
    return "Annulé : " + texte + ".";
  });
  // Garde seulement les choix encore valables.
  function nettoyer() {
    for (const [id, s] of [...choisis]) {
      const u = lire(id);
      for (const b of [...s]) if (!u || (b !== GENERAL && !u.branches.includes(b))) s.delete(b);
      if (!s.size) choisis.delete(id);
    }
    if (!univers()) actif = null; // aucun univers ouvert d'office : rien ne part au mauvais endroit
  }
  const remplacer = (u) => { liste = liste.map((x) => (x.id === u.id ? u : x)); };

  const creer = (modele) => modifier(async () => {
    const { univers: u } = await api("univers", modele);
    liste.push(u); actif = u.id; mode = "choix";
    retenir(`création de « ${u.nom} »`, () => supprimer(u.id));
    const absentes = modele.branches.length - u.branches.length;
    return `« ${u.nom} » est créé.` + (absentes ? ` ${absentes} sous-branche(s) existaient déjà ailleurs.` : "");
  }).then(() => { $("barre").scrollLeft = $("barre").scrollWidth; });

  async function supprimer(id) {
    await envoyer("supprimer", { id });
    liste = liste.filter((x) => x.id !== id); choisis.delete(id);
    if (actif === id) actif = null;
  }
  async function ajouterBranche(id, nom) {
    const { univers: u } = await envoyer("ajouter-branche", { id, nom }), b = u.branches.at(-1);
    remplacer(u);
    retenir(`ajout de « ${b} »`, async () => remplacer((await envoyer("retirer-branche", { id, branche: b })).univers));
    return b;
  }
  async function renommerBranche(id, ancien, nom) {
    const place = lire(id).branches.indexOf(ancien), n = await renommer({ action: "renommer-branche", id, branche: ancien, nom });
    const u = lire(id), nouveau = u.branches[place];
    if (choisis.get(id)?.has(ancien)) { basculer(u, ancien, false); basculer(u, nouveau, true); }
    return { n, nouveau };
  }

  // Le serveur avance par lots : on redemande jusqu'à la dernière fiche.
  // Notion occupé ou réseau coupé : trois nouveaux essais. Reprendre est sans danger, les fiches déjà faites sont ignorées.
  async function renommer(corps) {
    let total = 0, echecs = 0;
    for (let tour = 0; tour < 60; tour++) {
      let r;
      try { r = await api("univers/modifier", corps); }
      catch (e) {
        if (![0, 502, 503, 504].includes(e.statut)) throw e;
        if (++echecs > 3) { e.message = "Renommage interrompu : une partie des fiches a peut-être déjà le nouveau nom. Garde le même nom et appuie encore sur Renommer pour finir."; throw e; }
        dire("aide", `Notion ne répond pas, nouvel essai (${echecs}/3)…`);
        await new Promise((fini) => setTimeout(fini, 2000 * echecs));
        continue;
      }
      total += r.faites;
      if (!r.reste) { remplacer(r.univers); return { total, coupure: echecs > 0 }; }
      dire("aide", `Mise à jour des fiches… (${total})`);
    }
    throw new Error("Le renommage n'est pas terminé. Appuie encore sur Renommer pour continuer.");
  }
  // Après une coupure, les fiches faites juste avant ne sont pas comptées : on le dit.
  const compteRendu = ({ total, coupure }) => "Renommé." + (total ? ` ${coupure ? "Au moins " : ""}${total} fiche(s) mise(s) à jour.` : "");

  function dessinerBarre() {
    const barre = $("barre"), position = barre.scrollLeft;
    barre.textContent = ""; barre.hidden = enGestion();
    for (const u of liste) {
      const n = choisis.get(u.id)?.size || 0;
      const b = bouton(barre, "", () => {
        actif = mode === "choix" && u.id === actif ? null : u.id; // un second appui referme l'univers
        dire("resultat", ""); aller("choix");
      }, { presse: mode === "choix" && u.id === actif, classe: n ? "garni" : "", dessin: u.icone });
      el(b, "span", u.nom + (n ? ` (${n})` : ""));
    }
    barre.scrollLeft = position;
  }

  const panneaux = {
    choix(p) {
      const u = univers();
      if (!u) { if (!liste.length) el(p, "p", "Appuie sur Nouveau pour créer ton premier univers."); return; }
      const pris = retenus().get(u.id);
      const choix = (zone, b, texte, classe) => bouton(zone, texte, () => { basculer(u, b); dire("resultat", ""); dessiner(); }, { presse: Boolean(pris?.has(b)), classe });
      if (!pris) el(p, "p", "Pour ajouter aussi cet univers, choisis Général ou une sous-branche.", "conseil");
      const zone = el(p, "div", "", "choix");
      zone.setAttribute("role", "group"); zone.setAttribute("aria-label", "Sous-branches de " + u.nom);
      choix(zone, GENERAL, "Général");
      for (const b of u.branches) choix(zone, b, b);
      if (!ajout) {
        bouton(zone, "+ Ajouter", () => { ajout = true; dessiner(); $("panneau").querySelector("input").focus(); }, { classe: "defaut", nom: "Ajouter une sous-branche" });
        return;
      }
      champ(p, {
        nom: "Ajouter une sous-branche…", libelle: "Ajouter",
        action: (nom) => {
          const deja = u.branches.find((b) => cleNom(b) === cleNom(nom));
          if (deja) { ajout = false; basculer(u, deja, true); dessiner(); dire("aide", `« ${deja} » existe déjà : elle est sélectionnée.`, true); return; }
          modifier(async () => { basculer(lire(u.id), await ajouterBranche(u.id, nom), true); ajout = false; }, "Sous-branche ajoutée et sélectionnée.");
        },
      });
    },
    nouveau(p) {
      const pris = new Set(liste.map((u) => cleNom(u.nom))), libres = MODELES.filter((m) => !pris.has(cleNom(m.nom)));
      if (libres.length) {
        el(p, "h3", "Partir d'un modèle");
        const zone = el(p, "div", "", "choix");
        for (const m of libres) bouton(zone, m.nom, () => creer(m), { dessin: m.icone });
      }
      el(p, "h3", "Ou créer le tien");
      const zone = el(p, "div", "", "choix icones");
      for (const i of ICONES) bouton(zone, "", () => { icone = i; redessiner(); }, { presse: i === icone, nom: "Icône " + NOMS[i], dessin: i });
      champ(p, { nom: "Nom de l'univers", libelle: "Créer", action: (nom) => creer({ nom, icone, branches: [] }) });
    },
    liste(p) {
      el(p, "p", "Chaque changement est enregistré tout de suite.", "conseil");
      bouton(p, "Nouvel univers", () => quitterVers("nouveau"), { classe: "nouvel", dessin: "plus" });
      liste.forEach((u, i) => {
        const rang = el(p, "div", "", "rang");
        if (aSupprimer === u.id) {
          el(rang, "span", `Supprimer « ${u.nom} » ? Tes fiches restent.`);
          bouton(rang, "Oui", () => modifier(async () => {
            await supprimer(u.id); aSupprimer = null;
            retenir(`suppression de « ${u.nom} »`, async () => { liste.splice(i, 0, (await envoyer("restaurer", { id: u.id })).univers); });
          }, "Univers supprimé. Il reste dans la corbeille de Notion."), { classe: "mot danger" });
          bouton(rang, "Non", () => aller("liste"), { classe: "mot" });
          return;
        }
        rang.append(dessinerIcone(u.icone)); el(rang, "span", u.nom);
        const deplacer = (pas) => modifier(async () => {
          const avant = liste, ordre = [...liste]; [ordre[i], ordre[i + pas]] = [ordre[i + pas], ordre[i]];
          const ranger = async (l) => { const ids = l.map((x) => x.id); await envoyer("ordonner", { ids }); liste = ids.map(lire); };
          await ranger(ordre);
          retenir(`déplacement de « ${u.nom} »`, () => ranger(avant));
        });
        if (i > 0) bouton(rang, "", () => deplacer(-1), { nom: "Monter " + u.nom, dessin: "haut" });
        if (i < liste.length - 1) bouton(rang, "", () => deplacer(1), { nom: "Descendre " + u.nom, dessin: "bas" });
        bouton(rang, "", () => { actif = u.id; ouvrir("modif"); }, { nom: "Modifier " + u.nom, dessin: "crayon" });
        bouton(rang, "", () => { aSupprimer = u.id; dessiner(); }, { nom: "Supprimer " + u.nom, dessin: "corbeille" });
      });
    },
    modif(p) {
      const u = univers();
      if (!u) return aller("liste");
      el(p, "h3", "Nom de l'univers");
      champ(p, { nom: "Nom de l'univers", valeur: u.nom, libelle: "Renommer", action: (nom) => modifier(async () => {
        const n = await renommer({ action: "renommer", id: u.id, nom });
        retenir(`« ${u.nom} » renommé en « ${lire(u.id).nom} »`, () => renommer({ action: "renommer", id: u.id, nom: u.nom }));
        return compteRendu(n);
      }) });
      el(p, "h3", "Icône");
      const zone = el(p, "div", "", "choix icones");
      for (const i of ICONES) bouton(zone, "", () => modifier(async () => {
        const mettre = async (icone) => remplacer((await envoyer("icone", { id: u.id, icone })).univers);
        await mettre(i); retenir(`icône de « ${u.nom} »`, () => mettre(u.icone));
      }, "Icône changée."), { presse: i === u.icone, nom: "Icône " + NOMS[i], dessin: i });
      el(p, "h3", "Sous-branches");
      for (const b of u.branches) {
        const ligne = champ(p, {
          nom: "Sous-branche " + b, valeur: b, libelle: "Renommer",
          action: (nom) => modifier(async () => {
            const { n, nouveau } = await renommerBranche(u.id, b, nom);
            retenir(`« ${b} » renommé en « ${nouveau} »`, () => renommerBranche(u.id, nouveau, b));
            return compteRendu(n);
          }),
        });
        bouton(ligne, "", () => modifier(async () => {
          const position = u.branches.indexOf(b);
          remplacer((await envoyer("retirer-branche", { id: u.id, branche: b })).univers); basculer(u, b, false);
          retenir(`retrait de « ${b} »`, async () => remplacer((await envoyer("ajouter-branche", { id: u.id, nom: b, position })).univers));
        }, "Sous-branche retirée. Tes fiches restent."), { classe: "petit", nom: "Retirer " + b, dessin: "corbeille" });
      }
      champ(p, { nom: "Ajouter une sous-branche…", libelle: "Ajouter", action: (nom) => modifier(async () => `« ${await ajouterBranche(u.id, nom)} » est ajoutée.`) });
    },
  };

  const resume = () => liste.filter((u) => retenus().has(u.id)).map((u) => u.nom + " › " + [...retenus().get(u.id)].map((b) => b || "Général").join(", ")).join(" ; ");

  function dessiner() {
    const gestion = enGestion();
    $("formSource").classList.toggle("gestion", gestion);
    $("titreUnivers").textContent = !gestion ? "Univers" : mode === "liste" ? "Organiser les univers" : "Modifier l'univers";
    $("organiser").textContent = gestion ? "← Retour" : "Organiser"; $("organiser").disabled = occupe;
    $("nouvelUnivers").hidden = gestion; $("nouvelUnivers").disabled = occupe;
    $("nouvelUnivers").setAttribute("aria-pressed", String(mode === "nouveau"));
    $("annuler").hidden = !pile.length; $("annuler").disabled = occupe;
    $("annuler").textContent = pile.length ? "↶ Annuler : " + pile.at(-1).texte : "";
    dessinerBarre();
    $("panneau").textContent = ""; panneaux[mode]($("panneau"));
    dire("selection", resume() ? "Rangé dans : " + resume() : "Choisis un univers si tu veux. Sinon, la vidéo ira dans Sources sans classement.");
  }
  $("annuler").addEventListener("click", annuler);
  $("nouvelUnivers").addEventListener("click", () => aller(mode === "nouveau" && liste.length ? "choix" : "nouveau"));
  $("organiser").addEventListener("click", () => (enGestion() ? history.back() : ouvrir("liste")));

  return {
    charger(nouvelle) {
      liste = nouvelle; pile.length = 0; nettoyer();
      if (!liste.length) mode = "nouveau";
      dessiner();
    },
    choix: () => [...retenus()].map(([id, s]) => ({ id, branches: [...s].filter((b) => b !== GENERAL) })),
    vider() { choisis.clear(); actif = null; mode = "choix"; ajout = false; dire("aide", ""); },
    resume,
    occupe: () => occupe,
    liste: () => liste,
  };
}
