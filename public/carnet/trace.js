// Lecture d'un tracé GPS (GPX) : distance en véhicule, moments à pied ou à l'arrêt mis de côté.
// Aucun accès au réseau ni à la page : utilisé par l'appli, le serveur et les tests.
const ROULE = 10 / 3.6; // au-dessus de 10 km/h, on roule
const FENETRE = 40; // secondes sur lesquelles la vitesse est mesurée
const LENT = 240, LENT_AU_BORD = 60; // durée lente à partir de laquelle on n'est plus en voiture ; plus courte au début et à la fin
const BREF = 15; // secondes : trop court pour un trajet en voiture
const SAUT = 70; // m/s : au-delà, le point est une erreur du GPS
export const MAX_POINTS = 12000;

const rad = Math.PI / 180;
export function distance(a, b) {
  const x = (b[1] - a[1]) * rad * Math.cos(((a[0] + b[0]) / 2) * rad), y = (b[0] - a[0]) * rad;
  return Math.hypot(x, y) * 6371008.8;
}

// Renvoie des morceaux de points [latitude, longitude, secondes]. Un morceau s'arrête à chaque pause de l'enregistrement.
export function lireGpx(texte) {
  if (!/<gpx[\s>]/i.test(texte)) throw new Error("ce fichier n’est pas un tracé GPX");
  const morceaux = [];
  for (const bloc of texte.split(/<trkseg(?=[\s>])/i).slice(1)) {
    const points = [];
    for (const m of bloc.split(/<\/trkseg>/i)[0].matchAll(/<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/gi)) {
      const lire = (nom) => parseFloat(new RegExp(`\\b${nom}\\s*=\\s*["']([^"']+)`, "i").exec(m[1])?.[1]);
      const la = lire("lat"), lo = lire("lon"), t = Date.parse(/<time>\s*([^<]+?)\s*<\/time>/i.exec(m[2] || "")?.[1]) / 1000;
      if (!(Math.abs(la) <= 90 && Math.abs(lo) <= 180)) continue;
      if (!Number.isFinite(t)) throw new Error("ce tracé n’indique pas les heures, la marche ne peut pas être reconnue");
      const p = [la, lo, t], d = points.at(-1);
      if (d && (t <= d[2] || distance(d, p) / (t - d[2]) > SAUT)) continue;
      points.push(p);
    }
    if (points.length > 1) morceaux.push(points);
  }
  if (!morceaux.length) throw new Error("ce tracé est vide");
  return morceaux.sort((a, b) => a[0][2] - b[0][2]);
}

// Pour chaque intervalle entre deux points : roule-t-on ? La vitesse est lissée, le GPS tremblant à l'arrêt.
function allures(points) {
  let i = 0, j = 0;
  return points.slice(1).map((b, k) => {
    const milieu = (points[k][2] + b[2]) / 2;
    while (i < k && points[i + 1][2] <= milieu - FENETRE / 2) i++;
    j = Math.max(j, k + 1);
    while (j < points.length - 1 && points[j][2] < milieu + FENETRE / 2) j++;
    return distance(points[i], points[j]) / (points[j][2] - points[i][2]) > ROULE;
  });
}

