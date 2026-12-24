// Écran « Y aller ». La borne, le domicile et la voiture garée restent sur ce téléphone.
import { REGLAGES, lienMarche, lienWaze, point } from "./calcul.js";

const $ = (id) => document.getElementById(id);
const dire = (id, texte, ok) => { $(id).textContent = texte; $(id).className = "etat" + (ok === undefined ? "" : ok ? " ok" : " non"); };
const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", " h ");
const jour = (iso) => (new Date(iso).toDateString() === new Date().toDateString() ? "" : new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) + " à ");
const duree = (n) => (n < 60 ? n + " min" : Math.floor(n / 60) + " h" + (n % 60 ? " " + String(n % 60).padStart(2, "0") : ""));
const NOMS = { scooter: "Scooter", autopartage: "Autopartage" };

// --- Ce qui reste sur le téléphone ---

const lireMemoire = () => { try { return JSON.parse(localStorage.getItem("route")) || {}; } catch { return {}; } };
let memoire = lireMemoire();
function retenir(plus) {
  memoire = { ...lireMemoire(), ...plus };
  try { localStorage.setItem("route", JSON.stringify(memoire)); return true; } catch { return false; }
}

async function api(chemin, corps) {
  let r;
  try { r = await fetch("/api/route/" + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }); }
  catch { throw new Error("Pas de connexion. Réessaie dans un instant."); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error("Entre d'abord ton code dans La Gare, puis reviens ici.");
  if (!r.ok) throw new Error(d.erreur || "Erreur " + r.status);
  return d;
}

const maPosition = () => new Promise((ok, non) => {
  if (!navigator.geolocation) return non(new Error("Ce téléphone ne donne pas sa position. Écris ton adresse de départ."));
  navigator.geolocation.getCurrentPosition(
    (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, precision: Math.round(p.coords.accuracy) }),
    (e) => non(new Error(e.code === 1 ? "La position est bloquée. Autorise-la pour La Gare dans les réglages de Chrome, ou écris ton adresse de départ." : "Position introuvable. Réessaie dehors, ou écris ton adresse de départ.")),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
});
async function trouver(texte, pres) {
  const { lieux } = await api("lieu", { texte, pres: point(pres) });
  if (!lieux.length) throw new Error(`Aucun lieu trouvé pour « ${texte} ». Ajoute la ville.`);
  return lieux;
}
const nomLieu = (l) => [l.nom, l.adresse].filter(Boolean).join(", ");

// --- Voiture garée ---

function montrerGaree() {
  const g = memoire.garee;
  $("garee").hidden = !g; $("garer").textContent = g ? "Je me gare à un nouvel endroit" : "Je me gare ici";
  if (g) { $("gareeTitre").textContent = `Voiture garée depuis ${jour(g.quand)}${heure(g.quand)}`; $("gareeVoir").href = lienMarche(g); }
}
$("garer").addEventListener("click", async () => {
  $("garer").disabled = true; dire("etat", "Lecture de ta position…");
  try {
    const p = await maPosition();
    if (!retenir({ garee: { ...p, quand: new Date().toISOString() } })) throw new Error("Ce téléphone refuse de garder la position.");
    perimer(); montrerGaree(); dire("etat", `Place retenue, à ${p.precision} m près.`, true);
  } catch (e) { dire("etat", e.message, false); }
  $("garer").disabled = false;
});
$("gareeFin").addEventListener("click", () => { retenir({ garee: null }); perimer(); montrerGaree(); dire("etat", "C'est noté, la voiture est rendue.", true); });

// --- Calcul ---

let numero = 0, dernier = null; // dernier : départ et lieux déjà trouvés, pour changer de destination sans tout relire
function perimer() { numero++; dernier = null; $("resultat").hidden = true; $("calculer").disabled = false; }
$("form").addEventListener("input", () => { perimer(); dire("etat", ""); });

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const vers = $("vers").value.trim(), de = $("de").value.trim();
  if (!vers) { dire("etat", "Écris où tu vas.", false); $("vers").focus(); return; }
  if ($("rdv").validity.badInput) { dire("etat", "Complète la date et l'heure du rendez-vous, ou efface-les.", false); $("rdv").focus(); return; }
  perimer(); const n = numero;
  $("calculer").disabled = true; dire("etat", de ? "Recherche des adresses…" : "Lecture de ta position…");
  try {
    const depart = de ? (await trouver(de))[0] : await maPosition();
    const lieux = await trouver(vers, depart);
    if (n !== numero) return;
    dernier = { depart, lu: Date.now(), lieux, precision: de ? 0 : depart.precision, nomDepart: de ? nomLieu(depart) : "" };
    $("lieux").replaceChildren(...lieux.map((l, i) => new Option(nomLieu(l), i)));
    await calculer(0);
  } catch (x) { if (n === numero) { dire("etat", x.message, false); $("calculer").disabled = false; } }
});
$("lieux").addEventListener("change", () => calculer(Number($("lieux").value)));

