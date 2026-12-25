// Écran « Relevés » : tout se passe sur l'appareil. Dans La Gare, la règle de sécurité de la page (_headers) interdit tout envoi.
import { autoBoxes, banque, bilanMois, chercherCadres, fileName, lireMots, MASQUES, pdfFrom, periode, placer, poser, toLines, zones } from "./decoupe.js";

const $ = (i) => document.getElementById(i), lib = window.pdfjsLib, CLE = "releves-reglages-1", ROLES = ["premiere", "milieu", "derniere"];
let pages = [], fichiers = [], result = null, worker = null, lecture = false;
const say = (el, t, bad) => { el.textContent = t; el.className = bad ? "etat non" : "etat doux"; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), pluriel = (n, un, des) => `${n} ${n > 1 ? des : un}`;
const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };

// --- Réglages, gardés sur cet appareil ---

const reglages = { mots: "", etiquette: "", masques: { ...MASQUES }, modeles: {}, vus: {} }; // modeles : coupes faites à la main ; vus : derniers cadres reconnus
try {
  const lu = JSON.parse(localStorage.getItem(CLE)) || {};
  if (typeof lu.mots === "string") reglages.mots = lu.mots;
  if (typeof lu.etiquette === "string") reglages.etiquette = lu.etiquette.slice(0, 40);
  for (const k of Object.keys(MASQUES)) if (typeof lu.masques?.[k] === "boolean") reglages.masques[k] = lu.masques[k];
  const coupe = (c) => (Number.isFinite(c?.top) && Number.isFinite(c?.bottom) && c.top >= 0 && c.bottom <= 1 && c.top < c.bottom ? { top: c.top, bottom: c.bottom } : null);
  for (const k of ROLES) for (const genre of ["modeles", "vus"]) { const c = coupe(lu[genre]?.[k]); if (c) reglages[genre][k] = c; }
  for (const [ancien, k] of [["premiere", "premiere"], ["suite", "milieu"]]) { const c = coupe(lu.coupes?.[ancien]); if (c) reglages.modeles[k] ??= c; } // première version de l'outil
} catch { /* réglages absents ou abîmés : départ */ }
const garder = () => { try { localStorage.setItem(CLE, JSON.stringify(reglages)); } catch { say($("memoire"), "Ce navigateur ne garde pas les réglages.", true); } };
function afficherReglages() {
  $("words").value = reglages.mots; $("etiquette").value = reglages.etiquette;
  for (const k of Object.keys(MASQUES)) $("m-" + k).checked = reglages.masques[k];
}
afficherReglages();

// Coupe de chaque page : à la main, sinon le modèle réglé à la main, sinon son propre cadre, sinon celui du premier relevé, sinon le dernier reconnu.
function appliquer() {
  const premiers = {};
  for (const p of pages) if (p.keep && p.origine.comment === "cadre" && !premiers[p.role]) premiers[p.role] = p.origine;
  for (const k of ROLES) if (premiers[k]) reglages.vus[k] = { top: premiers[k].top, bottom: premiers[k].bottom };
  for (const p of pages) {
    if (p.bouge) continue;
    const m = reglages.modeles[p.role] || (p.origine.comment === "cadre" ? null : premiers[p.role] || reglages.vus[p.role]);
    Object.assign(p, { agrandie: false }, m ? poser(p, p.origine, m) : p.origine);
  }
  garder();
}

// --- Démarrage : tout est chargé avant le premier fichier, pour marcher hors ligne ---

(async () => {
  try {
    lib.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.js", document.baseURI).href;
    worker = new lib.PDFWorker(); await worker.promise;
    if (!pages.length) say($("state"), "Prêt.");
  } catch { say($("state"), "L'outil n'a pas pu se charger. Recharge la page.", true); }
})();
const openPdf = (data) => lib.getDocument({ data, worker, isEvalSupported: false, enableXfa: false }).promise;
const meter = document.createElement("canvas").getContext("2d");
const part = (s, n, police = "sans-serif") => { meter.font = "100px " + police; const t = meter.measureText(s).width; return t ? meter.measureText(s.slice(0, n)).width / t : 0; };
const masquer = (p) => { p.auto = autoBoxes(p, reglages.masques, reglages.mots, part); p.gone.clear(); };

