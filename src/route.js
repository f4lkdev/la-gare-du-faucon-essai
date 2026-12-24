// Module « Y aller » : compare scooter et autopartage porte à porte. Rien n'est enregistré, ni ici ni dans Notion.
import { ACCES, REGLAGES, assembler, conseiller, distance, point } from "../public/route/calcul.js";

const MINUTE = 60000;

export function creerRoute({ fournisseur, Refus }) {
  const lieu = (p, quoi) => { const x = point(p); if (!x) throw new Refus(400, quoi + " : position illisible."); return x; };
  const facultatif = (p, quoi) => (p == null ? null : lieu(p, quoi));

  async function chercher(env, corps) {
    const texte = typeof corps.texte === "string" ? corps.texte.trim() : "";
    if (!texte || texte.length > 300) throw new Refus(400, "Écris une adresse ou un lieu.");
    const c = /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/.exec(texte), direct = c && point({ lat: Number(c[1]), lon: Number(c[2]) });
    return { lieux: direct ? [{ nom: "Point sur la carte", adresse: texte, ...direct }] : await fournisseur.chercher(env, texte, point(corps.pres)) };
  }

  async function calculer(env, corps, maintenant = Date.now()) {
    const de = lieu(corps.de, "Départ"), vers = lieu(corps.vers, "Destination");
    const voiture = facultatif(corps.voiture, "Voiture"), borne = facultatif(corps.borne, "Borne"), maison = facultatif(corps.retour, "Retour");
    const acces = corps.acces ?? "pied";
    if (!ACCES.includes(acces)) throw new Refus(400, "Moyen d'accès inconnu.");
    const r = { ...REGLAGES };
    for (const k in r) if (corps.reglages?.[k] !== undefined) { const v = corps.reglages[k]; if (!Number.isInteger(v) || v < 0 || v > 180) throw new Refus(400, "Un temps doit être entre 0 et 180 minutes."); r[k] = v; }
    let rdv = null;
    if (corps.rdv != null) { rdv = Date.parse(corps.rdv); if (typeof corps.rdv !== "string" || Number.isNaN(rdv)) throw new Refus(400, "Heure du rendez-vous illisible."); }
    if (rdv !== null && rdv < maintenant) throw new Refus(400, "L'heure du rendez-vous est déjà passée.");

    const aller = async (quoi, mode, a, b, heure = {}) => (distance(a, b) < 50 ? { quoi, mode, minutes: 0, km: 0 } : { quoi, mode, ...(await fournisseur.trajet(env, { de: a, vers: b, mode, ...heure })) });
    const fixe = (quoi, minutes) => ({ quoi, minutes });
    const avant = (minutes) => (rdv === null ? {} : { arriver: rdv - (r.marge + minutes) * MINUTE });

    // Les trajets d'une option se suivent : chacun part ou arrive à l'heure donnée par le précédent.
    async function enScooter() {
      return [await aller("Route", "scooter", de, vers, avant(r.garerScooter)), fixe("Se garer", r.garerScooter)];
    }
    async function enVoiture() {
      const route = await aller("Route", "voiture", voiture || borne, vers, avant(r.garer)), garer = fixe("Se garer", r.garer);
      if (voiture) return [await aller("Rejoindre la voiture", "pied", de, voiture, avant(r.garer + route.minutes)), route, garer];
      return [await aller("Aller à la borne", acces, de, borne, avant(r.garer + route.minutes + r.prise)), fixe("Prendre la voiture", r.prise), route, garer];
    }
    async function rentrer(mode, partir) {
      if (mode === "scooter") return [await aller("Rentrer", "scooter", vers, maison, { partir })];
      const route = await aller("Retour à la borne", "voiture", vers, borne, { partir });
      return [route, fixe("Rendre la voiture", r.rendre), await aller("Rentrer", acces, borne, maison, { partir: partir + (route.minutes + r.rendre) * MINUTE })];
    }

    // Une option qui échoue ne cache pas l'autre, et un retour qui échoue ne cache pas l'aller.
    const essayer = async (f) => { try { return await f(); } catch (x) { if (x instanceof Refus) return { erreur: x.message, statut: x.statut }; throw x; } };
    const options = await Promise.all([!voiture && "scooter", (voiture || borne) && "autopartage"].filter(Boolean).map(async (mode) => {
      const etapes = await essayer(mode === "scooter" ? enScooter : enVoiture);
      if (etapes.erreur) return { mode, ...etapes };
      const o = assembler({ mode, etapes, rdv, marge: r.marge, maintenant });
      if (!maison || (mode === "autopartage" && !borne)) return o;
      // L'heure du retour n'est pas connue : une heure sur place, à défaut de mieux.
      const retour = await essayer(() => rentrer(mode, Math.max(rdv ?? 0, Date.parse(o.arriver)) + 60 * MINUTE));
      return retour.erreur ? { ...o, retourErreur: retour.erreur } : assembler({ mode, etapes, retour, rdv, marge: r.marge, maintenant });
    }));
    if (options.every((o) => o.erreur)) throw new Refus(options[0].statut, options[0].erreur);
    return { options: options.map(({ statut, ...o }) => o), conseil: conseiller(options) };
  }

  // Renvoie null si l'adresse n'est pas pour ce module.
  return async function repondreRoute(env, requete, url, { json, lireCorps }) {
    const action = { "POST /api/route/lieu": chercher, "POST /api/route/calcul": calculer }[requete.method + " " + url.pathname];
    if (!action) return null;
    const corps = await lireCorps(requete);
    if (!fournisseur.pret(env)) throw new Refus(503, "Le calcul n'est pas encore branché : il manque la clé du service d'itinéraire dans Cloudflare.");
    return json(await action(env, corps));
  };
}
