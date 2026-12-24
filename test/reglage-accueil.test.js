import test from "node:test";
import assert from "node:assert/strict";
import { absents, ajouter, BLOCS, changerTaille, choisirFiche, DEPART, deplacer, lireReglage, prochainTrajet, retirer, trier } from "../public/reglage-accueil.js";
import { aUnTrace } from "../public/icones.js";

const ids = (l) => l.map((b) => b.id);

test("départ : tous les modules sont là, chacun avec son icône", () => {
  assert.deepEqual(ids(lireReglage(null)).sort(), Object.keys(BLOCS).sort());
  assert.deepEqual(absents(DEPART), []);
  for (const b of Object.values(BLOCS)) assert.ok(aUnTrace(b.icone), b.nom);
});
test("réglage abîmé : ce qui n'est pas reconnu est ignoré", () => {
  assert.deepEqual(lireReglage("{pas du json"), DEPART);
  assert.deepEqual(lireReglage('{"a":1}'), DEPART);
  assert.deepEqual(lireReglage(JSON.stringify([null, { id: "inconnu" }, { id: "toString" }, { id: "notes", taille: "géant" }, { id: "notes" }, { id: "u:abc-1", taille: "widget" }])), [{ id: "notes", taille: "tuile" }, { id: "u:abc-1", taille: "tuile" }]);
  assert.deepEqual(lireReglage("[]"), []); // un accueil vidé exprès reste vide
});
test("ajouter, retirer, déplacer, changer de taille", () => {
  let l = lireReglage('[{"id":"notes"},{"id":"robert"}]');
  l = ajouter(ajouter(ajouter(l, "carnet"), "carnet"), "inconnu");
  assert.deepEqual(ids(l), ["notes", "robert", "carnet"]);
  assert.deepEqual(ids(deplacer(l, "carnet", -1)), ["notes", "carnet", "robert"]);
  assert.equal(deplacer(l, "notes", -1), l);
  assert.equal(deplacer(l, "carnet", 1), l);
  assert.deepEqual(ids(retirer(l, "robert")), ["notes", "carnet"]);
  assert.equal(changerTaille(l, "notes", "widget")[0].taille, "widget");
  assert.equal(changerTaille(ajouter(l, "ranger"), "ranger", "widget").at(-1).taille, "tuile");
});
test("saisie : un lien se range, le reste devient sa note", () => {
  assert.deepEqual(trier("youtu.be/LfvnZT51H8M"), { lien: "https://youtu.be/LfvnZT51H8M", note: "" });
  assert.deepEqual(trier("À revoir https://exemple.fr/a. Demain"), { lien: "https://exemple.fr/a", note: "À revoir Demain" });
  assert.deepEqual(trier("Acheter du pain.Demain matin"), { lien: "", note: "Acheter du pain.Demain matin" });
  assert.deepEqual(trier("  "), { lien: "", note: "" });
});
test("prochain trajet : en cours, sinon le plus proche à venir", () => {
  const t = (Trajet, Statut, d) => ({ Trajet, Statut, "date:Dates:start": d });
  const l = [t("Loin", "Prévu", "2027-03-01"), t("Passé", "Prévu", "2026-12-01"), t("Proche", "Réservé", "2027-01-16T09:00:00+01:00"), t("Fini", "Terminé", "2027-01-02")];
  assert.equal(prochainTrajet(l, "2026-12-24").Trajet, "Proche");
  assert.equal(prochainTrajet([...l, t("Route", "En cours", "2026-12-24")], "2026-12-24").Trajet, "Route");
  assert.equal(prochainTrajet([], "2026-12-24"), null);
});
test("fiche à réviser : jamais la même deux fois de suite, d'abord ce qui n'est pas su", () => {
  const l = [{ id: "a", niveau: "Je sais" }, { id: "b", niveau: "À revoir" }];
  assert.equal(choisirFiche(l).id, "b");
  assert.equal(choisirFiche(l, "b").id, "a");
  assert.equal(choisirFiche([l[0]], "a").id, "a");
  assert.equal(choisirFiche([]), null);
});