async function paint(page, width) {
  const vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width }), c = document.createElement("canvas");
  c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: x, viewport: vp }).promise;
  return c;
}
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("image"))), "image/jpeg", q));
function clearResult() { if (!result) return; result.urls.forEach((u) => URL.revokeObjectURL(u)); result = null; $("res").hidden = true; $("out").textContent = ""; say($("mk"), ""); }

// --- Ouverture des fichiers : ils s'ajoutent à ceux déjà ouverts ---

$("file").addEventListener("change", async () => {
  const choisis = [...$("file").files]; $("file").value = "";
  if (!choisis.length || lecture) return;
  lecture = true; $("file").disabled = $("vider").disabled = $("make").disabled = true; clearResult();
  const bad = []; let doublons = 0;
  for (const [i, f] of choisis.entries()) {
    const lues = []; let doc = null;
    try {
      doc = await openPdf(new Uint8Array(await f.arrayBuffer()));
      for (let n = 1; n <= doc.numPages; n++) {
        say($("state"), `Lecture du fichier ${i + 1} sur ${choisis.length}, page ${n} sur ${doc.numPages}…`);
        const page = await doc.getPage(n), vp = page.getViewport({ scale: 1 }), { items, styles } = await page.getTextContent();
        const c = await paint(page, 900), cadres = chercherCadres(c.getContext("2d").getImageData(0, 0, c.width, c.height)), url = URL.createObjectURL(await jpeg(c, 0.8));
        c.width = 0;
        const p = { doc, n, W: vp.width, H: vp.height, url, cadres, mine: [], gone: new Set(), ...toLines(items, vp, lib.Util.transform, styles) };
        Object.assign(p, zones(p)); p.origine = { top: p.top, bottom: p.bottom, comment: p.comment }; masquer(p); lues.push(p);
      }
    } catch (e) {
      bad.push(e?.name === "PasswordException" ? `le fichier ${i + 1} a un mot de passe` : `le fichier ${i + 1} n'a pas pu être lu, il n'est pas ajouté`);
      lues.forEach((p) => URL.revokeObjectURL(p.url)); doc?.destroy(); continue;
    }
    const empreinte = lues.map((p) => p.lines.map((l) => l.t).join("\n")).join("\f");
    if (empreinte.trim() && fichiers.some((x) => x.empreinte === empreinte)) { doublons++; lues.forEach((p) => URL.revokeObjectURL(p.url)); doc.destroy(); continue; }
    placer(lues);
    const fichier = { doc, empreinte, pages: lues, periode: periode(lues), banque: banque(lues) };
    lues.forEach((p) => { p.fichier = fichier; }); fichiers.push(fichier);
  }
  // Dans l'ordre des mois, quel que soit l'ordre de choix.
  fichiers.sort((a, b) => (a.periode?.debut ?? Infinity) - (b.periode?.debut ?? Infinity) || 0);
  pages = fichiers.flatMap((x) => x.pages);
  lecture = false; $("file").disabled = $("vider").disabled = $("make").disabled = false;
  appliquer(); dessinerPages(); resumer(bad, doublons);
  if (pages.length) $("edit").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
});
function vider() {
  clearResult(); pages.forEach((p) => URL.revokeObjectURL(p.url)); fichiers.forEach((x) => x.doc.destroy());
  pages = []; fichiers = []; dessinerPages(); $("mois").textContent = ""; say($("state"), "Prêt.");
}
$("vider").onclick = vider;

