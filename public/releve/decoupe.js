// Relevés : cadre des opérations, masques, périodes et nouveau PDF. Calculs seuls, sans page ni réseau.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const flat = (s) => [...s].map((c) => c.normalize("NFD")[0].toLowerCase()).map((c) => (c === "’" ? "'" : c)).join("");
const quart = (l) => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 2] : 0);

// --- Lecture du texte ---

// Regroupe les textes de la page en lignes. Le texte tourné (références dans la marge) est mis à part.
export function toLines(items, vp, transform, styles = {}) {
  const list = [], turned = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const m = transform(vp.transform, it.transform), h = Math.hypot(m[2], m[3]) || 8, n = Math.hypot(m[0], m[1]) || 1;
    if (Math.abs(m[1]) > 0.1 * n || m[0] < 0) {
      const ex = m[4] + it.width * m[0] / n, ey = m[5] + it.width * m[1] / n;
      turned.push({ x: Math.min(m[4], ex) - h, y: Math.min(m[5], ey) - h, w: Math.abs(ex - m[4]) + 2 * h, h: Math.abs(ey - m[5]) + 2 * h });
    } else list.push({ s: it.str, x: m[4], y: m[5], w: it.width, h, font: styles[it.fontName]?.fontFamily || "sans-serif" });
  }
  list.sort((a, b) => a.y - b.y);
  // Certaines polices annoncent une hauteur bien trop grande : on la limite à l'écart entre deux lignes.
  const pas = quart(list.slice(1).map((o, i) => o.y - list[i].y).filter((d) => d > 2));
  if (pas) for (const o of list) o.h = Math.min(o.h, pas * 0.95);
  const lines = [];
  for (const o of list) {
    const l = lines[lines.length - 1];
    if (l && o.y - l.y < 0.4 * Math.min(l.h, o.h)) { l.it.push(o); l.h = Math.max(l.h, o.h); } else lines.push({ y: o.y, h: o.h, it: [o] });
  }
  for (const l of lines) {
    let fin = null;
    l.it.sort((a, b) => a.x - b.x); l.t = "";
    for (const o of l.it) {
      if (fin !== null) { const g = o.x - fin; l.t += g > 1.5 * o.h ? "   " : g > 0.12 * o.h ? " " : ""; }
      o.at = l.t.length; l.t += o.s; fin = o.x + o.w;
    }
    l.f = flat(l.t);
    if (l.f.length !== l.t.length) l.f = l.t.toLowerCase();
  }
  return { lines, turned, pas };
}

// --- Cadre tracé autour du tableau ---

