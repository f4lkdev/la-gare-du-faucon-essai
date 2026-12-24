// Extraits musicaux de 30 secondes, par la recherche publique de Deezer (usage privé, sans clé).
import { cleNom } from "../public/partage.js";

const EXTRAIT = /^https:\/\/[a-z0-9-]+\.dzcdn\.net\//;

export function creerMorceaux({ Refus }) {
  return async function chercher(valeur) {
    const q = (valeur || "").replace(/\s+/g, " ").trim();
    if (!q || q.length > 200) throw new Refus(400, "Écris un artiste et un titre.");
    let d;
    try {
      const r = await fetch("https://api.deezer.com/search?" + new URLSearchParams({ q, limit: "15" }), { signal: AbortSignal.timeout(8000) });
      d = await r.json();
    } catch { throw new Refus(503, "Deezer ne répond pas. Réessaie dans un instant."); }
    if (!Array.isArray(d?.data)) throw new Refus(503, "Deezer ne répond pas. Réessaie dans un instant.");
    // Deezer propose aussi des noms ressemblants : plus de la moitié des mots doit correspondre, les plus proches d'abord.
    const mots = cleNom(q).split(" ").filter((m) => m.length > 2 || cleNom(q).length < 6);
    const note = (m) => { const t = cleNom(m.artiste + " " + m.titre).split(" "); return mots.filter((x) => t.includes(x)).length; };
    const morceaux = d.data.map((m) => ({ artiste: String(m.artist?.name || ""), titre: String(m.title || ""), album: String(m.album?.title || ""), extrait: String(m.preview || "") }))
      .filter((m) => EXTRAIT.test(m.extrait) && note(m) > mots.length / 2).sort((a, b) => note(b) - note(a)).slice(0, 5);
    return { morceaux, exact: morceaux.length > 0 && note(morceaux[0]) === mots.length };
  };
}
