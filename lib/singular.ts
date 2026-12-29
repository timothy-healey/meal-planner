const IRREGULAR: Record<string, string> = { leaves: 'leaf', halves: 'half', loaves: 'loaf' };

/** One lower-case word without its plural ending. */
export const singular = (w: string) =>
  IRREGULAR[w]
  ?? (/(?:ss|us|is)$/.test(w) ? w
    : w.replace(/ies$/, 'y').replace(/(o|sh|ch|x)es$/, '$1').replace(/s$/, ''));
