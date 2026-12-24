// Onglet Bibliothèque : parcourir en liste ou en branche, revoir une vidéo, ajouter des notes.
import { chercher, devinerMorceau, fichesDe, GENERAL, SANS, stations, universSans } from "./classement.js";
import { installerDictee } from "./dictee.js";
import { dessinerIcone } from "./icones.js";
import { adresseMiniature, estVertical } from "./partage.js";

const CLE = "gare-vue", VUES = ["Liste", "Branche"];

export function creerBibliotheque({ $, api, dire, gererErreur, lienNotion, univers }) {
  const page = document.querySelector("main"), large = matchMedia("(min-width: 900px)");
  let fiches = [], suite = "", etat = "vide", tour = 0, empreinte = ""; // etat : vide, charge, panne, complet
  let vue = "Liste", actif = null, branche = null, ouvertes = new Set(), hauteur = 0;
  let courante = null, contexte = [], choisie = false; // choisie : par David, et non ouverte d'office sur ordinateur
  const brouillons = new Map(), notes = new Map(), envois = new Set(), corrections = new Map(); // corrections : textes de notes en cours de modification
  let aSupprimer = null, notesOccupees = false, recherche = 0;
  try { if (VUES.includes(localStorage.getItem(CLE))) vue = localStorage.getItem(CLE); } catch { /* stockage indisponible */ }

  const el = (parent, type, texte, classe) => {
    const e = document.createElement(type);
    if (texte) e.textContent = texte;
    if (classe) e.className = classe;
    parent.append(e);
    return e;
  };
  const bouton = (parent, texte, action, presse) => {
    const b = el(parent, "button", texte);
    b.type = "button"; b.addEventListener("click", action);
    if (presse !== undefined) b.setAttribute("aria-pressed", String(presse));
    return b;
  };
  const enBiblio = () => page.classList.contains("en-biblio");
  const lire = (id) => fiches.find((f) => f.id === id);
  const compte = (n) => n + (etat === "complet" ? "" : "+");

  // --- Chargement ---

  // Les paquets arrivent l'un après l'autre ; ceux déjà reçus sont tout de suite utilisables.
  async function charger() {
    const numero = ++tour;
    etat = "charge"; $("bibEncore").hidden = true; dessiner();
    try {
      do {
        const r = await api("bibliotheque" + (suite ? "?suite=" + encodeURIComponent(suite) : ""));
        if (numero !== tour) return;
        const connues = new Set(fiches.map((f) => f.id));
        fiches.push(...r.fiches.filter((f) => !connues.has(f.id)));
        suite = r.suite || "";
        if (suite) dessiner();
      } while (suite);
      etat = "complet"; dessiner();
    } catch (e) {
      if (numero !== tour) return;
      etat = "panne"; dessiner(); gererErreur(e, "bibEtat"); $("bibEncore").hidden = false;
    }
  }
  function rafraichir() {
    const nouvelle = JSON.stringify(univers().map((u) => [u.nom, u.branches]));
    if (nouvelle !== empreinte) { empreinte = nouvelle; etat = "vide"; } // un renommage change aussi les fiches
    if (etat === "vide") { fiches = []; suite = ""; notes.clear(); charger(); }
    else if (etat === "panne") charger(); else dessiner();
  }

  // --- Parcourir ---

  function vignette(parent, f) {
    const v = el(parent, "span", "", "vignette");
    if (!f.video) { v.textContent = f.plateforme === "Autre" ? "Lien" : f.plateforme || "Lien"; return; }
    const i = el(v, "img");
    i.alt = ""; i.loading = "lazy"; i.src = adresseMiniature(f.video, "hqdefault");
    i.addEventListener("error", () => { v.textContent = "YouTube"; });
  }
  function carte(parent, f, liste, infos) {
    const b = bouton(parent, "", () => ouvrirVideo(f.id, liste.map((x) => x.id)));
    b.className = "carte"; b.dataset.fiche = f.id;
    vignette(b, f);
    const texte = el(b, "span"); el(texte, "b", f.titre); if (infos) el(texte, "small", infos);
  }
  const nomBranche = (nom) => nom || (actif === SANS ? "Sans classement" : "Général");

  function dessiner() {
    if (!enBiblio()) return;
    const liste = univers(), trouvees = chercher(fiches, $("bibCherche").value), cherche = Boolean($("bibCherche").value.trim());
    const tuiles = [...liste, { id: SANS, nom: "Sans univers", icone: "boite" }].map((u) => ({ u, siennes: fichesDe(trouvees, liste, u.id) }));
    // Au départ : le premier univers qui contient quelque chose.
    if (!tuiles.some((t) => t.u.id === actif)) actif = null;
    if (!actif && fiches.length) actif = tuiles.find((t) => t.siennes.length)?.u.id || null;

    $("bibVues").replaceChildren(); $("bibBranches").replaceChildren(); $("bibListe").replaceChildren();
    for (const nom of VUES) bouton($("bibVues"), nom, () => { vue = nom; try { localStorage.setItem(CLE, nom); } catch { /* choix perdu à la fermeture */ } dessiner(); }, nom === vue);

    const barre = $("bibUnivers"), position = barre.scrollLeft;
    barre.replaceChildren();
    for (const { u, siennes } of tuiles) {
      if (u.id === SANS && !siennes.length && actif !== SANS) continue;
      const b = bouton(barre, "", () => { actif = u.id; branche = null; ouvertes.clear(); dessiner(); }, u.id === actif);
      b.append(dessinerIcone(u.icone)); el(b, "span", `${u.nom} (${compte(siennes.length)})`);
    }
    barre.scrollLeft = position;

    const siennes = tuiles.find((t) => t.u.id === actif)?.siennes || [];
    const gares = actif ? stations(siennes, actif === SANS ? universSans(siennes) : liste.find((u) => u.id === actif)) : [];
    if (vue === "Liste") dessinerListe(siennes, gares); else dessinerBranche(gares, cherche);

    if (!siennes.length && etat === "complet") {
      const ailleurs = cherche ? tuiles.filter((t) => t.siennes.length) : [];
      dire("bibEtat", ailleurs.length ? "Rien dans cet univers. Trouvé dans :" : cherche ? "Aucune vidéo trouvée. Essaie un autre mot." : "Aucune vidéo ici pour l'instant.");
      const zone = ailleurs.length ? el($("bibListe"), "div", "", "choix") : null;
      for (const t of ailleurs) bouton(zone, `${t.u.nom} (${t.siennes.length})`, () => { actif = t.u.id; branche = null; dessiner(); });
      if (zone) $("bibListe").prepend(el($("bibListe"), "p", "Rien dans cet univers. Trouvé dans :"));
      if (zone) dire("bibEtat", "");
    } else dire("bibEtat", etat === "charge" ? "Chargement des vidéos…" : "");
    if (etat === "panne") $("bibEncore").hidden = false;

    if (large.matches && !lire(courante) && siennes.length) { choisie = false; montrerVideo(siennes[0].id, siennes.map((f) => f.id)); }
    else if (!choisie && siennes.some((f) => f.id === courante)) { contexte = siennes.map((f) => f.id); situer(); } // d'autres paquets sont arrivés
    marquer();
  }

  function dessinerListe(siennes, gares) {
    const pleines = gares.filter((g) => g.fiches.length);
    if (branche !== null && !gares.some((g) => g.nom === branche)) branche = null;
    if (pleines.length > 1 || branche !== null) {
      bouton($("bibBranches"), "Tout", () => { branche = null; dessiner(); }, branche === null);
      for (const g of gares) if (g.fiches.length || g.nom === branche) bouton($("bibBranches"), nomBranche(g.nom), () => { branche = g.nom; dessiner(); }, g.nom === branche);
    }
    const montrees = branche === null ? siennes : gares.find((g) => g.nom === branche).fiches;
    for (const f of montrees) {
      const rangs = gares.filter((g) => g.nom !== GENERAL && g.fiches.includes(f)).map((g) => g.nom);
      carte($("bibListe"), f, montrees, [...rangs, ...f.intentions].join(", "));
    }
  }

  function dessinerBranche(gares, cherche) {
    for (const g of gares) {
      if (cherche && !g.fiches.length) continue;
      const ouverte = cherche || ouvertes.has(g.nom), zone = el($("bibListe"), "div", "", "gare");
      const b = bouton(zone, "", () => { if (ouvertes.has(g.nom)) ouvertes.delete(g.nom); else ouvertes.add(g.nom); dessiner(); $("bibListe").querySelector(`[data-gare="${CSS.escape(g.nom)}"]`)?.focus(); });
      b.dataset.gare = g.nom; b.disabled = cherche; b.setAttribute("aria-expanded", String(ouverte));
      el(b, "i"); el(b, "em", nomBranche(g.nom)); el(b, "small", compte(g.fiches.length));
      if (!ouverte || !g.fiches.length) continue;
      const quais = el(zone, "div", "", "quais");
      for (const f of g.fiches) carte(quais, f, g.fiches);
    }
  }
  function marquer() {
    for (const b of $("bibListe").querySelectorAll(".carte")) if (b.dataset.fiche === courante) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  }

  // --- Revoir une vidéo ---

  function ouvrirVideo(id, liste) {
    choisie = true;
    montrerVideo(id, liste);
    if (large.matches) return;
    hauteur = scrollY;
    $("biblio").classList.add("lecture"); history.pushState({ vue: "video" }, ""); scrollTo(0, 0);
  }

  function montrerVideo(id, liste = contexte) {
    dictee.abandonner();
    const f = lire(id); if (!f) return;
    courante = id; contexte = liste;
    $("bibVideo").hidden = false;
    situer();
    $("bibTitre").textContent = f.titre;
    $("bibInfos").textContent = [f.chaine, ...f.domaines, ...f.playlists, ...f.intentions].filter(Boolean).join(", ");
    $("bibOuvrir").hidden = !f.lien; if (f.lien) $("bibOuvrir").href = f.lien; else $("bibOuvrir").removeAttribute("href");
    $("bibOuvrir").textContent = f.plateforme && f.plateforme !== "Autre" ? "Ouvrir sur " + f.plateforme : "Ouvrir le lien";
    lienNotion("bibFiche", f.notion);
    preparerLecteur(f);
    $("bibNote").value = brouillons.get(id) || ""; dire("bibDictee", "");
    $("bibGarder").disabled = envois.has(id);
    preparerMorceau(f);
    chargerNotes(id); marquer();
  }

  function situer() {
    const place = contexte.indexOf(courante);
    $("bibRang").textContent = `${place + 1} sur ${contexte.length}`;
    $("bibAvant").disabled = place <= 0; $("bibApres").disabled = place >= contexte.length - 1;
  }

  // Rien n'est demandé au lecteur YouTube avant l'appui sur la miniature.
  function preparerLecteur(f) {
    const zone = $("bibLecteur"), vertical = estVertical(f.lien);
    zone.replaceChildren(); zone.hidden = !f.video;
    if (!f.video) return;
    const b = bouton(zone, "", () => {
      arreterExtrait();
      const cadre = document.createElement("iframe");
      cadre.title = f.titre; cadre.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture"; cadre.allowFullscreen = true;
      cadre.referrerPolicy = "strict-origin-when-cross-origin"; // sans cela YouTube répond « erreur 153 »
      cadre.src = `https://www.youtube-nocookie.com/embed/${f.video}?autoplay=1&playsinline=1&rel=0`;
      cadre.className = vertical ? "vertical" : ""; zone.replaceChildren(cadre);
    });
    b.setAttribute("aria-label", "Lire la vidéo"); b.className = vertical ? "vertical" : "";
    const i = el(b, "img"); i.alt = ""; i.src = adresseMiniature(f.video, "hqdefault"); i.addEventListener("error", () => i.remove());
    b.append(dessinerIcone("lecture"));
  }
  const arreterLecture = () => { dictee.abandonner(); arreterExtrait(); if (lire(courante)) preparerLecteur(lire(courante)); };

  async function chargerNotes(id) {
    $("bibNotes").replaceChildren(); dire("bibNotesEtat", "");
    if (notes.has(id)) return dessinerNotes(id);
    dire("bibNotesEtat", "Lecture des notes…");
    try {
      const r = await api("notes?id=" + encodeURIComponent(id));
      if (!notes.has(id)) notes.set(id, r.notes);
      if (courante === id) dessinerNotes(id);
    } catch (e) { if (courante === id) gererErreur(e, "bibNotesEtat"); }
  }
  function dessinerNotes(id) {
    dire("bibNotesEtat", notes.get(id).length ? "" : "Pas encore de note.");
    $("bibNotes").replaceChildren();
    for (const n of notes.get(id)) {
      const bloc = el($("bibNotes"), "div", "", "avis"), tete = el(bloc, "div");
      el(tete, "strong", n.qui); el(tete, "span", n.date);
      if (corrections.has(n.id)) { champCorrection(bloc, id, n); continue; }
      el(bloc, "p", n.texte);
      if (n.qui !== "David" || !n.id) continue;
      const actions = el(bloc, "div", "", "actions"), agir = (texte, action, classe) => { const b = bouton(actions, texte, action); b.className = classe || ""; b.disabled = notesOccupees; };
      if (aSupprimer === n.id) {
        el(actions, "span", "Supprimer cette note ?");
        agir("Oui", () => changerNote(id, n, { supprimer: true }), "danger");
        agir("Non", () => { aSupprimer = null; dessinerNotes(id); });
      } else {
        agir("Modifier", () => { corrections.set(n.id, n.texte); dessinerNotes(id); $("bibNotes").querySelector("textarea")?.focus(); });
        agir("Supprimer", () => { aSupprimer = n.id; dessinerNotes(id); });
      }
    }
  }
  function champCorrection(bloc, id, n) {
    const zone = el(bloc, "textarea"), actions = el(bloc, "div", "", "actions");
    zone.value = corrections.get(n.id); zone.rows = 4; zone.maxLength = 10000; zone.setAttribute("aria-label", "Modifier la note"); zone.disabled = notesOccupees;
    zone.addEventListener("input", () => corrections.set(n.id, zone.value));
    bouton(actions, "Enregistrer", () => {
      const texte = zone.value.trim();
      if (!texte) dire("bibNotesEtat", "La note est vide. Pour l'enlever, choisis Annuler puis Supprimer.", false);
      else if (texte === n.texte) { corrections.delete(n.id); dessinerNotes(id); }
      else changerNote(id, n, { texte });
    }).disabled = notesOccupees;
    bouton(actions, "Annuler", () => { corrections.delete(n.id); dessinerNotes(id); }).disabled = notesOccupees;
  }
  async function changerNote(id, n, quoi) {
    if (notesOccupees) return;
    notesOccupees = true; dessinerNotes(id); dire("bibNotesEtat", "Enregistrement…");
    let fin = ["", true];
    try {
      const r = await api("notes/modifier", { id, note: n.id, avant: n.texte, ...quoi });
      notes.set(id, r.notes); corrections.delete(n.id); aSupprimer = null;
      fiches = fiches.map((f) => (f.id === id ? { ...f, notes: r.notes.map((x) => x.texte).join("\n\n") } : f));
      fin = [(quoi.supprimer ? "Note supprimée. Elle reste récupérable dans la corbeille ou l'historique de Notion." : "Note modifiée.") + (r.copie ? "" : " La recherche n'est pas à jour."), true];
    } catch (e) { fin = null; if (e.statut === 401 || courante === id) {
      // La fiche a pu changer malgré l'erreur : la relire avant de laisser recommencer.
      notesOccupees = false; aSupprimer = null;
      if (e.statut !== 401) { notes.delete(id); await chargerNotes(id); if (quoi.texte && notes.get(id)?.find((x) => x.id === n.id)?.texte.includes(quoi.texte)) corrections.delete(n.id); if (courante === id && notes.has(id)) dessinerNotes(id); }
      if (e.statut === 401 || courante === id) gererErreur(e, "bibNotesEtat");
    } else notes.delete(id); }
    notesOccupees = false;
    if (fin && courante === id) { dessinerNotes(id); dire("bibNotesEtat", ...fin); } else if (fin && courante && notes.has(courante)) dessinerNotes(courante);
  }

  // --- Morceau : artiste, titre et extraits écoutés sans quitter La Gare ---

  const estMusique = (f) => f.playlists.length > 0 || f.domaines.includes("Musique") || univers().some((u) => u.playlist && f.domaines.includes(u.nom));
  function arreterExtrait() {
    const a = $("bibExtrait"); a.pause(); a.removeAttribute("src"); a.load();
    for (const b of $("bibMorceaux").querySelectorAll("[data-ecoute]")) { b.replaceChildren(dessinerIcone("lecture")); b.setAttribute("aria-pressed", "false"); }
  }
  function preparerMorceau(f) {
    recherche++; arreterExtrait(); $("bibMorceaux").replaceChildren(); dire("bibMorceauEtat", "");
    $("bibMorceau").hidden = !estMusique(f); $("bibTrouver").disabled = false;
    const m = devinerMorceau(f.titre);
    $("bibDevine").textContent = m ? `Artiste : ${m.artiste}. Titre : ${m.titre}. Lu dans le titre de la vidéo, à vérifier.` : "Le titre de la vidéo ne donne pas l'artiste. Écris-le ici.";
    $("bibQuoi").value = m ? m.artiste + " " + m.titre : "";
  }
  async function trouverMorceau() {
    const q = $("bibQuoi").value.trim(), numero = ++recherche, id = courante;
    arreterExtrait(); $("bibMorceaux").replaceChildren();
    if (!q) { dire("bibMorceauEtat", "Écris d'abord un artiste et un titre.", false); return; }
    $("bibTrouver").disabled = true; dire("bibMorceauEtat", "Recherche sur Deezer…");
    try {
      const { morceaux, exact } = await api("morceaux?q=" + encodeURIComponent(q));
      if (numero !== recherche) return;
      dire("bibMorceauEtat", morceaux.length ? (exact ? "" : "Pas ce titre exact. Voici les plus proches. ") + "Extraits de 30 secondes, par Deezer, pour un usage privé." : "Pas d'extrait trouvé sur Deezer. Essaie avec l'artiste seul.");
      for (const m of morceaux) ligneMorceau(id, m);
    } catch (e) { if (numero === recherche || e.statut === 401) gererErreur(e, "bibMorceauEtat"); }
    finally { if (numero === recherche) $("bibTrouver").disabled = false; }
  }
  function ligneMorceau(id, m) {
    const rang = el($("bibMorceaux"), "div", "", "rang");
    const jouer = bouton(rang, "", () => {
      const a = $("bibExtrait"), enCours = jouer.getAttribute("aria-pressed") === "true";
      arreterExtrait(); if (enCours) return;
      if (lire(courante) && $("bibLecteur").querySelector("iframe")) preparerLecteur(lire(courante)); // un seul son à la fois
      a.src = m.extrait; jouer.replaceChildren(dessinerIcone("stop")); jouer.setAttribute("aria-pressed", "true");
      a.play().catch((e) => { if (e.name === "AbortError") return; arreterExtrait(); dire("bibMorceauEtat", "Extrait expiré ou indisponible. Appuie encore sur Écouter.", false); });
    }, false);
    jouer.dataset.ecoute = ""; jouer.setAttribute("aria-label", `Extrait de ${m.titre}, ${m.artiste}`); jouer.append(dessinerIcone("lecture"));
    const nom = el(rang, "span"); el(nom, "b", m.titre); el(nom, "small", [m.artiste, m.album].filter(Boolean).join(", "));
    const noter = bouton(rang, "Noter", async () => {
      noter.disabled = true;
      if (!(await enregistrerNote(id, `Morceau : ${m.artiste}, ${m.titre}` + (m.album ? ` (${m.album})` : ""), "bibMorceauEtat"))) noter.disabled = false;
    });
    noter.className = "mot"; noter.setAttribute("aria-label", `Garder ${m.titre} dans les notes`);
  }

  // La saisie reste attachée à sa vidéo, même si on en change pendant l'envoi.
  async function garder() {
    const id = courante, texte = $("bibNote").value.trim();
    if (!texte) { dire("bibDictee", "Écris ou dicte d'abord une note.", false); return; }
    if (envois.has(id)) return;
    dictee.abandonner(); brouillons.set(id, $("bibNote").value);
    if (await enregistrerNote(id, texte, "bibDictee") && (brouillons.get(id) || "").trim() === texte) { brouillons.delete(id); if (courante === id) $("bibNote").value = ""; }
  }
  async function enregistrerNote(id, texte, zone) {
    if (envois.has(id)) return false;
    envois.add(id); if (courante === id) $("bibGarder").disabled = true; dire(zone, "Enregistrement…");
    const ici = (t, ok) => { if (courante === id) dire(zone, t, ok); };
    try {
      const r = await api("notes", { id, texte });
      if (notes.has(id)) notes.get(id).push(r.note);
      // Nouvel objet : la recherche relit alors le texte de la fiche.
      fiches = fiches.map((f) => (f.id === id ? { ...f, notes: [f.notes, texte].filter(Boolean).join("\n\n") } : f));
      if (courante === id) { if (notes.has(id)) dessinerNotes(id); else chargerNotes(id); }
      ici(r.copie ? "Note gardée dans la fiche." : "Note gardée dans la fiche, mais la recherche ne la trouvera pas.", true);
      return true;
    } catch (e) { if (e.statut === 401 || courante === id) gererErreur(e, zone); return false; }
    finally { envois.delete(id); if (courante === id) $("bibGarder").disabled = false; }
  }

  // --- Onglets et bouton Retour du téléphone ---

  function afficher(etape) {
    const biblio = etape === "biblio" || etape === "video", avant = enBiblio();
    if (etape !== "video") arreterLecture();
    page.classList.toggle("en-biblio", biblio); $("biblio").hidden = !biblio;
    $("biblio").classList.toggle("lecture", etape === "video" && Boolean(lire(courante)));
    $("enseigne").textContent = biblio ? "Bibliothèque" : "La Gare";
    for (const [id, ici] of [["ongletRanger", !biblio], ["ongletBiblio", biblio]]) if (ici) $(id).setAttribute("aria-current", "page"); else $(id).removeAttribute("aria-current");
    if (biblio && !avant) rafraichir(); else if (biblio) dessiner();
    scrollTo(0, etape === "biblio" && avant ? hauteur : 0);
  }
  addEventListener("popstate", (e) => { if (enBiblio() || e.state?.vue) afficher(e.state?.vue); });
  $("ongletBiblio").addEventListener("click", () => {
    if (!enBiblio()) { hauteur = 0; history.pushState({ vue: "biblio" }, ""); afficher("biblio"); }
    else if (history.state?.vue === "video") history.back();
  });
  $("ongletRanger").addEventListener("click", () => { if (enBiblio()) history.go(history.state?.vue === "video" ? -2 : -1); });
  $("bibRetour").addEventListener("click", () => history.back());

  const dictee = installerDictee({ bouton: $("bibMicro"), champ: $("bibNote"), dire: (t, ok) => dire("bibDictee", t, ok) });
  $("bibNote").addEventListener("input", () => { if ($("bibNote").value) brouillons.set(courante, $("bibNote").value); else brouillons.delete(courante); });
  $("bibCherche").addEventListener("input", dessiner);
  $("bibCherche").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); }); // referme le clavier
  $("bibEncore").addEventListener("click", charger);
  $("bibGarder").addEventListener("click", garder);
  $("bibTrouver").addEventListener("click", trouverMorceau);
  $("bibQuoi").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.target.blur(); trouverMorceau(); } });
  $("bibExtrait").addEventListener("ended", arreterExtrait);
  const aller = (pas) => { const id = contexte[contexte.indexOf(courante) + pas]; if (id) montrerVideo(id); };
  $("bibAvant").addEventListener("click", () => aller(-1)); $("bibApres").addEventListener("click", () => aller(1));
  large.addEventListener("change", dessiner);

  return {
    perimer() { tour++; etat = "vide"; }, // une fiche vient d'être ajoutée
    reprendre() { if (enBiblio()) { rafraichir(); if (courante && !notes.has(courante)) chargerNotes(courante); } }, // après avoir redonné le code
  };
}
