"use strict";
// Lit ce que le menu Partager transmet. Aucune connexion, aucun enregistrement.
(function (global) {
  function extraireLien(champs) {
    for (const champ of champs) {
      const trouve = String(champ || "").match(/https?:\/\/[^\s<>"']+/i);
      if (!trouve) continue;
      try { return new URL(trouve[0].replace(/[),.;!»]+$/, "")).href; } catch { /* champ suivant */ }
    }
    return "";
  }

  function identifier(lien) {
    let u;
    try { u = new URL(lien); } catch { return { plateforme: "", video: "" }; }
    const hote = u.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
    const valide = (id) => (/^[\w-]{11}$/.test(id || "") ? id : "");
    if (hote === "youtu.be") return { plateforme: "YouTube", video: valide(u.pathname.split("/")[1]) };
    if (hote === "youtube.com") {
      const [, type, id] = u.pathname.split("/");
      return { plateforme: "YouTube", video: valide(["shorts", "live", "embed"].includes(type) ? id : u.searchParams.get("v")) };
    }
    const autres = { "instagram.com": "Instagram", "tiktok.com": "TikTok", "vm.tiktok.com": "TikTok", "facebook.com": "Facebook", "fb.watch": "Facebook", "x.com": "X", "twitter.com": "X" };
    return { plateforme: autres[hote] || "Autre", video: "" };
  }

  function lirePartage(recherche) {
    const p = new URLSearchParams(recherche);
    const titre = p.get("title") || "", texte = p.get("text") || "", url = p.get("url") || "";
    const lien = extraireLien([url, texte, titre]);
    return { recu: Boolean(titre || texte || url), titre, texte, url, lien, ...identifier(lien) };
  }

  global.Partage = { lirePartage };
  if (typeof module !== "undefined") module.exports = { lirePartage };
})(typeof window !== "undefined" ? window : globalThis);
