import test from "node:test";
import assert from "node:assert/strict";
import { absents, ajouter, BLOCS, changerTaille, choisirFiche, DEPART, deplacer, lireReglage, ordonner, prochainTrajet, retirer, trier } from "../public/reglage-accueil.js";
import { viser } from "../public/glisser.js";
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
test("ordre choisi au doigt : rien n'est perdu, un ordre abîmé est nettoyé", () => {
  const l = lireReglage('[{"id":"notes"},{"id":"robert"},{"id":"univers","ordre":["u:b",3,"<b>","u:a"]}]');
  assert.deepEqual(l[2].ordre, ["u:b", "u:a"]);
  assert.deepEqual(ids(ordonner(l, ["univers", "disparu", "notes"])), ["univers", "notes", "robert"]);
  assert.deepEqual(changerTaille(l, "notes", "widget")[2].ordre, ["u:b", "u:a"]);
});
test("glisser : le rang visé suit le doigt", () => {
  // Trois icônes, puis un bloc large en dessous.
  const b = [[0, 0, 80, 90], [90, 0, 80, 90], [180, 0, 80, 90], [0, 100, 350, 200]].map(([x, y, l, h]) => ({ x, y, l, h }));
  assert.equal(viser(b, 0, 40, 40), -1); // toujours à sa place
  assert.equal(viser(b, 0, 200, 40), 2);
  assert.equal(viser(b, 2, 100, 40), 1);
  assert.equal(viser(b, 2, 100, 40, 1), -1); // vient d'être échangé
  assert.equal(viser(b, 0, 300, 40), 2); // vide en bout de ligne
  assert.equal(viser(b, 2, 300, 40), -1);
  assert.equal(viser(b, 0, 40, 400), 3); // sous le dernier bloc
  assert.equal(viser(b, 3, 40, -20), 0); // au-dessus de tout
});
