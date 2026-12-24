// Prochains rendez-vous d'un agenda au format iCal, lu par son adresse secrète.
// Seuls l'heure et le lieu en sortent : ni titre, ni description, ni invités.
const JOUR = 86400000, SEMAINE = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

// Décalage d'un fuseau à un instant donné, en millisecondes.
const horloges = new Map();
function decalage(fuseau, ms) {
  let h = horloges.get(fuseau);
  if (!h) {
    const o = { hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" };
    try { h = new Intl.DateTimeFormat("en-US", { ...o, timeZone: fuseau }); } catch { h = new Intl.DateTimeFormat("en-US", { ...o, timeZone: "Europe/Paris" }); }
    horloges.set(fuseau, h);
  }
  const p = Object.fromEntries(h.formatToParts(ms).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
// « mur » : l'heure lue sur place, rangée comme si elle était en UTC.
const enInstant = (mur, fuseau) => { const essai = mur - decalage(fuseau, mur); return mur - decalage(fuseau, essai); };

function lireDate(valeur, params) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?/.exec(valeur);
  if (!m) return null;
  const fuseau = m[7] ? "UTC" : /TZID="?([^";:]+)/i.exec(params)?.[1] || "Europe/Paris", mur = Date.UTC(m[1], m[2] - 1, m[3], m[4] || 0, m[5] || 0, m[6] || 0);
  return { journee: !m[4], mur, fuseau, ms: enInstant(mur, fuseau) };
}
const duree = (t) => { const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(t || ""); return m ? (((Number(m[1] || 0) * 7 + Number(m[2] || 0)) * 24 + Number(m[3] || 0)) * 60 + Number(m[4] || 0)) * 60000 : 0; };
const texte = (t) => t.replace(/\\n/gi, ", ").replace(/\\([,;\\])/g, "$1").replace(/\s+/g, " ").replace(/( ?, ?)+/g, ", ").replace(/^, |, $/g, "").trim();

