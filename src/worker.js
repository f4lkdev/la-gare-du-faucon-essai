// Petit serveur de La Gare : garde la clé Notion et range les partages dans Sources.
import { adresseMiniature, identifier, nettoyerTitre, simplifierLien } from "../public/partage.js";
import { blocsNote, creerBibliotheque } from "./bibliotheque.js";
import { creerMorceaux } from "./morceaux.js";
import { creerCarnet } from "./carnet.js";
import { creerAchats } from "./achats.js";
import { BASES_EQUIPEMENT, creerEquipement } from "./equipement.js";
import { creerNotesRapides } from "./notes-rapides.js";
import { BASES_PROJETS, creerProjets } from "./projets.js";
import { BASES_ROBERT, creerRobert } from "./robert.js";
import { cheminListe, creerGestionUnivers, enMorceaux, enTexte, texteBrut } from "./univers.js";

const NOTION = "https://api.notion.com/v1";
const VERSION_NOTION = "2026-12-01";
const COOKIE = "__Host-gare";
const DUREE = 180 * 24 * 3600; // secondes
const INTENTIONS = ["À étudier", "À tester", "À réutiliser", "À surveiller", "Juste garder"];

class Refus extends Error {
  constructor(statut, message) { super(message); this.statut = statut; }
}

const octets = (t) => new TextEncoder().encode(t);
const json = (donnees, statut = 200, entetes = {}) => new Response(JSON.stringify(donnees), {
  status: statut,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...entetes },
});

// --- Accès réservé à David ---

