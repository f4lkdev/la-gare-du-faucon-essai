import test from "node:test";
import assert from "node:assert/strict";
import { absents, ajouter, BLOCS, changerTaille, choisirFiche, DEPART, deplacer, enCeMoment, lireReglage, ordonner, prochainTrajet, retirer, trier } from "../public/reglage-accueil.js";
import { etirer, viser } from "../public/glisser.js";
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
test("glisser : trois widgets par ligne, de hauteurs différentes", () => {
  const b = etirer([[0, 0, 300, 250], [310, 0, 300, 90], [620, 0, 300, 180], [0, 260, 300, 100]].map(([x, y, l, h]) => ({ x, y, l, h })));
  assert.deepEqual(b.map((x) => x.h), [250, 250, 250, 100]);
  assert.equal(viser(b, 0, 400, 200), 1); // dans le vide sous un widget court : c'est encore sa place
  assert.equal(viser(b, 0, 700, 240), 2);
  assert.equal(viser(b, 1, 400, 200), -1);
  assert.equal(viser(b, 3, 400, 50), 1);
  assert.equal(viser(b, 0, 500, 300), 3); // vide en bout de dernière ligne
});
test("réglage enregistré avant la 0.5.15 : relu à l'identique", () => {
  const ancien = '[{"id":"univers","taille":"widget","ordre":["u:b","u:a"]},{"id":"saisie","taille":"widget"},{"id":"notes","taille":"widget"},{"id":"u:abc-1","taille":"tuile"}]';
  assert.equal(JSON.stringify(lireReglage(ancien)), ancien);
});
const trajet = (Trajet, Statut, d) => ({ Trajet, Statut, "date:Dates:start": d });
const textes = (o) => enCeMoment({ aujourdhui: "2026-12-25", ...o }).map((x) => x.texte);
test("en ce moment : le trajet en cours, d'aujourd'hui ou de demain", () => {
  assert.deepEqual(textes({}), []);
  assert.deepEqual(enCeMoment({ aujourdhui: "2026-12-25", trajet: trajet("Mer", "En cours", "2026-12-20") }), [{ id: "carnet", texte: "En cours : Mer" }]);
  assert.deepEqual(textes({ trajet: trajet("Mer", "Prévu", "2026-12-25T09:00:00+01:00") }), ["Aujourd'hui : Mer"]);
  assert.deepEqual(textes({ trajet: trajet("Mer", "Réservé", "2026-12-26") }), ["Demain : Mer"]);
  assert.deepEqual(textes({ trajet: trajet("Mer", "Prévu", "2026-12-27") }), []);
  assert.deepEqual(textes({ trajet: trajet("Mer", "Prévu") }), []);
  assert.deepEqual(textes({ trajet: trajet("", "En cours") }), ["En cours : Trajet sans nom"]);
  assert.deepEqual(textes({ aujourdhui: "2026-12-31", trajet: trajet("Mer", "Prévu", "2027-01-01") }), ["Demain : Mer"]);
  assert.deepEqual(textes({ aujourdhui: "2028-02-28", trajet: trajet("Mer", "Prévu", "2028-02-29") }), ["Demain : Mer"]);
});
test("en ce moment : les soldes, de la veille au dernier jour", () => {
  assert.deepEqual(textes({ aujourdhui: "2027-01-04" }), []);
  assert.deepEqual(textes({ aujourdhui: "2027-01-05" }), ["Les soldes commencent demain"]);
  assert.deepEqual(textes({ aujourdhui: "2027-02-09" }), ["Dernier jour des soldes"]);
  assert.deepEqual(textes({ aujourdhui: "2027-02-10" }), []);
});
test("en ce moment : deux éléments au plus, sans répéter un widget", () => {
  const tout = { aujourdhui: "2027-01-06", trajet: trajet("Mer", "En cours", "2027-01-06"), notes: 1 }, ids = (o) => enCeMoment({ ...tout, ...o }).map((x) => x.id);
  assert.deepEqual(ids({}), ["carnet", "achats"]);
  assert.deepEqual(ids({ widgets: ["carnet"] }), ["achats", "notes"]);
  assert.deepEqual(ids({ widgets: ["carnet", "achats", "notes"] }), []);
  assert.deepEqual(textes({ notes: 1 }), ["1 note à classer"]);
  assert.deepEqual(textes({ notes: 2 }), ["2 notes à classer"]);
});