// Cherche, dans l'image de la page, deux longs traits verticaux de même hauteur et bien écartés. Renvoie [{ top, bottom }] entre 0 et 1.
export function chercherCadres({ data, width: w, height: h }) {
  const traits = [], mini = h * 0.05, sombre = (x, y) => { const i = (y * w + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 215; };
  for (let x = 0; x < w; x++) {
    let debut = -1, dernier = -9;
    for (let y = 0; y <= h; y++) {
      if (y < h && sombre(x, y)) { if (debut < 0) debut = y; dernier = y; }
      else if (debut >= 0 && (y === h || y - dernier > 2)) { if (dernier - debut > mini) traits.push({ x, a: debut, b: dernier }); debut = -1; }
    }
  }
  const groupes = [];
  for (const t of traits) {
    const g = groupes.find((k) => Math.abs(k.a - t.a) < h * 0.012 && Math.abs(k.b - t.b) < h * 0.012);
    if (g) { g.x2 = Math.max(g.x2, t.x); g.x1 = Math.min(g.x1, t.x); g.a = Math.min(g.a, t.a); g.b = Math.max(g.b, t.b); } else groupes.push({ a: t.a, b: t.b, x1: t.x, x2: t.x });
  }
  return groupes.filter((g) => g.x2 - g.x1 > w * 0.5 && g.b - g.a < h * 0.9).map((g) => ({ top: g.a / h, bottom: (g.b + 1) / h })).sort((a, b) => a.top - b.top);
}

// --- Zone à garder ---

// Repères des relevés Société Générale : titres de colonnes en haut, totaux ou mentions légales en bas.
const COLONNES = (f) => /nature de l.?\s?operation/.test(f) || (/debit/.test(f) && /credit/.test(f) && /date|valeur/.test(f));
const estOp = (t) => /^\s*\d\d[/.]\d\d(?:[/.]\d{2,4})?\b/.test(t) && /\d,\d\d(?!\d)/.test(t);
const FIN = /totaux des mouvements|nouveau solde au/, DEBUT = /solde precedent/;
const PIED = /suite\s*>|rcs paris|siege social|552 ?120 ?222|n° ?ademe|operation exoneree|mediateur|au capital de|^\s*ra\d{5,}/;

// « comment » dit comment la zone a été trouvée : cadre, texte ou rien. « bornes » : ce qui ne doit jamais être coupé, lignes de détail comprises.
export function zones({ lines, H, cadres = [] }) {
  const ops = lines.filter((l) => estOp(l.t)), haut = (l) => (l.y - l.h * 1.35) / H, bas = (l) => (l.y + l.h * 0.6) / H;
  const reperes = lines.filter((l) => estOp(l.t) || FIN.test(l.f) || DEBUT.test(l.f)), depart = { top: 0.3, bottom: 0.92, comment: "rien", ops, bornes: null, solde: false };
  if (!lines.length) {
    const c = [...cadres].sort((a, b) => b.bottom - b.top - (a.bottom - a.top))[0];
    return { ...depart, ...(c && { ...c, comment: "cadre" }), keep: true, scan: true };
  }
  if (!reperes.length) return { ...depart, keep: false };
  const i = lines.findIndex((l) => COLONNES(l.f)), a = i < 0 || lines[i].y > reperes[0].y ? lines.indexOf(reperes[0]) : i, fin = reperes[reperes.length - 1], solde = /nouveau solde au/.test(fin.f);
  let k = lines.indexOf(fin);
  if (!FIN.test(fin.f)) while (k + 1 < lines.length && !PIED.test(lines[k + 1].f) && lines[k + 1].y - lines[k].y < 3.2 * lines[k].h) k++;
  const suite = lines[k + 1], bornes = { top: haut(reperes[0]), bottom: Math.max(bas(fin), suite ? Math.min(bas(lines[k]), (suite.y - suite.h) / H) : bas(lines[k])) };
  const bons = cadres.filter((c) => reperes.some((l) => l.y / H > c.top && l.y / H < c.bottom));
  const z = bons.length ? { top: Math.min(bons[0].top, bornes.top), bottom: solde ? bornes.bottom : Math.max(...bons.map((c) => c.bottom), bornes.bottom), comment: "cadre" } : { top: haut(lines[a]), bottom: bornes.bottom, comment: "texte" };
  return { ...z, top: clamp(z.top, 0, 0.95), bottom: clamp(z.bottom, 0.05, 1), ops, keep: true, bornes, solde };
}

// --- Modèle de mise en page : la même coupe pour toutes les premières pages, toutes celles du milieu et toutes les dernières ---

// Dernière page : celle du nouveau solde, sinon la dernière qui contient des opérations. Une page d'informations peut suivre.
export function placer(pages) {
  const utiles = pages.filter((p) => p.keep), fin = [...utiles].reverse().find((p) => p.solde) || utiles[utiles.length - 1];
  pages.forEach((p, i) => { p.derniere = p === fin; p.role = i === 0 ? "premiere" : p === fin ? "derniere" : "milieu"; });
}
// La hauteur de la dernière page change chaque mois : seul son haut suit le modèle. Le modèle s'agrandit plutôt que de couper une opération.
export function poser(p, auto, modele) {
  const top = modele.top, bottom = p.derniere && !p.scan ? auto.bottom : modele.bottom, b = p.bornes;
  const z = b ? { top: Math.min(top, b.top), bottom: Math.max(bottom, b.bottom) } : { top, bottom };
  return { ...z, comment: "modele", agrandie: z.top < top - 1e-6 || z.bottom > bottom + 1e-6 };
}

// --- Masques ---

export const MASQUES = { comptes: true, cartes: true, numeros: true };
const reste97 = (s) => [...s.slice(4) + s.slice(0, 4)].reduce((r, c) => Number(String(r) + parseInt(c, 36)) % 97, 0);

// Un IBAN est reconnu à sa clé de contrôle : le nom écrit juste après reste visible.
function ibans(t) {
  const r = [], re = /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){10,30}/g;
  for (let m; (m = re.exec(t));) {
    const places = [...m[0]].flatMap((c, i) => (c === " " ? [] : [i])), s = m[0].replace(/ /g, "");
    let fin = 0;
    for (let n = s.length; n >= 15 && !fin; n--) if (reste97(s.slice(0, n)) === 1) fin = places[n - 1] + 1;
    // Clé fausse ou IBAN coupé en bout de ligne : on masque les groupes qui contiennent des chiffres. « ZZZ » est l'identifiant public d'un créancier.
    if (!fin && s.slice(4, 7) !== "ZZZ") { const g = /^[A-Z]{2}\d{2}(?: ?(?=[A-Z]{0,4}\d)[A-Z0-9]+)+/.exec(m[0]); if (g && g[0].replace(/\D/g, "").length >= 10) fin = g[0].length; }
    if (fin) r.push([m.index, m.index + fin]);
    re.lastIndex = m.index + (fin || 4);
  }
  return r;
}
const REGLES = {
  comptes: [/\b\d{5} ?\d{5} ?[A-Z0-9]{11} ?\d{2}\b/g],
  cartes: [/(?:\bX+|\*{2,}) ?\d{4}\b/g],
  numeros: [/\d{10,}/g, /\b(?:\d{4} ){2,}\d{1,4}\b/g, /[\w.+-]+@[\w-]+\.[\w.]+/g, /\b0\d(?:[ .]\d\d){4}\b/g],
};
export function aMasquer(l, masques, mots) {
  const r = masques.comptes ? ibans(l.t).map((x) => [...x, "comptes"]) : [];
  for (const [genre, regles] of Object.entries(REGLES)) if (masques[genre]) for (const re of regles) for (const m of l.t.matchAll(re)) if (!r.some((x) => x[0] < m.index + m[0].length && x[1] > m.index)) r.push([m.index, m.index + m[0].length, genre]);
  const lettre = (c) => c && /[a-z0-9]/.test(c);
  for (const mot of mots) for (let i = l.f.indexOf(mot); i >= 0; i = l.f.indexOf(mot, i + mot.length)) if (!lettre(l.f[i - 1]) && !lettre(l.f[i + mot.length])) r.push([i, i + mot.length, "mots"]);
  // Prénom et nom côte à côte : un seul masque.
  const noms = r.filter((x) => x[2] === "mots").sort((a, b) => a[0] - b[0]), unis = [];
  for (const x of noms) { const d = unis[unis.length - 1]; if (d && !l.t.slice(d[1], x[0]).trim() && x[0] - d[1] < 2) d[1] = Math.max(d[1], x[1]); else unis.push(x); }
  return [...r.filter((x) => x[2] !== "mots"), ...unis];
}
function rects(l, de, a, W, H, part) {
  return l.it.flatMap((o) => {
    const x1 = Math.max(de, o.at) - o.at, x2 = Math.min(a, o.at + o.s.length) - o.at;
    if (x2 <= x1) return [];
    const p = o.h * 0.15, x = o.x + o.w * part(o.s, x1, o.font) - p, e = o.x + o.w * part(o.s, x2, o.font) + p;
    return [{ x: x / W, y: (o.y - o.h * 0.88) / H, w: (e - x) / W, h: o.h * 1.14 / H }];
  });
}
// « Jean Testeur » sans virgule masque aussi « TESTEUR JEAN » et chaque mot seul. Les particules (de, da) ne comptent pas seules.
export const lireMots = (saisie) => [...new Set(saisie.split(/[,;\n]/).map((m) => flat(m.trim()).replace(/\s+/g, " ")).flatMap((m) => [m, ...m.split(" ").filter((x) => x.length > 2)]).filter((m) => m.length > 1))];
export function autoBoxes(p, masques, saisie, part) {
  const mots = lireMots(saisie), boites = p.lines.flatMap((l) => aMasquer(l, masques, mots).flatMap(([a, b, genre]) => rects(l, a, b, p.W, p.H, part).map((r, i) => ({ ...r, genre, premier: i === 0 }))));
  if (masques.comptes) for (const t of p.turned) boites.push({ x: t.x / p.W, y: t.y / p.H, w: t.w / p.W, h: t.h / p.H, genre: "marge", premier: true });
  return boites;
}

