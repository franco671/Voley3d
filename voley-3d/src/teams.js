export const NATIONS = [
  { id: 'arg', name: 'Argentina', code: 'ARG', flag: '🇦🇷', color: 0x38bdf8, accent: 0xffffff, rating: 90 },
  { id: 'bra', name: 'Brasil', code: 'BRA', flag: '🇧🇷', color: 0xfacc15, accent: 0x16a34a, rating: 92 },
  { id: 'ita', name: 'Italia', code: 'ITA', flag: '🇮🇹', color: 0x2563eb, accent: 0xffffff, rating: 91 },
  { id: 'fra', name: 'Francia', code: 'FRA', flag: '🇫🇷', color: 0x1d4ed8, accent: 0xef4444, rating: 90 },
  { id: 'pol', name: 'Polonia', code: 'POL', flag: '🇵🇱', color: 0xdc2626, accent: 0xffffff, rating: 91 },
  { id: 'usa', name: 'EE.UU.', code: 'USA', flag: '🇺🇸', color: 0x1e3a8a, accent: 0xef4444, rating: 88 },
  { id: 'jpn', name: 'Japón', code: 'JPN', flag: '🇯🇵', color: 0xbe123c, accent: 0xffffff, rating: 87 },
  { id: 'ger', name: 'Alemania', code: 'GER', flag: '🇩🇪', color: 0x1e293b, accent: 0xfacc15, rating: 85 },

  { id: 'esp', name: 'España', code: 'ESP', flag: '🇪🇸', color: 0xdc2626, accent: 0xfacc15, rating: 83 },
  { id: 'srb', name: 'Serbia', code: 'SRB', flag: '🇷🇸', color: 0x991b1b, accent: 0x3b82f6, rating: 86 },
  { id: 'ned', name: 'Países Bajos', code: 'NED', flag: '🇳🇱', color: 0xf97316, accent: 0xffffff, rating: 84 },
  { id: 'can', name: 'Canadá', code: 'CAN', flag: '🇨🇦', color: 0xef4444, accent: 0xffffff, rating: 84 },
  { id: 'cub', name: 'Cuba', code: 'CUB', flag: '🇨🇺', color: 0x1d4ed8, accent: 0xef4444, rating: 85 },
  { id: 'slo', name: 'Eslovenia', code: 'SLO', flag: '🇸🇮', color: 0x0ea5e9, accent: 0x16a34a, rating: 86 },
  { id: 'tur', name: 'Turquía', code: 'TUR', flag: '🇹🇷', color: 0xe11d48, accent: 0xffffff, rating: 82 },
  { id: 'mex', name: 'México', code: 'MEX', flag: '🇲🇽', color: 0x15803d, accent: 0xef4444, rating: 80 },

  { id: 'chi', name: 'Chile', code: 'CHI', flag: '🇨🇱', color: 0xdc2626, accent: 0x1d4ed8, rating: 79 },
  { id: 'col', name: 'Colombia', code: 'COL', flag: '🇨🇴', color: 0xeab308, accent: 0x1d4ed8, rating: 79 },
  { id: 'uru', name: 'Uruguay', code: 'URU', flag: '🇺🇾', color: 0x0284c7, accent: 0x0f172a, rating: 78 },
  { id: 'per', name: 'Perú', code: 'PER', flag: '🇵🇪', color: 0xef4444, accent: 0xffffff, rating: 78 },
  { id: 'aus', name: 'Australia', code: 'AUS', flag: '🇦🇺', color: 0xeab308, accent: 0x15803d, rating: 81 },
  { id: 'kor', name: 'Corea', code: 'KOR', flag: '🇰🇷', color: 0xe11d48, accent: 0x1e293b, rating: 81 },
  { id: 'chn', name: 'China', code: 'CHN', flag: '🇨🇳', color: 0xb91c1c, accent: 0xfacc15, rating: 82 },
  { id: 'iri', name: 'Irán', code: 'IRI', flag: '🇮🇷', color: 0x16a34a, accent: 0xef4444, rating: 83 },

  { id: 'egy', name: 'Egipto', code: 'EGY', flag: '🇪🇬', color: 0x991b1b, accent: 0xfacc15, rating: 78 },
  { id: 'bel', name: 'Bélgica', code: 'BEL', flag: '🇧🇪', color: 0xb91c1c, accent: 0xfacc15, rating: 81 },
  { id: 'cze', name: 'Chequia', code: 'CZE', flag: '🇨🇿', color: 0x2563eb, accent: 0xef4444, rating: 80 },
  { id: 'bul', name: 'Bulgaria', code: 'BUL', flag: '🇧🇬', color: 0x15803d, accent: 0xffffff, rating: 82 },
  { id: 'ukr', name: 'Ucrania', code: 'UKR', flag: '🇺🇦', color: 0xfacc15, accent: 0x2563eb, rating: 81 },
  { id: 'por', name: 'Portugal', code: 'POR', flag: '🇵🇹', color: 0x991b1b, accent: 0x16a34a, rating: 80 },
  { id: 'swe', name: 'Suecia', code: 'SWE', flag: '🇸🇪', color: 0x2563eb, accent: 0xfacc15, rating: 79 },
  { id: 'nor', name: 'Noruega', code: 'NOR', flag: '🇳🇴', color: 0xbe123c, accent: 0x1e3a8a, rating: 83 }
];

export function getNationById(id) {
  return NATIONS.find((n) => n.id === id) || NATIONS[0];
}

export function getNationStats(nation) {
  const r = nation?.rating ?? 82;
  const norm = Math.max(0, Math.min(1, (r - 78) / 14));
  return {
    speedMult: 0.94 + norm * 0.12,   // 0.94 .. 1.06
    jumpMult: 0.96 + norm * 0.08,    // 0.96 .. 1.04
    powerMult: 0.94 + norm * 0.12    // 0.94 .. 1.06
  };
}
