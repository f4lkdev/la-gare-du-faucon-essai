// Icônes au trait, dans une grille de 24. La clé est l'emoji gardé dans Notion : rien à changer dans la base.
const TRACES = {
  "⭐": "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.900L12 16.900l-5.2 2.8 1-5.900L3.5 9.700l5.9-.8z",
  "🎧": "M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H5.500A1.5 1.5 0 0 1 4 18.500zM20 15h-3v5h1.500a1.5 1.5 0 0 0 1.5-1.500z",
  "🎹": "M3 5h18v14H3zM9 13v6M15 13v6M7.5 5v8h3V5M13.5 5v8h3V5",
  "💻": "M5 5h14v10H5zM2.5 19h19",
  "🌱": "M12 21v-9M12 12c0-4-3-6-8-6 0 4 3 6 8 6zM12 15c0-4 3-6 8-6 0 4-3 6-8 6z",
  "🎬": "M3.5 10h17v10h-17zM3.5 10L3 6.500l16.5-3 .7 3.400zM8 5.600l2.5 3.200M13.5 4.600L16 7.8",
  "🍽️": "M6 3v5a2.5 2.5 0 0 0 5 0V3M8.5 3v18M17 21v-8M17 13c-2 0-2.5-2-2.5-4.500S15.5 3 17 3z",
  "💼": "M3 8h18v12H3zM9 8V5h6v3M3 13h18M12 12v2",
  "⚽": "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 8l3.8 2.8-1.5 4.400H9.700l-1.5-4.400zM12 8V3M15.8 10.800l4.7-1.600M14.3 15.200l2.9 4M9.7 15.200l-2.9 4M8.2 10.800L3.5 9.2",
  "✈️": "M10.5 13.500L3.5 11l1-1.5 7.5.5 4.5-4.700c1.2-1.2 2.8-1.5 3.3-1s.2 2.1-1 3.300L14 12l.5 7.5-1.5 1zM10.5 13.500l-3 3H5l-1 1 3 1.500L8.5 22l1-1v-2.500l3-3",
  "🍳": "M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 10h20M9.5 7c0-1.5 1-1.5 1-3M13.5 7c0-1.5 1-1.5 1-3",
  "🔧": "M20 7.500a5 5 0 0 1-6.7 5.200L7 19a2.1 2.1 0 0 1-3-3l6.3-6.300A5 5 0 0 1 15.5 3l-2.7 2.7.5 2.5 2.5.5z",
  "📚": "M4 4h4v16H4zM8 4h4v16H8zM12.8 5.300l3.9-1 4 15.4-3.9 1zM4 8h8",
  "🏍️": "M8.5 16.500a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM22.5 16.500a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM5 16.500l3.5-6H15l4 6M8.5 16.500h4L15 10.5 13.5 6H17M8.5 10.500L6 9H3.5",
  "🏠": "M3 11.500L12 4l9 7.500M5.5 9.500V20h13V9.500M10 20v-6h4v6",
  "🎨": "M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.5.2-2.8 2-2.800H18c1.8 0 3-1.3 3-3.500C21 7 17 3 12 3zM7.5 12h.01M9.5 7.800h.01M14.5 7.500h.01M17 11h.01",
  "🎮": "M7.5 7h9a5 5 0 0 1 5 5.500l-.3 3.500a2.5 2.5 0 0 1-4.5 1L15 15H9l-1.7 2a2.5 2.5 0 0 1-4.5-1l-.3-3.500a5 5 0 0 1 5-5.500zM8 9.500v3M6.5 11h3M15 10h.01M17 12h.01",
  "💪": "M2.5 12h2M19.5 12h2M4.5 8.500h3v7h-3zM16.5 8.500h3v7h-3zM7.5 6h2.500v12H7.500zM14 6h2.500v12H14zM10 12h4",
  "📷": "M3 7.500h4.500L9 5h6l1.5 2.500H21V19H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  "🐾": "M12 12c2.5 0 5 2.7 5 5.2 0 1.8-1.3 2.8-2.7 2.8-.9 0-1.5-.5-2.3-.5s-1.4.5-2.3.5C8.3 20 7 19 7 17.2 7 14.7 9.5 12 12 12zM10.5 7a1.7 2.3 0 1 1-3.4 0 1.7 2.3 0 0 1 3.4 0zM16.9 7a1.7 2.3 0 1 1-3.4 0 1.7 2.3 0 0 1 3.4 0zM6.5 12a1.6 2.1 0 1 1-3.2 0 1.6 2.1 0 0 1 3.2 0zM20.7 12a1.6 2.1 0 1 1-3.2 0 1.6 2.1 0 0 1 3.2 0z",
  plus: "M12 5v14M5 12h14",
  loupe: "M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM16 16l5 5",
  lecture: "M8 5l11 7-11 7z",
  boite: "M4 8h16v12H4zM4 8l2-4h12l2 4M10 12h4",
  micro: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.500V21",
  stop: "M7 7h10v10H7z",
  haut: "M12 19V5M6 11l6-6 6 6",
  bas: "M12 5v14M6 13l6 6 6-6",
  crayon: "M4 20l1-4L16.5 4.500l3 3L8 19zM14 7l3 3",
  corbeille: "M4 6.500h16M9 6.500V4h6v2.500M6 6.500l1 14h10l1-14M10 10.500v6M14 10.500v6",
};

// Noms lus par un lecteur d'écran.
export const NOMS = {
  "⭐": "étoile", "🎧": "casque", "🎹": "piano", "💻": "ordinateur", "🌱": "pousse", "🎬": "clap", "🍽️": "couverts",
  "💼": "mallette", "⚽": "ballon", "✈️": "avion", "🍳": "marmite", "🔧": "clé", "📚": "livres", "🏍️": "moto", "🏠": "maison",
  "🎨": "palette", "🎮": "manette", "💪": "haltère", "📷": "appareil photo", "🐾": "patte",
};

export const aUnTrace = (nom) => Object.hasOwn(TRACES, nom);

export function dessinerIcone(nom) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), trace = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "icone"); svg.setAttribute("aria-hidden", "true");
  trace.setAttribute("d", TRACES[aUnTrace(nom) ? nom : "⭐"]);
  svg.append(trace);
  return svg;
}