// Garde la forme à 8 m près (Douglas-Peucker), pour un fichier léger.
function alleger(points) {
  const garder = new Set([0, points.length - 1]), pile = [[0, points.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop(), A = points[a], B = points[b], c = Math.cos(A[0] * rad), k = rad * 6371008.8;
    const bx = (B[1] - A[1]) * c * k, by = (B[0] - A[0]) * k, l = bx * bx + by * by;
    let pire = 8, ou = 0;
    for (let i = a + 1; i < b; i++) {
      const x = (points[i][1] - A[1]) * c * k, y = (points[i][0] - A[0]) * k, r = l ? Math.min(1, Math.max(0, (x * bx + y * by) / l)) : 0;
      const e = Math.hypot(x - r * bx, y - r * by);
      if (e > pire) { pire = e; ou = i; }
    }
    if (ou) { garder.add(ou); pile.push([a, ou], [ou, b]); }
  }
  return points.filter((_, i) => garder.has(i)).map(([la, lo]) => [Number(la.toFixed(5)), Number(lo.toFixed(5))]);
}

// Parties successives : { pied, km, debut, fin, lignes }. « pied » veut dire à pied ou à l'arrêt : l'appli ne sait pas les distinguer.
export function analyser(morceaux) {
  const pas = []; // un par intervalle entre deux points
  morceaux.forEach((points, m) => allures(points).forEach((roule, k) => pas.push({ m, k, roule, a: points[k], b: points[k + 1] })));
  const duree = (l) => l.at(-1).b[2] - l[0].a[2];
  for (let i = 0; i < pas.length;) { // un sursaut du GPS pendant une marche ne fait pas rouler
    let j = i;
    while (j < pas.length && pas[j].roule === pas[i].roule) j++;
    const l = pas.slice(i, j);
    if (l[0].roule && i && j < pas.length && duree(l) < BREF) for (const p of l) p.roule = false;
    i = j;
  }
  const suites = [];
  for (const p of pas) { const s = suites.at(-1); if (s && s.roule === p.roule) s.pas.push(p); else suites.push({ roule: p.roule, pas: [p] }); }
  suites.forEach((s, i) => { // un feu rouge ou un court ralentissement reste en voiture
    const bord = i === 0 || i === suites.length - 1;
    s.pied = !s.roule && duree(s.pas) >= (bord ? LENT_AU_BORD : LENT);
  });
  if (suites.every((s) => !s.roule)) suites.forEach((s) => { s.pied = true; });
  const parties = [];
  for (const s of suites) { const d = parties.at(-1); if (d && d.pied === s.pied) d.pas.push(...s.pas); else parties.push({ pied: s.pied, pas: [...s.pas] }); }
  return {
    v: 1,
    parties: parties.map(({ pied, pas: l }) => {
      const lignes = [];
      for (const p of l) { const d = lignes.at(-1); if (d && d.m === p.m) d.points.push(p.b); else lignes.push({ m: p.m, points: [p.a, p.b] }); }
      const metres = l.reduce((s, p) => s + distance(p.a, p.b), 0);
      return { pied, km: Math.round(metres / 10) / 100, debut: new Date(l[0].a[2] * 1000).toISOString(), fin: new Date(l.at(-1).b[2] * 1000).toISOString(), lignes: lignes.map((x) => alleger(x.points)) };
    }),
  };
}

export const kmVehicule = (trace) => Math.round(trace.parties.reduce((s, p) => s + (p.pied ? 0 : p.km), 0) * 10) / 10;
export const nombrePoints = (trace) => trace.parties.reduce((s, p) => s + p.lignes.reduce((n, l) => n + l.length, 0), 0);

// Vérifie un tracé venu de l'extérieur et n'en garde que les champs connus. Renvoie null s'il est illisible.
export function verifierTrace(t) {
  const date = (d) => typeof d === "string" && d.length < 30 && !Number.isNaN(Date.parse(d));
  const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
  const partie = (p) => p && typeof p.pied === "boolean" && Number.isFinite(p.km) && p.km >= 0 && date(p.debut) && date(p.fin) && Array.isArray(p.lignes) && p.lignes.every((l) => Array.isArray(l) && l.length && l.every(point));
  if (t?.v !== 1 || !Array.isArray(t.parties) || !t.parties.length || t.parties.length > 500 || !t.parties.every(partie) || nombrePoints(t) > MAX_POINTS) return null;
  return { v: 1, parties: t.parties.map(({ pied, km, debut, fin, lignes }) => ({ pied, km, debut, fin, lignes })) };
}

// Met le tracé à plat dans un cadre, pour le dessiner sans fond de carte.
export function dessiner(trace, largeur = 320, hauteur = 220, marge = 12) {
  const tous = trace.parties.flatMap((p) => p.lignes.flat()), bornes = (i) => tous.reduce(([a, b], p) => [Math.min(a, p[i]), Math.max(b, p[i])], [Infinity, -Infinity]);
  const [s, n] = bornes(0), [o, e] = bornes(1), c = Math.cos(((s + n) / 2) * rad), l = (e - o) * c, h = n - s;
  const k = Math.min((largeur - 2 * marge) / (l || 1e-9), (hauteur - 2 * marge) / (h || 1e-9), 1e6);
  const x = (p) => ((largeur - l * k) / 2 + (p[1] - o) * c * k).toFixed(1), y = (p) => ((hauteur - h * k) / 2 + (n - p[0]) * k).toFixed(1);
  const chemin = (p) => p.lignes.map((q) => "M" + q.map((r) => x(r) + " " + y(r)).join("L")).join("");
  return { chemins: trace.parties.map((p) => ({ pied: p.pied, d: chemin(p) })), depart: [x(tous[0]), y(tous[0])], arrivee: [x(tous.at(-1)), y(tous.at(-1))] };
}
