// Lecture et nettoyage d'un partage. Utilisé par la page et par le serveur.

// Retire la ponctuation de fin de phrase, mais garde une parenthèse ouverte dans le lien.
export function nettoyer(lien) {
  let l = lien;
  for (;;) {
    const fin = l.slice(-1);
    if (/[,.;:!?»\]}]/.test(fin)) l = l.slice(0, -1);
    else if (fin === ")" && l.split(")").length > l.split("(").length) l = l.slice(0, -1);
    else return l;
  }
}

export function extraireLien(champs) {
  for (const champ of champs) {
    const trouve = String(champ || "").match(/https?:\/\/[^\s<>"']+/i);
    if (!trouve) continue;
    try { return new URL(nettoyer(trouve[0])).href; } catch { /* champ suivant */ }
  }
  return "";
}

// Un lien tapé à la main n'a pas toujours son « https:// » : on l'ajoute, s'il n'y a rien d'autre dans le champ.
export function completerLien(champ) {
  const texte = String(champ || "").trim();
  return extraireLien([texte, /^([\w-]+\.)+[a-z]{2,}([/?#]\S*)?$/i.test(texte) ? "https://" + texte : ""]);
}

const PLATEFORMES = {
  "instagram.com": "Instagram", "tiktok.com": "TikTok", "vm.tiktok.com": "TikTok",
  "facebook.com": "Facebook", "fb.watch": "Facebook", "x.com": "X", "twitter.com": "X",
};

// Miniatures : uniquement le serveur d'images de YouTube, pour un identifiant déjà contrôlé.
export const adresseMiniature = (video, taille) => `https://i.ytimg.com/vi/${video}/${taille}.jpg`;
export const miniatureSure = (adresse) => /^https:\/\/i\.ytimg\.com\/vi\/[\w-]{11}\/(maxresdefault|hqdefault)\.jpg$/.test(adresse || "");
export const estVertical = (lien) => { try { return new URL(lien).pathname.startsWith("/shorts/"); } catch { return false; } };

export function identifier(lien) {
  let u;
  try { u = new URL(lien); } catch { return { plateforme: "", video: "" }; }
  const hote = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const valide = (id) => (/^[\w-]{11}$/.test(id || "") ? id : "");
  if (hote === "youtu.be") return { plateforme: "YouTube", video: valide(u.pathname.split("/")[1]) };
  if (hote === "youtube.com") {
    const [, type, id] = u.pathname.split("/");
    return { plateforme: "YouTube", video: valide(["shorts", "live", "embed"].includes(type) ? id : u.searchParams.get("v")) };
  }
  return { plateforme: PLATEFORMES[hote] || "Autre", video: "" };
}

// Enlève les marqueurs de suivi, pour reconnaître deux partages du même lien.
export function simplifierLien(lien) {
  const u = new URL(lien);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("lien refusé");
  for (const cle of [...u.searchParams.keys()]) {
    if (/^(utm_.*|si|is|fbclid|igsh|igshid|gclid|feature|mibextid)$/i.test(cle)) u.searchParams.delete(cle);
  }
  u.hash = "";
  return u.href;
}

export function nettoyerTitre(titre) {
  const propre = String(titre || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/^\s*\(\d+\)\s*/, "")
    .replace(/\s+-\s+YouTube\s*$/i, "")
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " ")
    .replace(/\s+/g, " ").trim();
  return propre.length > 150 ? propre.slice(0, 149).trimEnd() + "…" : propre;
}

export function lirePartage(recherche) {
  const p = new URLSearchParams(recherche);
  const titre = p.get("title") || "", texte = p.get("text") || "", url = p.get("url") || "";
  const lien = extraireLien([url, texte, titre]);
  // Sans lien, le texte partagé devient une note au lieu d'être perdu.
  return { recu: Boolean(titre || texte || url), titre: nettoyerTitre(titre), lien, note: lien ? "" : texte.trim() };
}

// Compare deux noms sans tenir compte des accents, des majuscules et de la ponctuation.
export function cleNom(nom) {
  const texte = String(nom || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return texte.replace(/[^\p{L}\p{N}]+/gu, " ").trim() || texte.trim();
}
