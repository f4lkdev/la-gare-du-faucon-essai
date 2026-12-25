import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aMasquer, autoBoxes, banque, bilanMois, chercherCadres, fileName, lireMots, MASQUES, pdfFrom, periode, placer, poser, toLines, zones } from "../public/releve/decoupe.js";

// Un faux relevé : [x, y depuis le haut, texte]. Tout est inventé.
const H = 842, W = 595, produit = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const lire = (textes, { cadres = [], taille = 9 } = {}) => { const p = { W, H, cadres, ...toLines(textes.map(([x, y, str, tourne]) => ({ str, width: str.length * 4.5, transform: tourne ? [0, 9, -9, 0, x, H - y] : [9, 0, 0, taille, x, H - y] })), { transform: [1, 0, 0, -1, 0, H] }, produit) }; return Object.assign(p, zones(p)); };
const part = (s, n) => n / s.length, haut = [[300, 60, "n° 30003 01234 00051234567 89"], [300, 72, "du 01/11/2026 au 30/11/2026"], [300, 100, "M. JEAN TESTEUR"], [40, 200, "Date"], [200, 200, "Nature de l'opération"], [430, 200, "Débit"]];
const op = (y, texte) => [[40, y, "03/11/2026"], [95, y, "04/11/2026"], [150, y, texte], [430, y, "12,00"]], pied = [40, 800, "552 120 222 RCS Paris"];
const garde = (p, y) => y / H > p.top && y / H < p.bottom;
const visible = (texte, mots = "", masques = MASQUES) => { let t = [...texte]; for (const [a, b] of aMasquer(lire([[150, 300, texte]]).lines[0], masques, lireMots(mots))) t = t.map((c, i) => (i >= a && i < b ? "#" : c)); return t.join("").replace(/#+/g, "#"); };

test("page courante sans cadre : le tableau et ses lignes de détail restent, le haut et le bas partent", () => {
  const p = lire([...haut, ...op(220, "VIR RECU"), [150, 231, "MOTIF: loyer"], [480, 780, "suite >>>"], pied]);
  for (const y of [200, 220, 231]) assert.ok(garde(p, y), String(y));
  for (const y of [60, 100, 780, 800]) assert.ok(!garde(p, y), String(y));
  assert.equal(p.ops.length, 1); assert.equal(p.keep, true); assert.equal(p.comment, "texte");
});
test("dernière page : on s'arrête au nouveau solde", () => {
  const p = lire([...haut, ...op(220, "CARTE X1234"), [200, 300, "TOTAUX DES MOUVEMENTS"], [200, 314, "NOUVEAU SOLDE AU 30/11/2026"], [40, 340, "Votre conseiller"]]);
  assert.ok(garde(p, 314)); assert.ok(!garde(p, 340));
  assert.ok(!garde({ H, ...zones({ ...p, cadres: [{ top: 0.2, bottom: 0.9 }] }) }, 340));
});
test("cadre : il fixe la zone, sauf s'il ne contient aucune opération, et ne coupe jamais une opération", () => {
  const textes = [...haut, ...op(220, "VIR"), ...op(500, "PRLV"), pied];
  const p = lire(textes, { cadres: [{ top: 0.05, bottom: 0.15 }, { top: 0.225, bottom: 0.9 }] });
  assert.deepEqual([p.top, p.bottom, p.comment], [0.225, 0.9, "cadre"]);
  assert.equal(lire(textes, { cadres: [{ top: 0.05, bottom: 0.15 }] }).comment, "texte");
  assert.ok(garde(lire(textes, { cadres: [{ top: 0.225, bottom: 0.4 }] }), 500));
});
test("une page sans titres de colonnes, avec des dates courtes, est reconnue", () => {
  const p = lire([[300, 60, "RELEVE"], [40, 200, "03.11"], [95, 200, "BOULANGERIE"], [430, 200, "12,00"], pied]);
  assert.equal(p.comment, "texte"); assert.equal(p.ops.length, 1);
});
test("chercherCadres : deux traits de même hauteur, ni un petit encadré, ni du texte", () => {
  const w = 300, h = 400, image = { data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h }, trait = (x, a, b, gris) => { for (let y = a; y < b; y++) for (let c = 0; c < 3; c++) image.data[(y * w + x) * 4 + c] = gris; };
  assert.deepEqual(chercherCadres(image), []);
  trait(180, 20, 70, 0); trait(280, 20, 70, 0); // encadré de l'adresse
  assert.deepEqual(chercherCadres(image), []);
  trait(15, 100, 340, 150); trait(120, 101, 340, 150); trait(285, 100, 341, 150);
  const [c, ...autres] = chercherCadres(image); assert.equal(autres.length, 0); assert.equal(c.top, 100 / h); assert.equal(c.bottom, 341 / h);
});
test("page sans opération laissée de côté ; page en image : cadre, sinon zone de départ", () => {
  assert.equal(lire([[40, 100, "Informations tarifaires"]]).keep, false);
  assert.equal(lire([], { cadres: [{ top: 0.2, bottom: 0.8 }] }).top, 0.2);
  const p = lire([]); assert.ok(p.keep && p.scan); assert.equal(p.comment, "rien");
});
test("places : 1, 2, 3 ou 4 pages, avec une page d'informations à la fin", () => {
  const op1 = lire([...haut, ...op(220, "VIR")]), fin = lire([...haut, ...op(220, "VIR"), [200, 300, "NOUVEAU SOLDE AU 30/11/2026"]]), info = lire([[40, 100, "Informations"]]);
  const places = (...l) => { const p = l.map((x) => ({ ...x })); placer(p); return p.map((x) => x.role + (x.derniere ? "*" : "")).join(" "); };
  assert.equal(places(fin), "premiere*"); assert.equal(places(op1, fin), "premiere derniere*");
  assert.equal(places(op1, op1, fin), "premiere milieu derniere*"); assert.equal(places(op1, op1, op1, fin, info), "premiere milieu milieu derniere* milieu");
  assert.equal(places(op1, op1), "premiere derniere*");
});
test("modèle : repris tel quel, jamais au prix d'une opération ni d'une ligne de détail", () => {
  const p = lire([...haut, ...op(260, "VIR"), [150, 271, "MOTIF: loyer"], pied]), modele = { top: 0.25, bottom: 0.9 };
  assert.deepEqual(poser(p, p, modele), { ...modele, comment: "modele", agrandie: false });
  const court = { ...p, ...poser(p, p, { top: 0.5, bottom: 0.31 }) }; assert.ok(court.agrandie && garde(court, 260) && garde(court, 271));
  const fin = poser({ ...p, derniere: true }, p, modele); assert.equal(fin.top, 0.25); assert.equal(fin.bottom, p.bottom); assert.ok(p.bottom < 0.4);
});
test("les commerces et les bénéficiaires restent visibles", () => {
  assert.equal(visible("IBAN FR14 2004 1010 0505 0001 3M02 606 SPOTIFY PREMIUM"), "IBAN # SPOTIFY PREMIUM");
  assert.equal(visible("FR1420041010050500013M02606 EDF CLIENTS"), "# EDF CLIENTS");
  assert.equal(visible("FR14 2004 1010 0505 0001 3M02 607 LIDL PARIS"), "# LIDL PARIS"); // clé fausse
  assert.equal(visible("DE: EDF ID: FR12ZZZ123456 FACTURE GAZ"), "DE: EDF ID: FR12ZZZ123456 FACTURE GAZ");
  assert.equal(visible("CARTE X1234 03/11 BOULANGERIE DU PORT"), "CARTE # 03/11 BOULANGERIE DU PORT");
  assert.equal(visible("PAYPAL REF35314369001NETFLIX"), "PAYPAL REF#NETFLIX");
  for (const t of ["PRELEVEMENT EUROPEEN SFR MOBILE", "VIR EUROPEEN EMIS NET POUR: MARIE EXEMPLE", "03/11/2026 04/11/2026", "1.234,56", "12 345,67", "CHEZ: SOGEFRPP"]) assert.equal(visible(t), t);
});
test("masques : comptes, longs numéros, mots choisis, et cases décochées", () => {
  for (const t of ["30003 01234 00051234567 89", "1234567890123", "a.b@exemple.fr", "01 23 45 67 89", "1234 5678 9012 3456"]) assert.equal(visible(t), "#", t);
  assert.equal(visible("DE: Éric TESTEUR", "testeur, eric"), "DE: #"); assert.equal(visible("JEANNE", "jean"), "JEANNE");
  for (const t of ["JEAN DA TESTEUR", "M TESTEUR JEAN", "MME TESTEUR", "JEAN-TESTEUR"]) assert.ok(!/JEAN|TESTEUR/.test(visible(t, " Jean  da Testeur ")), t);
  assert.equal(visible("CARREFOUR DA VINCI", "Jean da Testeur"), "CARREFOUR DA VINCI");
  assert.equal(visible("CARTE X1234 REF 1234567890", "", { comptes: true, cartes: false, numeros: false }), "CARTE X1234 REF 1234567890");
});
test("un masque ne déborde pas sur la ligne voisine, même si la police annonce une hauteur trop grande", () => {
  const p = lire([...haut, ...op(220, "VIR"), [150, 230, "BOULANGERIE"], [150, 240, "1234567890123"], [150, 250, "PHARMACIE"], [150, 260, "SUITE"]], { taille: 40 }), [b] = autoBoxes({ ...p, turned: [] }, MASQUES, "", part).filter((x) => x.y > 0.2);
  assert.ok(b.y * H > 230 && (b.y + b.h) * H < 244); assert.equal(p.ops.length, 1);
});
test("texte tourné dans la marge : masqué, jamais pris pour une ligne", () => {
  const p = lire([...haut, ...op(220, "VIR"), [18, 400, "30003012340005", true]]);
  assert.equal(p.turned.length, 1); assert.ok(autoBoxes(p, MASQUES, "", part).some((b) => b.genre === "marge"));
});
test("mois : période lue, mois manquant, mois en double, nom du fichier", () => {
  const u = (a, m, j) => Date.UTC(a, m - 1, j), mois = (a, m) => ({ debut: u(a, m, 1), fin: u(a, m + 1, 0) });
  assert.deepEqual(periode([lire([...haut, ...op(220, "VIR")])]), mois(2026, 11));
  assert.deepEqual(bilanMois([mois(2027, 1), mois(2026, 9), mois(2026, 11), mois(2026, 11), null]), { mois: ["2026-09", "2026-11", "2027-01"], manquants: ["2026-10", "2026-12"], doubles: ["2026-11"] });
  assert.deepEqual(bilanMois(Array.from({ length: 12 }, (_, i) => mois(2026, i + 1))).manquants, []);
  assert.deepEqual(bilanMois([{ debut: u(2026, 1, 5), fin: u(2026, 4, 30) }, mois(2026, 5)]).manquants, []); // relevé trimestriel
  assert.equal(fileName([mois(2026, 11)]), "releve-nettoye-2026-11.pdf"); assert.equal(fileName([mois(2026, 11), mois(2026, 9)]), "releve-nettoye-2026-09-a-2026-11.pdf"); assert.equal(fileName([null]), "releve-nettoye.pdf");
  assert.equal(fileName([mois(2026, 11)], ["Société Générale", "Société Générale"], "Compte perso n°1"), "releve-nettoye-societe-generale-2026-11-compte-perso-n-1.pdf");
});
test("banque : lue en haut ou en bas de page, jamais dans les opérations", () => {
  assert.equal(banque([lire([...haut, ...op(220, "VIR BNP PARIBAS"), pied])]), "Société Générale");
  assert.equal(banque([lire([...haut, ...op(220, "VIR BNP PARIBAS")])]), "");
});
test("nouveau PDF : adresses internes justes", async () => {
  const b = pdfFrom([{ w: 10, h: 5, d: new Uint8Array([255, 216, 255, 217]) }]), t = Buffer.from(await b.arrayBuffer()).toString("latin1");
  const debut = Number(/startxref\n(\d+)/.exec(t)[1]); assert.equal(t.slice(debut, debut + 4), "xref");
  [...t.slice(debut).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) => assert.ok(t.slice(Number(m[1])).startsWith(i + 1 + " 0 obj")));
});
test("la page des relevés ne peut rien envoyer", () => {
  const regle = readFileSync(new URL("../public/_headers", import.meta.url), "utf8").split("/releve/*")[1];
  assert.match(regle, /! Content-Security-Policy\n/); assert.match(regle, /default-src 'none'/); assert.match(regle, /connect-src 'none'/);
});