// --- Mois couverts ---

const JOUR = 864e5, lireDate = (t) => Date.UTC(t.slice(6, 10), t.slice(3, 5) - 1, t.slice(0, 2));
// Période écrite sur le relevé, sinon dates des opérations. Renvoie { debut, fin } en millisecondes, ou null.
export function periode(pages) {
  for (const p of pages) for (const l of p.lines) { const m = /du (\d\d\/\d\d\/\d{4}) au (\d\d\/\d\d\/\d{4})/.exec(l.f); if (m) return { debut: lireDate(m[1]), fin: lireDate(m[2]) }; }
  const d = pages.flatMap((p) => p.ops.flatMap((l) => /^\s*(\d\d\/\d\d\/\d{4})/.exec(l.t)?.[1] || [])).map(lireDate);
  return d.length ? { debut: Math.min(...d), fin: Math.max(...d) } : null;
}
export const moisDe = (p) => new Date((p.debut + p.fin) / 2).toISOString().slice(0, 7);
// Mois absents entre le premier et le dernier relevé, et mois présents plusieurs fois.
export function bilanMois(periodes) {
  const mois = periodes.filter(Boolean).map(moisDe).sort(), manquants = [], doubles = [...new Set(mois.filter((m, i) => m === mois[i - 1]))];
  if (mois.length) for (let d = new Date(mois[0] + "-15T00:00:00Z"); d.toISOString().slice(0, 7) < mois[mois.length - 1]; d = new Date(+d + 30.4 * JOUR)) {
    const m = d.toISOString().slice(0, 7), t = Date.UTC(m.slice(0, 4), m.slice(5) - 1, 15);
    if (!mois.includes(m) && !periodes.some((p) => p && p.debut <= t && p.fin >= t)) manquants.push(m);
  }
  return { mois: [...new Set(mois)], manquants, doubles };
}
// Banque lue en dehors des opérations : un virement vers une autre banque ne compte pas.
const BANQUES = { "Société Générale": /societe generale|\bsg\.fr|552 ?120 ?222/, "BNP Paribas": /bnp paribas/, "Crédit Agricole": /credit agricole/, LCL: /\blcl\b|credit lyonnais/, "La Banque Postale": /banque postale/, "Crédit Mutuel": /credit mutuel/, CIC: /\bcic\b/, "Caisse d'Épargne": /caisse d'epargne/, "Banque Populaire": /banque populaire/, BoursoBank: /bourso(?:bank|rama)/, Fortuneo: /fortuneo/, Revolut: /revolut/, N26: /\bn26\b/ };
export function banque(pages) {
  const f = pages.flatMap((p) => p.lines.filter((l) => !p.bornes || l.y / p.H < p.bornes.top || l.y / p.H > p.bornes.bottom).map((l) => l.f)).join("\n");
  return Object.keys(BANQUES).map((n) => [f.search(BANQUES[n]), n]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0]?.[1] || "";
}
// Le nom du fichier d'origine n'est jamais repris : il peut contenir le numéro de compte.
export function fileName(periodes, banques = [], etiquette = "") {
  const { mois } = bilanMois(periodes);
  const court = (s) => flat(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40), seule = new Set(banques).size === 1 ? court(banques[0]) : "";
  return "releve-nettoye" + (seule && "-" + seule) + (mois.length ? "-" + mois[0] + (mois.length > 1 ? "-a-" + mois[mois.length - 1] : "") : "") + (court(etiquette) && "-" + court(etiquette)) + ".pdf";
}

// --- Nouveau PDF : seulement des images, aucun texte ni information de l'original ---

export function pdfFrom(imgs) {
  const enc = new TextEncoder(), out = [], pos = []; let len = 0;
  const put = (d) => { const b = typeof d === "string" ? enc.encode(d) : d; out.push(b); len += b.length; };
  const obj = (n, ...d) => { pos[n] = len; put(n + " 0 obj\n"); d.forEach(put); put("\nendobj\n"); };
  put("%PDF-1.4\n");
  obj(1, "<</Type/Catalog/Pages 2 0 R>>");
  obj(2, `<</Type/Pages/Count ${imgs.length}/Kids[${imgs.map((_, i) => 3 + i * 3 + " 0 R").join(" ")}]>>`);
  imgs.forEach((m, i) => {
    const n = 3 + i * 3, w = 595, h = (595 * m.h / m.w).toFixed(2), s = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${n + 2} 0 R>>>>/Contents ${n + 1} 0 R>>`);
    obj(n + 1, `<</Length ${s.length}>>stream\n${s}\nendstream`);
    obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${m.w}/Height ${m.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${m.d.length}>>stream\n`, m.d, "\nendstream");
  });
  const x = len, c = 3 + imgs.length * 3;
  put(`xref\n0 ${c}\n0000000000 65535 f \n`);
  for (let i = 1; i < c; i++) put(String(pos[i]).padStart(10, "0") + " 00000 n \n");
  put(`trailer\n<</Size ${c}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return new Blob(out, { type: "application/pdf" });
}