function lireEvenement(bloc) {
  const e = { sauf: [] };
  const alarme = bloc.indexOf("BEGIN:VALARM");
  for (const ligne of (alarme < 0 ? bloc : bloc.slice(0, alarme) + bloc.slice(bloc.lastIndexOf("END:VALARM"))).replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    const m = /^([A-Z-]+)((?:;[^:;"]+(?:"[^"]*")?)*):(.*)$/.exec(ligne);
    if (!m) continue;
    const [, nom, params, valeur] = m;
    if (nom === "DTSTART") e.debut = lireDate(valeur, params);
    else if (nom === "DTEND") e.fin = lireDate(valeur, params);
    else if (nom === "DURATION") e.duree = duree(valeur);
    else if (nom === "RECURRENCE-ID") e.remplace = lireDate(valeur, params);
    else if (nom === "EXDATE") e.sauf.push(...valeur.split(",").map((v) => lireDate(v, params)?.ms));
    else if (nom === "RRULE") e.regle = Object.fromEntries(valeur.split(";").map((x) => x.split("=")));
    else if (nom === "LOCATION") e.lieu = texte(valeur);
    else if (nom === "UID") e.uid = valeur;
    else if (nom === "STATUS") e.annule = valeur === "CANCELLED";
  }
  return e;
}

// Le jour (minuit, heure sur place) fait-il partie de la répétition ?
function tombe(regle, depart, jour) {
  const d = new Date(jour), d0 = new Date(depart), n = Math.round((jour - depart) / JOUR), pas = Number(regle.INTERVAL) || 1, jours = regle.BYDAY?.split(",");
  const mois = (d.getUTCFullYear() - d0.getUTCFullYear()) * 12 + d.getUTCMonth() - d0.getUTCMonth(), nom = SEMAINE[d.getUTCDay()], q = d.getUTCDate();
  if (n < 0) return false;
  if (regle.BYMONTH && !regle.BYMONTH.split(",").includes(String(d.getUTCMonth() + 1))) return false;
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  const rang = (j) => { const m = /^([+-]?\d+)?([A-Z]{2})$/.exec(j); return m?.[2] === nom && (!m[1] || (Number(m[1]) > 0 ? Math.ceil(q / 7) === Number(m[1]) : Math.ceil((dernier - q + 1) / 7) === -Number(m[1]))); };
  const dansMois = () => (regle.BYMONTHDAY ? regle.BYMONTHDAY.split(",").some((x) => (Number(x) > 0 ? Number(x) : dernier + 1 + Number(x)) === q) : jours ? jours.some(rang) : q === d0.getUTCDate());
  switch (regle.FREQ) {
    case "DAILY": return n % pas === 0 && (!jours || jours.includes(nom));
    case "WEEKLY": { const lundi = (x) => x - ((new Date(x).getUTCDay() + 6) % 7) * JOUR; return Math.round((lundi(jour) - lundi(depart)) / JOUR / 7) % pas === 0 && (jours ? jours.includes(nom) : d.getUTCDay() === d0.getUTCDay()); }
    case "MONTHLY": return mois % pas === 0 && dansMois();
    case "YEARLY": return mois % (12 * pas) === 0 && dansMois();
    default: return false;
  }
}
function repetitions(e, de, a) {
  const { mur, fuseau } = e.debut, heure = mur % JOUR, depart = mur - heure, r = e.regle, fin = r.UNTIL ? lireDate(r.UNTIL, "TZID=" + fuseau) : null, dates = [];
  const limite = fin ? (fin.journee ? fin.ms + JOUR - 1 : fin.ms) : Infinity;
  const premier = Math.floor((de - JOUR) / JOUR) * JOUR;
  let reste = r.COUNT ? Number(r.COUNT) : Infinity;
  // Avec un nombre de répétitions, il faut compter depuis le début.
  for (let jour = r.COUNT ? depart : Math.max(depart, premier); jour <= a + JOUR && reste > 0; jour += JOUR) {
    if (!tombe(r, depart, jour)) continue;
    reste--;
    const ms = enInstant(jour + heure, fuseau);
    if (ms >= de && ms <= a && ms <= limite) dates.push(ms);
  }
  return dates;
}

// Rendez-vous avec un lieu, dont le début est entre deux instants. Un lien de visio n'est pas un lieu.
export function rendezVous(ics, de, a) {
  const retenus = [], jourDe = new Date(de - JOUR).toISOString().slice(0, 10).replaceAll("-", ""), jourA = new Date(a + JOUR).toISOString().slice(0, 10).replaceAll("-", "");
  for (let i = ics.indexOf("BEGIN:VEVENT"); i >= 0;) {
    const f = ics.indexOf("END:VEVENT", i);
    if (f < 0) break;
    const bloc = ics.slice(i, f), d = /\nDTSTART[^:\r\n]*:(\d{8})/.exec(bloc)?.[1];
    i = ics.indexOf("BEGIN:VEVENT", f);
    // Un agenda garde des années de rendez-vous : on ne lit en détail que ceux qui peuvent servir.
    if (!d || d > jourA && !bloc.includes("RECURRENCE-ID") || (d < jourDe && !/\n(RRULE|RECURRENCE-ID)/.test(bloc))) continue;
    const e = lireEvenement(bloc);
    if (e.debut) retenus.push(e);
  }
  const remplaces = new Set(retenus.filter((e) => e.remplace).map((e) => e.uid + e.remplace.ms)), sortie = [];
  for (const e of retenus) {
    if (e.annule || e.debut.journee || !e.lieu || /^(https?:|www\.)/i.test(e.lieu) || /^(microsoft teams|google meet|zoom|skype|t[ée]l[ée]phone|visio)/i.test(e.lieu)) continue;
    const longueur = e.fin ? e.fin.ms - e.debut.ms : e.duree || 0;
    const dates = e.regle && !e.remplace ? repetitions(e, de, a).filter((ms) => !e.sauf.includes(ms) && !remplaces.has(e.uid + ms)) : [e.debut.ms].filter((ms) => ms >= de && ms <= a);
    for (const ms of dates) sortie.push({ debut: new Date(ms).toISOString(), fin: longueur > 0 ? new Date(ms + longueur).toISOString() : null, lieu: e.lieu.slice(0, 300) });
  }
  return sortie.sort((x, y) => x.debut.localeCompare(y.debut));
}
