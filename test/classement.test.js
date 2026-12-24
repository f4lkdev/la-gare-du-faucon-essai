import test from "node:test";
import assert from "node:assert/strict";
import { branchesDe, chercher, fichesDe, GENERAL, SANS, stations, universSans } from "../public/classement.js";

const CV = { id: "v", nom: "Création vidéo", branches: ["Veille clip", "Montage"], playlist: false };
const PL = { id: "p", nom: "Playlist", branches: ["House"], playlist: true };
const f = (o) => ({ titre: "", chaine: "", resume: "", notes: "", domaines: [], playlists: [], ...o });

test("ancienne fiche : la sous-branche suffit", () => {
  assert.deepEqual(branchesDe(f({ domaines: ["Veille clip"] }), CV), ["Veille clip"]);
  assert.deepEqual(branchesDe(f({ domaines: ["Création vidéo"] }), CV), [GENERAL]);
  assert.deepEqual(branchesDe(f({ domaines: ["Création vidéo", "Montage"] }), CV), ["Montage"]);
  assert.equal(branchesDe(f({ domaines: ["Autre"] }), CV), null);
});
test("playlist : lue dans sa colonne, pas dans Domaine", () => {
  assert.deepEqual(branchesDe(f({ playlists: ["House"] }), PL), ["House"]);
  assert.deepEqual(branchesDe(f({ domaines: ["Playlist"] }), PL), [GENERAL]);
  assert.equal(branchesDe(f({ domaines: ["House"] }), PL), null);
});
test("aucune fiche ne disparaît", () => {
  const toutes = [f({ domaines: ["Autre"] }), f({}), f({ domaines: ["Montage"] })];
  assert.equal(fichesDe(toutes, [CV, PL], SANS).length, 2);
  assert.equal(fichesDe(toutes, [CV, PL], "v").length, 1);
  assert.equal(fichesDe(toutes, [CV, PL], "absent").length, 0);
});
test("stations dans l'ordre, vides comprises, Général à la fin", () => {
  const s = stations([f({ domaines: ["Création vidéo"] }), f({ domaines: ["Montage"] })], CV);
  assert.deepEqual(s.map((x) => [x.nom, x.fiches.length]), [["Veille clip", 0], ["Montage", 1], [GENERAL, 1]]);
  assert.equal(stations([f({ domaines: ["Montage"] })], CV).length, 2);
});
test("recherche : accents, plusieurs mots, notes et résumé", () => {
  const l = [f({ titre: "Synthé libre", notes: "à garder" }), f({ resume: "Compression" }), f({ chaine: "L'atelier" })];
  assert.equal(chercher(l, "SYNTHE garder").length, 1);
  assert.equal(chercher(l, "compression").length, 1);
  assert.equal(chercher(l, "atelier").length, 1);
  assert.equal(chercher(l, "synthe compression").length, 0);
  assert.equal(chercher(l, "  ").length, 3);
});
test("Sans univers : rangé par anciennes étiquettes, sans rien perdre", () => {
  const l = [f({ domaines: ["Autre"] }), f({ domaines: ["Autre", "Musique"] }), f({})], u = universSans(l);
  assert.deepEqual(stations(l, u).map((x) => [x.nom, x.fiches.length]), [["Autre", 2], ["Musique", 1], [GENERAL, 1]]);
});
