# Bibliothèque 0.4.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter à La Gare un onglet Bibliothèque pour retrouver, revoir et annoter les fiches de Sources.

**Architecture:** Le serveur livre les fiches par paquets de 100, la page les garde en mémoire et fait tri, recherche et comptes avec des fonctions pures. Les notes sont ajoutées à la fin de la fiche, avec une copie dans la colonne « Notes ».

**Tech Stack:** JavaScript sans dépendance, Cloudflare Workers, API Notion 2026-12-01, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-24-bibliotheque-design.md`

## Global Constraints
- Aucune dépendance ajoutée. Aucune clé dans `public/`. Textes en français, tutoiement.
- Chaque liste Notion passe par `cheminListe(base, colonnes)`.
- Couleurs uniquement par les variables CSS des 6 jeux. Cibles tactiles de 44 px minimum.
- Aucune route ne supprime une fiche ni ne modifie un bloc existant.
- Contenu Notion affiché avec `textContent`, jamais `innerHTML`.
- Pas de mise en ligne sans relecture par une autre IA, puis accord de David.

## Review Focus
1. Ancienne fiche avec « Veille clip » seul : visible dans Création vidéo (tâche 1).
2. Identifiant d'une page hors de Sources : refus 404, rien n'est lu ni écrit (tâche 3).
3. Colonne « Notes » absente : la note est gardée dans la fiche, la Bibliothèque s'ouvre (tâches 2 et 3).
4. Notion coupe pendant l'ajout d'une note : le texte reste à l'écran et le message invite à vérifier la fiche avant de renvoyer (tâches 3 et 5).
5. Lecteur YouTube refusé (erreur 153) ou vidéo non intégrable : `referrerpolicy` posé et bouton « Ouvrir sur YouTube » toujours visible (tâche 5).

---

### Task 1: Classement et recherche

**Files:** Create `public/classement.js` · Test `test/classement.test.js`

**Interfaces:**
- Consumes: `cleNom(nom)` de `public/partage.js` ; univers `{id, nom, icone, branches, playlist}`
- Produces, avec Fiche = `{id, titre, lien, notion, plateforme, video, chaine, resume, notes, domaines, playlists, intentions, ajout}` :
  - `SANS = "sans"` ; `GENERAL = ""`
  - `branchesDe(fiche, univers): string[] | null` : `null` si elle n'y est pas, `[GENERAL]` si seul l'univers est posé
  - `fichesDe(fiches, listeUnivers, id): Fiche[]` ; `id === SANS` : celles qui n'ont aucun univers
  - `stations(fiches, univers): {nom, fiches}[]` : ordre de `univers.branches`, puis Général s'il n'est pas vide
  - `chercher(fiches, texte): Fiche[]` : chaque mot doit être présent, sans accents ni majuscules

- [ ] **Step 1: Tests en échec**
```js
const CV = { id: "v", nom: "Création vidéo", branches: ["Veille clip", "Montage"], playlist: false };
const PL = { id: "p", nom: "Playlist", branches: ["House"], playlist: true };
const f = (o) => ({ titre: "", chaine: "", resume: "", notes: "", domaines: [], playlists: [], ...o });
test("ancienne fiche : la sous-branche suffit", () => {
  assert.deepEqual(branchesDe(f({ domaines: ["Veille clip"] }), CV), ["Veille clip"]);
  assert.deepEqual(branchesDe(f({ domaines: ["Création vidéo"] }), CV), [GENERAL]);
  assert.equal(branchesDe(f({ domaines: ["Autre"] }), CV), null);
});
test("playlist : lue dans sa colonne, pas dans Domaine", () => {
  assert.deepEqual(branchesDe(f({ playlists: ["House"] }), PL), ["House"]);
  assert.equal(branchesDe(f({ domaines: ["House"] }), PL), null);
});
test("aucune fiche ne disparaît", () => {
  const toutes = [f({ domaines: ["Autre"] }), f({}), f({ domaines: ["Montage"] })];
  assert.equal(fichesDe(toutes, [CV, PL], SANS).length, 2);
  assert.equal(fichesDe(toutes, [CV, PL], "v").length, 1);
});
test("stations dans l'ordre, vides comprises, Général à la fin", () => {
  const s = stations([f({ domaines: ["Création vidéo"] }), f({ domaines: ["Montage"] })], CV);
  assert.deepEqual(s.map((x) => [x.nom, x.fiches.length]), [["Veille clip", 0], ["Montage", 1], [GENERAL, 1]]);
});
test("recherche : accents, plusieurs mots, notes et résumé", () => {
  const l = [f({ titre: "Synthé libre", notes: "à garder" }), f({ resume: "Compression" })];
  assert.equal(chercher(l, "SYNTHE garder").length, 1);
  assert.equal(chercher(l, "compression").length, 1);
  assert.equal(chercher(l, "  ").length, 2);
});
```
- [ ] **Step 2:** `npm test` : échec, module introuvable
- [ ] **Step 3:** Écrire `public/classement.js`
- [ ] **Step 4:** `npm test` : tout passe
- [ ] **Step 5:** Commit « Classement et recherche de la Bibliothèque »

### Task 2: Livrer les fiches par paquets

**Files:** Create `src/bibliotheque.js` · Modify `src/worker.js` (route) · Test `test/worker.test.js` (étendre le faux Notion : requête sans filtre, `start_cursor`)

**Interfaces:**
- Produces: `creerBibliotheque({ notion, Refus })` → `{ lister(env, suite) }` ; `GET /api/bibliotheque?suite=<curseur>` → `{ fiches: Fiche[], suite: string | null }`

- [ ] **Step 1: Tests en échec :** sans connexion 401 ; 100 fiches par paquet et tri `{ timestamp: "created_time", direction: "descending" }` ; deux paquets enchaînés sans doublon ; fiche « Écarté » absente ; `video` vide si la plateforme n'est pas YouTube, retrouvé par `identifier(lien)` si « ID source » est vide ; `ajout` = `created_time` ; colonne « Notes » absente : 200 et `notes: ""` ; colonne « Domaine » absente : 502 ; curseur qui n'est pas un UUID : 400 sans appel à Notion
- [ ] **Step 2:** `npm test` : échec 404
- [ ] **Step 3:** Écrire `lister` et la route. Colonnes : Titre, URL, Statut, Plateforme, ID source, Chaîne / auteur, Résumé, Domaine, Étiquettes, Playlist, Notes. Si Notion refuse la requête à cause de « Notes », la refaire sans elle.
- [ ] **Step 4:** `npm test` : tout passe
- [ ] **Step 5:** Commit « Fiches livrées par paquets »

### Task 3: Lire et ajouter des notes

**Files:** Modify `src/bibliotheque.js`, `src/worker.js` (routes, et copie de la note du partage dans « Notes ») · Test `test/worker.test.js`

**Interfaces:**
- Produces: `GET /api/notes?id=` → `{ notes: {qui, date, texte}[] }` ; `POST /api/notes {id, texte}` → 201 `{ note, copie: boolean }`
- Format dans la fiche : `heading_3` « 📝 Note de David (24/12/2026 03:30) », puis des `paragraph`. Lecture : `/^📝 Note de (.+?) \((.+)\)$/`, texte jusqu'au titre suivant. Une IA signe de la même façon.

- [ ] **Step 1: Tests en échec :** note du partage relue avec `qui: "David"`, `date: "au partage"` ; note de 2 500 caractères relue entière ; note de « Gemini » relue ; fiche de plus de 100 blocs lue jusqu'au bout ; l'ajout fait un seul `PATCH /blocks/<id>/children`, sans toucher aux blocs existants ; heure de Paris ; page hors de Sources ou à la corbeille : 404 et aucun PATCH ; texte vide ou de plus de 10 000 caractères : 400 ; colonne « Notes » en panne : 201 avec `copie: false` ; `POST /api/sources` avec note remplit « Notes »
- [ ] **Step 2:** `npm test` : échec
- [ ] **Step 3:** Écrire `lireNotes(env, id)` et `ajouterNote(env, corps)`. Corps de la fiche d'abord, copie ensuite, limitée aux 20 000 derniers caractères. Sur 504 pendant l'ajout : « Notion n'a pas confirmé. Ouvre la fiche pour vérifier avant de renvoyer. »
- [ ] **Step 4:** `npm test` : tout passe
- [ ] **Step 5:** Commit « Notes datées et signées »

### Task 4: Onglets, vue Liste et vue Branche

**Files:** Create `public/bibliotheque.js`, `public/dictee.js` (dictée sortie de `app.js`), `test/essai-local.js` (La Gare avec un faux Notion, port 8788) · Modify `public/index.html`, `public/app.js`, `public/style.css`

**Interfaces:**
- Consumes: tâches 1 et 2
- Produces: `creerBibliotheque({ $, api, dire, gererErreur })` → `{ ouvrir(), fermer(), perimer() }` ; `installerDictee({ bouton, champ, etat, dire })`

- [ ] **Step 1:** Sortir la dictée dans `dictee.js`. `npm test` et la dictée de Ranger marchent comme avant.
- [ ] **Step 2:** Onglets. La saisie en cours dans Ranger reste intacte. Historique avec la clé `vue`, car `gare` sert à Organiser. Onglets cachés dans Organiser et à la connexion. Un partage ouvre toujours Ranger.
- [ ] **Step 3:** Liste et Branche selon les maquettes. Premier paquet affiché dès son arrivée ; compte suivi de « + » tant qu'il en reste. Vue gardée dans `localStorage["gare-vue"]`, lecture et écriture protégées. `perimer()` après un envoi ou un changement dans Organiser.
- [ ] **Step 4:** Vérifier avec `node test/essai-local.js`, à 412 et 1280 px, dans les 6 jeux de couleurs : aucun débordement, recherche sans résultat, panne au 2e paquet (les fiches reçues restent et un bouton Réessayer apparaît).
- [ ] **Step 5:** Commit « Onglet Bibliothèque : liste et branche »

### Task 5: Revoir une vidéo

**Files:** Modify `public/bibliotheque.js`, `public/style.css`, `public/_headers` · Test `test/worker.test.js`

- [ ] **Step 1: Test en échec :** `_headers` contient `frame-src https://www.youtube-nocookie.com` et aucune autre origine de cadre
- [ ] **Step 2:** Lecteur `https://www.youtube-nocookie.com/embed/<video>`, `referrerpolicy="strict-origin-when-cross-origin"`, `allow="fullscreen; encrypted-media; picture-in-picture"`, créé seulement à l'appui sur la miniature, retiré en quittant. Format vertical pour les Shorts. « Ouvrir sur YouTube » toujours visible.
- [ ] **Step 3:** Précédente et Suivante suivent la liste affichée. Notes, dictée et Garder ; la saisie reste après un échec et une réponse tardive ne s'affiche pas sur une autre vidéo. Changer de vidéo avec une note non gardée : le brouillon est retenu pour cette vidéo.
- [ ] **Step 4:** Ordinateur (900 px et plus) : deux colonnes, première vidéo ouverte.
- [ ] **Step 5:** `npm test`, puis vérification locale comme en tâche 4. Commit « Revoir une vidéo et prendre des notes »

### Task 6: Livraison

- [ ] **Step 1:** Version 0.4.0 dans `package.json`, `package-lock.json`, `index.html` ; README (routes, colonne « Notes », règles)
- [ ] **Step 2:** `npm test` et `npm run verifier`
- [ ] **Step 3:** Relecture par Gemini, corrections
- [ ] **Step 4:** Accord de David, mise en ligne, essai réel sur le S24+ : lecture, note dictée, Short, 3 thèmes
