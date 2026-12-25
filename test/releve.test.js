import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { autoBoxes, fileName, pdfFrom, toLines, zones } from "../public/releve/decoupe.js";

// Un faux relevé : [x, y depuis le haut, texte]. Tout est inventé.
const H = 842, W = 595, produit = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const lire = (textes) => { const p = { W, H, ...toLines(textes.map(([x, y, str, tourne]) => ({ str, width: str.length * 4.5, transform: tourne ? [0, 9, -9, 0, x, H - y] : [9, 0, 0, 9, x, H - y] })), { transform: [1, 0, 0, -1, 0, H] }, produit) }; return Object.assign(p, zones(p.lines, H)); };
const part = (s, n) => n / s.length, haut = [[300, 60, "n° 30003 01234 00051234567 89"], [300, 100, "M. JEAN TESTEUR"], [40, 200, "Date"], [200, 200, "Nature de l'opération"], [430, 200, "Débit"]];
const op = (y, texte) => [[40, y, "03/11/2026"], [95, y, "04/11/2026"], [150, y, texte], [430, y, "12,00"]], pied = [40, 800, "552 120 222 RCS Paris"];
const garde = (p, y) => y / H > p.top && y / H < p.bottom;

test("page courante : le tableau et ses lignes de détail restent, le haut et le bas partent", () => {
  const p = lire([...haut, ...op(220, "VIR RECU"), [150, 231, "MOTIF: loyer"], [480, 780, "suite >>>"], pied]);
  for (const y of [200, 220, 231]) assert.ok(garde(p, y), String(y));
  for (const y of [60, 100, 780, 800]) assert.ok(!garde(p, y), String(y));
  assert.equal(p.ops.length, 1); assert.equal(p.keep, true);
});
test("dernière page : on s'arrête au nouveau solde", () => {
  const p = lire([...haut, ...op(220, "CARTE X1234"), [200, 300, "TOTAUX DES MOUVEMENTS"], [200, 314, "NOUVEAU SOLDE AU 30/11/2026"], [40, 340, "Votre conseiller"]]);
  assert.ok(garde(p, 314)); assert.ok(!garde(p, 340));
});
test("page sans opération laissée de côté, page en image gardée avec des zones de départ", () => {
  assert.equal(lire([[40, 100, "Informations tarifaires"]]).keep, false);
  const p = lire([]); assert.ok(p.keep && p.scan);
});
test("masques : comptes, cartes, longs numéros et mots choisis, sans toucher aux dates ni aux montants", () => {
  const masques = (texte, mots = "") => autoBoxes({ W, H, turned: [], lines: lire([[150, 300, texte]]).lines }, mots, part).length;
  for (const t of ["IBAN FR76 3000 3012 3400 0512 3456 789", "FR7630003012340005123456789", "30003 01234 00051234567 89", "CARTE X1234 03/11", "REF: 1234567890123", "BIC: SOGEFRPP", "a.b@exemple.fr", "01 23 45 67 89"]) assert.ok(masques(t), t);
  for (const t of ["03/11/2026 04/11/2026", "1.234,56", "PRELEVEMENT ELECTRICITE", "12 345,67"]) assert.equal(masques(t), 0, t);
  assert.equal(masques("DE: Éric TESTEUR", "testeur, eric"), 2);
  assert.equal(masques("JEANNE", "jean"), 0);
});
test("texte tourné dans la marge : masqué, jamais pris pour une ligne", () => {
  const p = lire([...haut, ...op(220, "VIR"), [18, 400, "30003012340005", true]]);
  assert.equal(p.turned.length, 1); assert.ok(autoBoxes(p, "", part).length);
});
test("nouveau PDF : adresses internes justes et nom sans rien de l'original", async () => {
  const b = pdfFrom([{ w: 10, h: 5, d: new Uint8Array([255, 216, 255, 217]) }]), t = Buffer.from(await b.arrayBuffer()).toString("latin1");
  const debut = Number(/startxref\n(\d+)/.exec(t)[1]); assert.equal(t.slice(debut, debut + 4), "xref");
  [...t.slice(debut).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(t.slice(Number(m[1])).startsWith(i + 1 + " 0 obj")));
  assert.equal(fileName([lire([...haut, ...op(220, "VIR")])]), "releve-nettoye-2026-11.pdf");
});
test("la page des relevés ne peut rien envoyer", () => {
  const regle = readFileSync(new URL("../public/_headers", import.meta.url), "utf8").split("/releve/*")[1];
  assert.match(regle, /! Content-Security-Policy\n/); assert.match(regle, /default-src 'none'/); assert.match(regle, /connect-src 'none'/);
});