const nomMois = (m) => new Date(m + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
function resumer(bad, doublons) {
  const { mois, manquants, doubles } = bilanMois(fichiers.map((x) => x.periode)), lignes = [];
  if (mois.length) lignes.push([[...new Set(fichiers.map((x) => x.banque).filter(Boolean))].map((b) => b + ". ").join("") + "Mois ouverts : " + mois.map(nomMois).join(", ") + "."]);
  if (manquants.length) lignes.push([`Il manque : ${manquants.map(nomMois).join(", ")}. Tu peux l'ajouter avec le bouton du haut.`, true]);
  if (doublons) lignes.push([`${pluriel(doublons, "relevé identique ignoré", "relevés identiques ignorés")}.`]);
  if (doubles.length) lignes.push([`Plusieurs relevés différents pour : ${doubles.map(nomMois).join(", ")}. Vérifie que ce n'est pas un doublon.`, true]);
  $("mois").replaceChildren(...lignes.map(([t, b]) => mk("p", b ? "non" : "", t)));
  const gardees = pages.filter((p) => p.keep).length;
  say($("state"), (pages.length ? `${pluriel(gardees, "page gardée", "pages gardées")} sur ${pages.length}.` : "Aucun relevé ouvert.") + (bad.length ? ` Attention : ${bad.join(", ")}.` : ""), bad.length);
}

// --- Réglages des masques ---

function remasquer() { clearResult(); garder(); pages.forEach((p) => { masquer(p); p.draw(); }); compter(); }
$("words").addEventListener("input", () => { reglages.mots = $("words").value; remasquer(); });
$("etiquette").addEventListener("input", () => { reglages.etiquette = $("etiquette").value.trim(); clearResult(); garder(); });
for (const k of Object.keys(MASQUES)) $("m-" + k).addEventListener("change", () => { reglages.masques[k] = $("m-" + k).checked; remasquer(); });
$("oublier").onclick = () => {
  Object.assign(reglages, { mots: "", etiquette: "", masques: { ...MASQUES }, modeles: {}, vus: {} }); afficherReglages(); clearResult();
  pages.forEach((p) => { p.bouge = false; masquer(p); }); appliquer(); toutDessiner(); compter(); try { localStorage.removeItem(CLE); } catch { /* rien à oublier */ } say($("memoire"), "Réglages oubliés sur cet appareil.");
};
function compter() {
  const n = { comptes: 0, cartes: 0, numeros: 0, mots: 0 };
  for (const p of pages) if (p.keep) p.auto.forEach((b, i) => { if (b.premier && b.genre in n && !p.gone.has(i) && b.y + b.h > p.top && b.y < p.bottom) n[b.genre]++; });
  $("compte").textContent = pages.length ? "Masqué : " + [pluriel(n.comptes, "compte", "comptes"), pluriel(n.cartes, "carte", "cartes"), pluriel(n.numeros, "long numéro", "longs numéros"), pluriel(n.mots, "mot choisi", "mots choisis")].join(", ") + "." : "";
  $("diagnostic").value = diagnostic(n);
}
// Mesures seulement : aucun mot, aucun montant, aucune date du relevé.
const pc = (v) => (v * 100).toFixed(1);
const diagnostic = (n) => [`Relevés : ${fichiers.length} fichiers, ${pages.length} pages, ${lireMots(reglages.mots).length} mots choisis`, `Masques : ${JSON.stringify(n)}`,
  ...pages.map((p) => `f${fichiers.indexOf(p.fichier) + 1} p${p.n} ${p.role} ${Math.round(p.W)}x${Math.round(p.H)} ${p.comment}${p.bouge ? " (à la main)" : ""} garde=${p.keep ? 1 : 0} zone=${pc(p.top)}-${pc(p.bottom)} cadres=[${p.cadres.map((c) => pc(c.top) + "-" + pc(c.bottom)).join(" ")}] reperes=${p.bornes ? pc(p.bornes.top) + "-" + pc(p.bornes.bottom) : "aucun"} lignes=${p.lines.length} ops=${p.ops.length} pas=${p.pas.toFixed(1)} blocs=${p.lines.reduce((s, l) => s + l.it.length, 0)} masques=${p.auto.length}`)].join("\n");
$("copier").onclick = async () => {
  try { await navigator.clipboard.writeText($("diagnostic").value); say($("copie"), "Copié."); } catch { $("diagnostic").select(); say($("copie"), "Copie le texte sélectionné."); }
};

// --- Réglage d'une page ---

function dessinerPages() {
  $("pages").textContent = ""; pages.forEach(build);
  $("edit").hidden = !pages.length; $("vider").hidden = !pages.length;
  $("pickt").textContent = pages.length ? "Ajouter des relevés" : "Choisir mes relevés PDF"; compter();
}
const COMMENT = { cadre: "Cadre trouvé.", texte: "Tableau trouvé.", rien: "Cadre non trouvé : règle les barres." };
const NOMS = { premiere: "premières pages", milieu: "pages du milieu", derniere: "dernières pages" };
const toutDessiner = () => pages.forEach((p) => p.draw());

function build(p, i) {
  const el = mk("div", "page"), head = mk("div", "head"), mois = p.fichier.periode && nomMois(bilanMois([p.fichier.periode]).mois[0]);
  const name = (mois ? mois[0].toUpperCase() + mois.slice(1) + ", page " : fichiers.length > 1 ? `Fichier ${fichiers.indexOf(p.fichier) + 1}, page ` : "Page ") + p.n;
  const lab = mk("label", "keep"), ck = mk("input"); ck.type = "checkbox"; ck.id = "keep" + i; lab.append(ck, "Garder");
  head.append(mk("b", "", name), lab);
  const note = mk("p"), sheet = mk("div", "sheet"), img = mk("img"), ct = mk("div", "cut"), cb = mk("div", "cut"), layer = mk("div");
  img.src = p.url; img.alt = name;
  // Une coupe faite à la main devient le modèle des pages de même place, dans tous les relevés et pour les mois suivants.
  const retenir = () => { reglages.modeles[p.role] = { top: p.top, bottom: p.bottom }; appliquer(); toutDessiner(); compter(); };
  const grip = (key, label) => {
    const g = mk("div", "grip"); let off = 0, bouge = false;
    g.tabIndex = 0; g.setAttribute("role", "slider"); g.setAttribute("aria-label", `${label}, ${name}`); g.setAttribute("aria-orientation", "vertical");
    const set = (v) => { clearResult(); p.bouge = bouge = true; p[key] = key === "top" ? clamp(v, 0, p.bottom - 0.02) : clamp(v, p.top + 0.02, 1); p.draw(); };
    const y = (e) => { const r = sheet.getBoundingClientRect(); return (e.clientY - r.top) / r.height; };
    g.addEventListener("pointerdown", (e) => { g.setPointerCapture(e.pointerId); off = y(e) - p[key]; });
    g.addEventListener("pointermove", (e) => { if (g.hasPointerCapture(e.pointerId)) set(y(e) - off); });
    g.addEventListener("pointerup", () => { if (bouge) retenir(); bouge = false; });
    g.addEventListener("keydown", (e) => { const d = { ArrowUp: -0.005, ArrowDown: 0.005, PageUp: -0.05, PageDown: 0.05 }[e.key]; if (d) { e.preventDefault(); set(p[key] + d); retenir(); bouge = false; } });
    return g;
  };
  const gt = grip("top", "Coupe du haut"), gb = grip("bottom", "Coupe du bas");
  sheet.append(img, layer, ct, cb, gt, gb);
  const tools = mk("div", "tools"), bouton = (t) => { const b = mk("button", "", t); b.type = "button"; return b; };
  const bm = bouton("Masquer un détail"), ba = bouton("Remettre la coupe automatique");
  tools.append(bm, ba); el.append(head, note, sheet, tools); $("pages").append(el);

  p.draw = () => {
    ck.checked = p.keep; el.classList.toggle("off", !p.keep); tools.hidden = !p.keep; ba.hidden = !p.bouge && !reglages.modeles[p.role];
    ct.style.cssText = `top:0;height:${p.top * 100}%`; cb.style.cssText = `top:${p.bottom * 100}%;bottom:0`;
    ct.textContent = p.top > 0.04 ? "Supprimé" : ""; cb.textContent = p.bottom < 0.96 ? "Supprimé" : "";
    for (const [g, k] of [[gt, "top"], [gb, "bottom"]]) { g.style.top = p[k] * 100 + "%"; g.setAttribute("aria-valuenow", Math.round(p[k] * 100)); }
    layer.textContent = "";
    const add = (b, del) => { const d = mk("div", "box"); d.style.cssText = `left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%`; d.title = "Toucher pour enlever"; d.onclick = () => { clearResult(); del(); p.draw(); compter(); }; layer.append(d); };
    p.auto.forEach((b, k) => p.gone.has(k) || add(b, () => p.gone.add(k)));
    p.mine.forEach((b, k) => add(b, () => p.mine.splice(k, 1)));
    const lost = p.ops.filter((l) => !p.keep || (l.y - l.h * 0.8) / p.H < p.top - 0.001 || (l.y + l.h * 0.1) / p.H > p.bottom + 0.001).length, comment = p.bouge ? `Coupe réglée à la main, reprise sur les ${NOMS[p.role]}.` : p.comment === "modele" ? "Même coupe que les autres " + NOMS[p.role] + (p.agrandie ? ", agrandie pour ne perdre aucune opération." : ".") : COMMENT[p.comment];
    const detail = p.keep && !lost && p.bornes && p.bottom < p.bornes.bottom - 0.004;
    if (lost) say(note, `${pluriel(lost, "opération sera supprimée", "opérations seront supprimées")} avec cette coupe.`, true);
    else if (detail) say(note, "Les dernières lignes de détail seront supprimées avec cette coupe.", true);
    else if (!p.keep) say(note, "Aucune opération trouvée ici : la page est laissée de côté. Coche « Garder » pour la reprendre.");
    else if (p.scan) say(note, comment + " Page en image : masque toi-même les numéros et les noms.", true);
    else say(note, `${comment} ${p.ops.length ? pluriel(p.ops.length, "opération gardée", "opérations gardées") + "." : ""}`, !p.bouge && p.comment === "rien");
  };
  ck.onchange = () => { clearResult(); p.keep = ck.checked; compter(); p.draw(); };
  ba.onclick = () => { clearResult(); delete reglages.modeles[p.role]; pages.forEach((q) => { if (q.role === p.role) q.bouge = false; }); appliquer(); toutDessiner(); compter(); };
  const mode = (on) => { sheet.classList.toggle("drawing", on); bm.textContent = on ? "Trace un cadre avec le doigt" : "Masquer un détail"; };
  bm.onclick = () => mode(!sheet.classList.contains("drawing"));
  let s = null;
  const at = (e) => { const r = sheet.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)]; };
  sheet.addEventListener("pointerdown", (e) => { if (!sheet.classList.contains("drawing")) return; clearResult(); sheet.setPointerCapture(e.pointerId); s = at(e); p.mine.push({ x: s[0], y: s[1], w: 0, h: 0 }); });
  sheet.addEventListener("pointermove", (e) => { if (!s) return; const [a, b] = at(e); p.mine[p.mine.length - 1] = { x: Math.min(a, s[0]), y: Math.min(b, s[1]), w: Math.abs(a - s[0]), h: Math.abs(b - s[1]) }; p.draw(); });
  const stop = () => { if (!s) return; s = null; const b = p.mine[p.mine.length - 1]; if (b.w < 0.004 || b.h < 0.002) p.mine.pop(); mode(false); p.draw(); };
  sheet.addEventListener("pointerup", stop); sheet.addEventListener("pointercancel", stop);
  p.draw();
}

