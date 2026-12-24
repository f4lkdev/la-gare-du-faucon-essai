// Calcul des temps porte à porte. Aucun appel réseau : utilisé par le serveur, la page et les tests.
export const REGLAGES = { prise: 10, garer: 10, rendre: 10, garerScooter: 3, marge: 10 }; // minutes
export const ACCES = ["pied", "scooter"];
const MINUTE = 60000;

export const point = (p) => (p && [p.lat, p.lon].every(Number.isFinite) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? { lat: p.lat, lon: p.lon } : null);

// Distance à vol d'oiseau, en mètres.
export function distance(a, b) {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}

const somme = (etapes) => etapes.reduce((t, e) => t + e.minutes, 0);

// Une option devient une heure de départ, ou une heure d'arrivée s'il n'y a pas de rendez-vous ou s'il est trop tard.
export function assembler({ mode, etapes, retour = null, rdv = null, marge, maintenant }) {
  const total = somme(etapes), ideal = rdv === null ? maintenant : rdv - (marge + total) * MINUTE;
  const partir = Math.max(ideal, maintenant), arriver = partir + total * MINUTE;
  return {
    mode, etapes, total, retour: retour && { etapes: retour, total: somme(retour) },
    partir: new Date(partir).toISOString(), arriver: new Date(arriver).toISOString(),
    // Trop tard pour garder la marge, puis trop tard tout court.
    presse: rdv !== null && ideal < maintenant, retard: rdv === null ? 0 : Math.max(0, Math.ceil((arriver - rdv) / MINUTE)),
  };
}

// La plus rapide, retour compris s'il est demandé. Pas de conseil si un retour manque. À moins de 5 minutes près, les deux se valent.
export function conseiller(options) {
  const bonnes = options.filter((o) => !o.erreur);
  if (bonnes.length < 2 || bonnes.some((o) => o.retourErreur)) return null;
  const duree = (o) => o.total + (o.retour?.total || 0), [a, b] = [...bonnes].sort((x, y) => duree(x) - duree(y));
  return { mode: a.mode, gain: duree(b) - duree(a), egal: duree(b) - duree(a) < 5 };
}

export function lienWaze(p, scooter) {
  return `https://waze.com/ul?ll=${p.lat},${p.lon}&navigate=yes${scooter ? "&vehicle_type=motorcycle" : ""}`;
}
export function lienMarche(p) {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=walking`;
}