async function calculer(i) {
  const n = ++numero, d = dernier, vers = d.lieux[i];
  $("calculer").disabled = true; $("options").replaceChildren(); $("conseil").textContent = ""; dire("etat", "Calcul des trajets…");
  $("resultat").hidden = false; // la liste des lieux reste utilisable si ce calcul échoue
  try {
    if (!d.nomDepart && Date.now() - d.lu > 120000) { // il a pu bouger depuis
      const p = await maPosition();
      if (n !== numero) return;
      Object.assign(d, { depart: p, precision: p.precision, lu: Date.now() });
    }
    const { depart, precision, nomDepart } = d;
    const avecRetour = $("retour").checked;
    if (avecRetour && !memoire.maison) { $("reglages").open = true; throw new Error("Pour compter le retour, ajoute « Chez moi » dans les réglages."); }
    if (avecRetour && memoire.garee && !memoire.borne) { $("reglages").open = true; throw new Error("Pour compter le retour, ajoute ta borne dans les réglages."); }
    const r = await api("calcul", {
      de: point(depart), vers: point(vers), voiture: point(memoire.garee), borne: point(memoire.borne), retour: avecRetour ? point(memoire.maison) : null,
      acces: memoire.acces || "pied", reglages: memoire.reglages, rdv: $("rdv").value ? new Date($("rdv").value).toISOString() : null,
    });
    if (n !== numero) return;
    montrer(r, vers);
    const avis = ["Résultat prêt.", nomDepart && "Départ : " + nomDepart + ".", precision > 200 && `Ta position n'est connue qu'à ${precision} m près.`, !memoire.garee && !memoire.borne && "Ajoute ta borne dans les réglages pour comparer avec l'autopartage."];
    dire("etat", avis.filter(Boolean).join(" "));
    $("resultat").scrollIntoView({ block: "start" });
  } catch (x) { if (n === numero) dire("etat", x.message, false); }
  finally { if (n === numero) $("calculer").disabled = false; }
}

const el = (nom, texte = "", classe = "") => { const x = document.createElement(nom); x.textContent = texte; if (classe) x.className = classe; return x; };
function ligne(e) {
  const l = el("li"); l.append(el("span", e.quoi + (e.mode === "pied" ? ", à pied" : e.mode === "scooter" && e.quoi !== "Route" ? ", en scooter" : "")), el("span", (e.km ? String(e.km).replace(".", ",") + " km, " : "") + duree(e.minutes)));
  return l;
}
function total(nom, minutes) { const l = ligne({ quoi: nom, minutes }); l.className = "total"; return l; }
const bouton = (texte, href) => { const a = el("a", texte, "bouton"); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };

function montrer({ options, conseil }, vers) {
  const rdv = Boolean($("rdv").value);
  $("conseil").textContent = !conseil ? "" : conseil.egal ? "Les deux se valent, à moins de 5 minutes près." : `Prends ${conseil.mode === "scooter" ? "le scooter" : "l'autopartage"}, tu gagnes ${duree(conseil.gain)}.`;
  $("options").replaceChildren(...options.map((o) => {
    const c = el("article", "", "option"); c.append(el("h3", NOMS[o.mode]));
    if (o.erreur) { c.append(el("p", o.erreur, "doux")); return c; }
    c.append(el("p", rdv && !o.presse ? `Pars ${jour(o.partir) ? jour(o.partir) : "à "}${heure(o.partir)}` : `Arrivée vers ${heure(o.arriver)}`, "heure"));
    if (o.presse) c.append(el("p", o.retard ? `Même en partant maintenant, tu aurais ${duree(o.retard)} de retard.` : "Pars maintenant : ta marge est entamée.", "alerte"));
    const l = el("ul"); l.append(...o.etapes.map(ligne), total(o.retour || o.retourErreur ? "Aller" : "Total", o.total));
    if (o.retour) l.append(...o.retour.etapes.map(ligne), total("Retour, estimé", o.retour.total));
    if (o.retourErreur) l.append(el("li", "Retour non calculé : " + o.retourErreur));
    const liens = el("div", "", "liens");
    if (o.mode === "scooter") liens.append(bouton("Guider avec Waze", lienWaze(vers, true)));
    else {
      if (memoire.garee) liens.append(bouton("Rejoindre la voiture", lienMarche(memoire.garee)));
      else liens.append(memoire.acces === "scooter" ? bouton("Aller à la borne avec Waze", lienWaze(memoire.borne, true)) : bouton("Aller à la borne à pied", lienMarche(memoire.borne)));
      liens.append(bouton("Dans la voiture, guider avec Waze", lienWaze(vers, false)));
    }
    c.append(l, liens); return c;
  }));
}

// --- Réglages ---

function montrerReglages() {
  for (const k of ["borne", "maison"]) { $(k).value = memoire[k]?.texte || ""; $(k + "Trouvee").textContent = memoire[k] ? "Trouvé : " + nomLieu(memoire[k]) : ""; }
  $("acces").value = memoire.acces || "pied";
  for (const k in REGLAGES) $("t-" + k).value = memoire.reglages?.[k] ?? REGLAGES[k];
}
$("formReglages").addEventListener("submit", async (e) => {
  e.preventDefault();
  const reglages = {}, plus = { acces: $("acces").value, reglages };
  for (const k in REGLAGES) {
    const t = $("t-" + k).value.trim(), v = Number(t);
    if (!t || !Number.isInteger(v) || v < 0 || v > 180) { dire("etatReglages", "Écris un nombre de minutes entre 0 et 180.", false); $("t-" + k).focus(); return; }
    reglages[k] = v;
  }
  const b = $("formReglages").querySelector(".principal"); b.disabled = true; dire("etatReglages", "Recherche des adresses…");
  try {
    for (const k of ["borne", "maison"]) {
      const texte = $(k).value.trim();
      plus[k] = !texte ? null : texte === memoire[k]?.texte ? memoire[k] : { ...(await trouver(texte))[0], texte };
    }
    if (!retenir(plus)) throw new Error("Ce téléphone refuse de garder les réglages.");
    perimer(); montrerReglages(); dire("etatReglages", "Réglages gardés sur ce téléphone.", true);
  } catch (x) { dire("etatReglages", x.message, false); }
  b.disabled = false;
});

// --- Ouverture : le carnet peut donner la destination, après le # pour qu'elle n'aille pas au serveur ---

const recu = new URLSearchParams(location.hash.slice(1)).get("vers");
if (recu) { $("vers").value = recu.slice(0, 300); history.replaceState(null, "", location.pathname); }
montrerGaree(); montrerReglages();