// --- Création, contrôle et enregistrement ---

$("make").onclick = async () => {
  const kept = pages.filter((p) => p.keep);
  if (!kept.length) return say($("mk"), "Coche au moins une page à garder.", true);
  clearResult(); $("edit").inert = $("choix").inert = true;
  try {
    const imgs = [];
    for (const [i, p] of kept.entries()) {
      say($("mk"), `Page ${i + 1} sur ${kept.length}…`);
      const c = await paint(await p.doc.getPage(p.n), 1400), x = c.getContext("2d"); x.fillStyle = "#000";
      for (const b of [...p.auto.filter((_, k) => !p.gone.has(k)), ...p.mine]) x.fillRect(Math.floor(b.x * c.width), Math.floor(b.y * c.height), Math.ceil(b.w * c.width) + 1, Math.ceil(b.h * c.height) + 1);
      // Le nom choisi remplace le tien, écrit sur le masque quand il y a la place.
      if (reglages.etiquette) p.auto.forEach((b, k) => {
        if (b.genre !== "mots" || !b.premier || p.gone.has(k)) return;
        const t = Math.min(b.h * c.height * 0.8, 24); x.font = `600 ${t}px sans-serif`; x.textBaseline = "middle"; x.fillStyle = "#fff";
        const place = b.w * c.width - 6, large = x.measureText(reglages.etiquette).width; if (large > place) x.font = `600 ${t * place / large}px sans-serif`;
        if (t * Math.min(1, place / large) >= 9) x.fillText(reglages.etiquette, b.x * c.width + 3, (b.y + b.h / 2) * c.height);
      });
      const titre = [p.fichier.banque || "Relevé", p.fichier.periode && nomMois(bilanMois([p.fichier.periode]).mois[0]), reglages.etiquette, `page ${p.n}`].filter(Boolean).join("  ·  "), bande = 64;
      const y = Math.round(p.top * c.height), h = Math.max(1, Math.round(p.bottom * c.height) - y), k = document.createElement("canvas");
      k.width = c.width; k.height = h + bande;
      const z = k.getContext("2d"); z.fillStyle = "#fff"; z.fillRect(0, 0, k.width, k.height); z.drawImage(c, 0, y, c.width, h, 0, bande, c.width, h); c.width = 0;
      z.fillStyle = "#000"; z.font = "600 28px sans-serif"; z.textBaseline = "middle"; z.fillText(titre, 40, bande / 2, k.width - 80);
      imgs.push({ w: k.width, h: k.height, d: new Uint8Array(await (await jpeg(k, 0.82)).arrayBuffer()) }); k.width = 0;
    }
    // Contrôle : on rouvre le fichier créé et on montre exactement ce qu'il contient.
    const blob = pdfFrom(imgs), urls = [], doc = await openPdf(new Uint8Array(await blob.arrayBuffer())); let text = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n); text += (await pg.getTextContent()).items.length;
      const c = await paint(pg, 1100); urls.push(URL.createObjectURL(await jpeg(c, 0.85))); c.width = 0;
    }
    await doc.destroy();
    if (text || urls.length !== kept.length) throw new Error("contrôle");
    const gardes = [...new Set(kept.map((p) => p.fichier))];
    result = { blob, urls, name: fileName(gardes.map((x) => x.periode), gardes.map((x) => x.banque), reglages.etiquette) };
    urls.forEach((u, i) => { const im = mk("img"); im.src = u; im.alt = "Résultat, page " + (i + 1); $("out").append(im); });
    $("proof").textContent = `Fichier rouvert et contrôlé : ${pluriel(urls.length, "page", "pages")}, aucun texte caché.`;
    say($("mk"), ""); say($("sv"), ""); $("res").hidden = false; $("res").scrollIntoView();
  } catch { say($("mk"), "Le fichier n'a pas pu être créé. Essaie avec moins de pages.", true); }
  finally { $("edit").inert = $("choix").inert = false; }
};
$("save").onclick = async () => {
  if (!result) return;
  const { blob, name } = result;
  if (window.enregistrerFichier) { const r = await window.enregistrerFichier(name, blob); return say($("sv"), r || `Enregistré. Le fichier à envoyer s'appelle ${name}`, r); } // page autonome, hors de La Gare
  const a = mk("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  say($("sv"), `Enregistré dans tes téléchargements. Le fichier à envoyer s'appelle ${name}`);
};
