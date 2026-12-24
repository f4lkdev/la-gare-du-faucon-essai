// Faux service d'itinéraire : durée tirée de la distance. Utilisé par les tests et par l'essai local.
import { distance } from "../public/route/calcul.js";
const LIEUX = [["Gare de Lyon", "Place Louis-Armand, 75012 Paris", 48.8443, 2.3735], ["Mairie de Boulogne", "26 avenue André-Morizet, 92100 Boulogne-Billancourt", 48.8352, 2.2411], ["Borne d'essai", "1 rue de Rivoli, 75004 Paris", 48.8555, 2.3605], ["Maison d'essai", "Place de la République, 75003 Paris", 48.8674, 2.3636]];
const VITESSE = { car: 18, motorcycle: 25, pedestrian: 4.5 }; // km/h

export function creerFauxTomTom() {
  const f = { appels: [], panne: null };
  f.repondre = async (url) => {
    const u = new URL(url);
    if (u.hostname !== "api.tomtom.com") return null;
    f.appels.push(u);
    const p = f.panne?.(u);
    if (p) return Response.json({ detailedError: { code: p.code, message: p.code } }, { status: p.statut });
    const q = /^\/search\/2\/search\/(.+)\.json$/.exec(u.pathname);
    if (q) {
      const mots = decodeURIComponent(q[1]).toLowerCase(), l = LIEUX.filter(([n]) => n.toLowerCase().includes(mots.split(",")[0]));
      return Response.json({ results: (l.length ? l : mots.includes("inconnu") ? [] : LIEUX.slice(0, 2)).map(([name, freeformAddress, lat, lon]) => ({ poi: { name }, address: { freeformAddress }, position: { lat, lon } })) });
    }
    const m = /^\/routing\/1\/calculateRoute\/([\d.-]+),([\d.-]+):([\d.-]+),([\d.-]+)\/json$/.exec(u.pathname).slice(1).map(Number);
    const metres = distance({ lat: m[0], lon: m[1] }, { lat: m[2], lon: m[3] }) * 1.3;
    return Response.json({ routes: [{ summary: { lengthInMeters: Math.round(metres), travelTimeInSeconds: Math.round((metres / 1000 / VITESSE[u.searchParams.get("travelMode")]) * 3600) } }] });
  };
  return f;
}