const cleHmac = (code) => crypto.subtle.importKey("raw", octets(code), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const hex = (tampon) => [...new Uint8Array(tampon)].map((o) => o.toString(16).padStart(2, "0")).join("");
const depuisHex = (t) => new Uint8Array((t.match(/../g) || []).map((p) => parseInt(p, 16)));

async function creerSession(code) {
  const fin = String(Math.floor(Date.now() / 1000) + DUREE);
  return fin + "." + hex(await crypto.subtle.sign("HMAC", await cleHmac(code), octets("session:" + fin)));
}

async function sessionValide(requete, code) {
  const brut = (requete.headers.get("Cookie") || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  const [, fin, signature] = /^(\d{1,12})\.([0-9a-f]{64})$/.exec(brut?.slice(COOKIE.length + 1) || "") || [];
  if (!fin || Number(fin) < Date.now() / 1000) return false;
  return crypto.subtle.verify("HMAC", await cleHmac(code), depuisHex(signature), octets("session:" + fin));
}

// Compare sans laisser deviner le code par le temps de réponse.
async function codeCorrect(essai, code) {
  const cle = await cleHmac(code);
  return crypto.subtle.verify("HMAC", cle, await crypto.subtle.sign("HMAC", cle, octets(essai)), octets(code));
}

async function lireCorps(requete, maximum = 20000) {
  if (requete.headers.get("Origin") !== new URL(requete.url).origin) throw new Refus(403, "Origine refusée.");
  if (!(requete.headers.get("Content-Type") || "").startsWith("application/json")) throw new Refus(415, "Format refusé.");
  const texte = await requete.text();
  if (texte.length > maximum) throw new Refus(413, "Le texte est trop long.");
  let corps;
  try { corps = JSON.parse(texte); } catch { throw new Refus(400, "Données illisibles."); }
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) throw new Refus(400, "Données illisibles.");
  return corps;
}

// --- Notion ---

async function notion(env, chemin, corps, methode = corps ? "POST" : "GET") {
  let reponse;
  try {
    reponse = await fetch(NOTION + chemin, {
      method: methode,
      headers: { Authorization: "Bearer " + env.NOTION_TOKEN, "Notion-Version": VERSION_NOTION, "Content-Type": "application/json" },
      body: corps ? JSON.stringify(corps) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch { throw new Refus(504, "Notion ne répond pas. Réessaie dans un instant."); }
  if (reponse.ok) return reponse.json();
  const detail = await reponse.json().catch(() => ({}));
  console.error("Notion", reponse.status, detail.code, detail.message);
  if (reponse.status === 401) throw new Refus(502, "La clé Notion est refusée.");
  if (reponse.status === 404) {
    if (chemin.startsWith("/data_sources/" + env.UNIVERS_ID)) throw new Refus(502, "La Gare n'a pas accès à la base Univers. Ajoute-la à la connexion Notion « La Gare ».");
    if (env.ACHATS_ID && chemin.startsWith("/data_sources/" + env.ACHATS_ID)) throw new Refus(502, "La Gare n'a pas accès à la base Achats. Dans Notion, ajoute « Achats & veille prix » à la connexion « La Gare ».");
    if (env.NOTES_ID && (chemin.startsWith("/data_sources/" + env.NOTES_ID) || corps?.parent?.data_source_id === env.NOTES_ID)) throw new Refus(502, "La Gare n'a pas accès aux notes. Dans Notion, ajoute « Notes rapides (à classer) » à la connexion « La Gare ».");
    const baseConnue = [...BASES_ROBERT, ...BASES_PROJETS, ...BASES_EQUIPEMENT].find((b) => env[b.cle] && (chemin.startsWith("/data_sources/" + env[b.cle]) || corps?.parent?.data_source_id === env[b.cle]));
    if (baseConnue) throw new Refus(502, `La Gare n'a pas accès à la base « ${baseConnue.nom} ». Dans Notion, ajoute-la à la connexion « La Gare ».`);
    if (chemin.startsWith("/data_sources/")) throw new Refus(502, "La Gare n'a pas accès à la base Sources.");
    throw new Refus(502, "Élément introuvable dans Notion. Rouvre La Gare.");
  }
  if (reponse.status === 429) throw new Refus(503, "Notion est occupé. Réessaie dans un instant.");
  throw new Refus(502, "Notion a refusé la demande (" + (detail.code || reponse.status) + ").");
}

const univers = creerGestionUnivers({ notion, Refus });
const bibliotheque = creerBibliotheque({ notion, Refus });
const chercherMorceaux = creerMorceaux({ Refus });
const achats = creerAchats({ notion, Refus });
const equipement = creerEquipement({ notion, Refus });
const notesRapides = creerNotesRapides({ notion, Refus });
const robert = creerRobert({ notion, Refus });
const projets = creerProjets({ notion, Refus });
const repondreCarnet = creerCarnet({ notion, Refus });

async function chercherDoublon(env, lien, video) {
  const filtres = [...new Set([lien, simplifierLien(lien)])].map((l) => ({ property: "URL", url: { equals: l } }));
  if (video) filtres.push({ property: "ID source", rich_text: { equals: video } });
  const { results } = await notion(env, cheminListe(env.SOURCES_ID, ["Titre", "Statut"]), { filter: { or: filtres }, page_size: 1 });
  if (!results?.length) return null;
  const p = results[0];
  return { titre: texteBrut(p.properties?.Titre?.title) || "Sans titre", statut: p.properties?.Statut?.select?.name || "", url: p.url };
}

// Titre et chaîne donnés publiquement par YouTube. L'adresse est fixe : seul l'identifiant, déjà contrôlé, change.
async function infosYouTube(video) {
  if (!video) return {};
  try {
    const cible = encodeURIComponent("https://www.youtube.com/watch?v=" + video);
    const r = await fetch("https://www.youtube.com/oembed?format=json&url=" + cible, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return {};
    const d = await r.json();
    return { titre: nettoyerTitre(d.title), chaine: String(d.author_name || "").slice(0, 200) };
  } catch { return {}; }
}

// La grande image n'existe pas pour toutes les vidéos ; l'image moyenne existe toujours.
async function trouverMiniature(video) {
  if (!video) return "";
  const grande = adresseMiniature(video, "maxresdefault");
  try {
    const r = await fetch(grande, { method: "HEAD", signal: AbortSignal.timeout(3000) });
    if (r.ok) return grande;
  } catch { /* image moyenne */ }
  return adresseMiniature(video, "hqdefault");
}

function verifierLien(valeur) {
  try {
    if (typeof valeur !== "string" || valeur.length > 2000) throw 0;
    simplifierLien(valeur);
    return new URL(valeur).href;
  } catch { throw new Refus(400, "Ce lien n'est pas valable."); }
}

function listeDeNoms(valeur, maximum) {
  if (valeur === undefined) return [];
  if (!Array.isArray(valeur) || valeur.length > maximum) throw new Refus(400, "Trop de choix sélectionnés.");
  const noms = valeur.map((v) => (typeof v === "string" ? v.replace(/,/g, " ").replace(/\s+/g, " ").trim() : ""));
  if (noms.some((n) => !n || n.length > 60)) throw new Refus(400, "Un nom est vide ou trop long.");
  return [...new Set(noms)];
}

const enChoix = (noms) => ({ multi_select: noms.map((name) => ({ name })) });

// --- Demandes de la page ---

const options = async (env) => ({ univers: await univers.lister(env), intentions: INTENTIONS });

async function apercu(env, valeur) {
  const lien = verifierLien(valeur);
  const { plateforme, video } = identifier(lien);
  const [doublon, infos, miniature] = await Promise.all([chercherDoublon(env, lien, video), infosYouTube(video), trouverMiniature(video)]);
  return { plateforme, doublon, titre: infos.titre || "", chaine: infos.chaine || "", miniature };
}

async function envoyer(env, corps) {
  const lien = verifierLien(corps.lien);
  const { plateforme, video } = identifier(lien);
  const intentions = listeDeNoms(corps.intentions, INTENTIONS.length);
  if (intentions.some((i) => !INTENTIONS.includes(i))) throw new Refus(400, "Intention inconnue.");
  const note = typeof corps.note === "string" ? corps.note.trim() : "";
  if (note.length > 10000) throw new Refus(400, "La note est trop longue.");

  const { domaines, playlists } = await univers.classer(env, corps.choix);
  const [doublon, infos, miniature] = await Promise.all([chercherDoublon(env, lien, video), infosYouTube(video), trouverMiniature(video)]);
  if (doublon) return json({ erreur: "Cette source est déjà dans Notion.", doublon }, 409);

  const titre = nettoyerTitre(corps.titre) || infos.titre || "Source sans titre (" + (plateforme || "lien") + ")";
  const page = await notion(env, "/pages", {
    parent: { type: "data_source_id", data_source_id: env.SOURCES_ID },
    ...(miniature && { cover: { type: "external", external: { url: miniature } } }),
    properties: {
      Titre: { title: enTexte(titre) },
      URL: { url: simplifierLien(lien) },
      Statut: { select: { name: "À traiter" } },
      Plateforme: { select: { name: plateforme } },
      "ID source": { rich_text: enTexte(video) },
      "Chaîne / auteur": { rich_text: enTexte(infos.chaine) },
      Domaine: enChoix(domaines),
      "Étiquettes": enChoix(intentions),
      Playlist: enChoix(playlists),
      ...(note && { Notes: { rich_text: enMorceaux(note) } }), // copie pour la recherche
    },
    children: note ? blocsNote("David", "au partage", note) : [],
  });
  return json({ url: page.url, titre }, 201);
}

async function connecter(requete, env) {
  const { code } = await lireCorps(requete);
  if (typeof code !== "string" || !(await codeCorrect(code.trim(), env.CODE_ACCES))) throw new Refus(401, "Code incorrect.");
  return json({ ok: true }, 200, {
    "Set-Cookie": `${COOKIE}=${await creerSession(env.CODE_ACCES)}; Path=/; Max-Age=${DUREE}; HttpOnly; Secure; SameSite=Strict`,
  });
}

async function repondre(requete, env) {
  const url = new URL(requete.url);
  const route = requete.method + " " + url.pathname;
  if (!env.NOTION_TOKEN || !env.SOURCES_ID || !env.UNIVERS_ID) throw new Refus(500, "Configuration : il manque NOTION_TOKEN, SOURCES_ID ou UNIVERS_ID dans Cloudflare.");
  const codeAssezLong = (env.CODE_ACCES || "").length >= 24;
  if (!codeAssezLong) throw new Refus(500, "Configuration : CODE_ACCES manque ou fait moins de 24 caractères.");
  if (route === "POST /api/connexion") return connecter(requete, env);
  if (!(await sessionValide(requete, env.CODE_ACCES))) throw new Refus(401, "Connexion nécessaire.");
  if (route === "GET /api/options") return json(await options(env));
  if (route === "GET /api/apercu") return json(await apercu(env, url.searchParams.get("lien")));
  if (route === "POST /api/univers") return json(await univers.creer(env, await lireCorps(requete)), 201);
  if (route === "POST /api/univers/modifier") return json(await univers.modifier(env, await lireCorps(requete)));
  if (route === "GET /api/bibliotheque") return json(await bibliotheque.lister(env, url.searchParams.get("suite")));
  if (route === "GET /api/notes") return json(await bibliotheque.lireNotes(env, url.searchParams.get("id")));
  if (route === "POST /api/notes") return json(await bibliotheque.ajouterNote(env, await lireCorps(requete)), 201);
  if (route === "POST /api/notes/modifier") return json(await bibliotheque.modifierNote(env, await lireCorps(requete)));
  if (route === "GET /api/morceaux") return json(await chercherMorceaux(url.searchParams.get("q")));
  if (route === "POST /api/sources") return envoyer(env, await lireCorps(requete));
  if (route === "GET /api/achats") return json(await achats.lister(env));
  if (route === "GET /api/achats/produit") return json(await achats.lireLien(url.searchParams.get("lien")));
  if (route === "POST /api/achats") return json(await achats.creer(env, await lireCorps(requete)), 201);
  if (route === "POST /api/achats/modifier") return json(await achats.modifier(env, await lireCorps(requete)));
  if (route === "GET /api/equipement") return json(await equipement.lister(env));
  if (route === "POST /api/equipement") return json(await equipement.creer(env, await lireCorps(requete)), 201);
  if (route === "POST /api/equipement/modifier") return json(await equipement.modifier(env, await lireCorps(requete, 60000)));
  if (route === "GET /api/notes-rapides") return json(await notesRapides.lister(env));
  if (route === "GET /api/notes-rapides/lire") return json(await notesRapides.ouvrir(env, url.searchParams.get("id")));
  if (route === "POST /api/notes-rapides") return json(await notesRapides.creer(env, await lireCorps(requete, 45000)), 201);
  if (route === "POST /api/notes-rapides/modifier") return json(await notesRapides.modifier(env, await lireCorps(requete, 45000)));
  if (route === "GET /api/projets") return json(await projets.lister(env));
  if (route === "GET /api/robert") return json(await robert.lister(env));
  if (route === "GET /api/robert/lire") return json(await robert.ouvrir(env, url.searchParams.get("id")));
  if (route === "POST /api/robert") return json(await robert.creer(env, await lireCorps(requete, 45000)), 201);
  if (route === "POST /api/robert/niveau") return json(await robert.noter(env, await lireCorps(requete)));
  const carnet = url.pathname.startsWith("/api/carnet/") && (await repondreCarnet(env, requete, url, { json, lireCorps }));
  if (carnet) return carnet;
  throw new Refus(404, "Adresse inconnue.");
}

// Secours : le partage arrive ici si le service worker n'est pas encore actif. Rien n'est lu ni gardé sans connexion.
async function recevoirPartage(requete) {
  const vers = (chemin, champs) => Response.redirect(new URL(chemin + "?" + new URLSearchParams(champs), requete.url).href, 303);
  let f;
  try { f = await requete.formData(); } catch { return vers("/", {}); }
  if ([...f.getAll("images"), ...f.getAll("traces")].some((x) => typeof x !== "string" && x.size)) return vers("/carnet/", { perdu: "1" });
  return vers("/", Object.fromEntries(["title", "text", "url"].map((c) => [c, String(f.get(c) || "").slice(0, 4000)])));
}

export default {
  async fetch(requete, env) {
    if (requete.method === "POST" && new URL(requete.url).pathname === "/partager") return recevoirPartage(requete);
    if (!/^\/api(\/|$)/.test(new URL(requete.url).pathname)) return env.ASSETS.fetch(requete);
    try { return await repondre(requete, env); }
    catch (e) {
      if (e instanceof Refus) return json({ erreur: e.message }, e.statut);
      console.error("Erreur imprévue", e?.message);
      return json({ erreur: "Erreur imprévue dans La Gare." }, 500);
    }
  },
};
