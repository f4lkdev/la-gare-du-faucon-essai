// Fournisseur de calcul : TomTom. Pour en changer, écrire un autre fichier avec les mêmes fonctions, puis le brancher dans worker.js.
//   pret(env)                                        → la clé est-elle là ?
//   chercher(env, texte, pres)                       → [{ nom, adresse, lat, lon }]
//   trajet(env, { de, vers, mode, partir, arriver }) → { minutes, km }   mode : "voiture", "scooter" ou "pied"
const API = "https://api.tomtom.com", MODES = { voiture: "car", scooter: "motorcycle", pied: "pedestrian" };

export function creerTomTom({ Refus }) {
  // L'adresse appelée contient la clé et des lieux personnels : elle n'est jamais écrite dans le journal.
  async function appeler(env, chemin, champs, relance = true) {
    let r;
    try { r = await fetch(API + chemin + "?" + new URLSearchParams({ ...champs, key: env.CLE_TOMTOM }), { signal: AbortSignal.timeout(12000) }); }
    catch { throw new Refus(504, "Le service d'itinéraire ne répond pas. Réessaie dans un instant."); }
    if (r.ok) try { return await r.json(); } catch { throw new Refus(502, "Le service d'itinéraire a répondu de travers. Réessaie dans un instant."); }
    if (r.status === 429 && relance) { // limite par seconde, 5 par défaut chez TomTom
      await new Promise((ok) => setTimeout(ok, 1100));
      return appeler(env, chemin, champs, false);
    }
    const code = (await r.json().catch(() => ({}))).detailedError?.code || "";
    console.error("TomTom", r.status, code);
    if (r.status === 401 || r.status === 403) throw new Refus(502, "La clé TomTom est refusée, ou le quota gratuit est atteint.");
    if (r.status === 429) throw new Refus(503, "Trop de calculs à la suite. Réessaie dans un instant.");
    if (code === "NO_ROUTE_FOUND" || code === "MAP_MATCHING_FAILURE") throw new Refus(422, "Aucun itinéraire trouvé.");
    throw Object.assign(new Refus(502, "Le service d'itinéraire a refusé la demande."), { demande: r.status === 400 });
  }

  return {
    pret: (env) => Boolean(env.CLE_TOMTOM),

    async chercher(env, texte, pres) {
      const d = await appeler(env, `/search/2/search/${encodeURIComponent(texte)}.json`, { limit: 4, countrySet: "FR", language: "fr-FR", ...(pres && { lat: pres.lat, lon: pres.lon }) });
      return (d.results || []).filter((x) => x.position).map((x) => ({ nom: x.poi?.name || "", adresse: x.address?.freeformAddress || "", lat: x.position.lat, lon: x.position.lon }));
    },

    async trajet(env, { de, vers, mode, partir, arriver }) {
      const chemin = `/routing/1/calculateRoute/${de.lat},${de.lon}:${vers.lat},${vers.lon}/json`;
      const champs = { travelMode: MODES[mode], routeType: "fastest", traffic: "true" }, date = (ms) => new Date(ms).toISOString().slice(0, 19) + "Z";
      const heure = arriver > Date.now() ? { arriveAt: date(arriver) } : partir > Date.now() ? { departAt: date(partir) } : {};
      let d;
      try { d = await appeler(env, chemin, { ...champs, ...heure }); }
      catch (e) { // l'heure voulue peut être intenable : on calcule alors avec un départ immédiat
        if (!e.demande || !heure.arriveAt) throw e;
        d = await appeler(env, chemin, champs);
      }
      const s = d.routes?.[0]?.summary;
      if (!Number.isFinite(s?.travelTimeInSeconds)) throw new Refus(422, "Aucun itinéraire trouvé.");
      return { minutes: Math.ceil(s.travelTimeInSeconds / 60), km: Math.round((s.lengthInMeters || 0) / 100) / 10 };
    },
  };
}
