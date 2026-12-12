// An original wordmark for THUMPER: wide geometric letters, cut open like desert glyphs.
// Drawn on a 100-unit cap height. Each style returns { w, d, fill } per letter: path data,
// stroked unless `fill` is set.

const H = 100;

const STYLES = {
  // A — thin even strokes, every letter broken once
  thin: {
    stroke: 6,
    T: { w: 96, d: `M0 3H96 M48 20V${H}` },
    H: { w: 92, d: `M3 0V${H} M89 0V${H} M24 50H68` },
    U: { w: 96, d: `M3 0V52A45 45 0 0 0 93 52V0` },
    M: { w: 124, d: `M2 ${H}L32 4L62 ${H}L92 4L122 ${H}` },
    P: { w: 80, d: `M3 0V${H} M20 3H46A27 27 0 0 1 46 57H20` },
    E: { w: 80, d: `M3 0V${H} M20 3H80 M20 50H66 M20 97H80` },
    R: { w: 86, d: `M3 0V${H} M20 3H46A27 27 0 0 1 46 57H20 M50 66L84 ${H}` },
  },
  // B — heavier glyphs: solid half-moons and bars
  glyph: {
    stroke: 13,
    T: { w: 100, d: `M0 6.5H100 M50 30V${H}` },
    H: { w: 96, d: `M6.5 0V${H} M89.5 0V${H}`, extra: { fill: true, d: 'M48 41a9 9 0 1 1 0 18a9 9 0 1 1 0-18Z' } },
    U: { w: 100, d: `M6.5 0V50A43.5 43.5 0 0 0 93.5 50V0` },
    M: { w: 130, d: `M4 ${H}L35 6L65 ${H}L95 6L126 ${H}` },
    P: { w: 84, d: `M6.5 0V${H}`, extra: { fill: true, d: 'M24 0H52A30 30 0 0 1 52 60H24Z' } },
    E: { w: 84, d: `M24 6.5H84 M24 50H70 M24 93.5H84 M6.5 0V${H}` },
    R: { w: 92, d: `M6.5 0V${H} M54 70L88 ${H}`, extra: { fill: true, d: 'M24 0H52A30 30 0 0 1 52 60H24Z' } },
  },
  // C — the most abstract: letters reduced to a few marks
  sign: {
    stroke: 7,
    T: { w: 96, d: `M0 3.5H96`, extra: { fill: true, d: 'M42 30h12v70h-12Z' } },
    H: { w: 88, d: `M3.5 0V${H} M84.5 0V${H}`, extra: { fill: true, d: 'M44 44a6 6 0 1 1 0 12a6 6 0 1 1 0-12Z' } },
    U: { w: 96, d: `M3.5 20V52A44.5 44.5 0 0 0 92.5 52V20` },
    M: { w: 124, d: `M2 ${H}L32 18 M62 4L62 ${H} M92 18L122 ${H}` },
    P: { w: 76, d: `M3.5 0V${H} M22 3.5H44A26.5 26.5 0 0 1 44 56.5H22` },
    E: { w: 76, d: `M22 3.5H76 M22 50H60 M22 96.5H76`, extra: { fill: true, d: 'M0 0h7v100h-7Z' } },
    R: { w: 84, d: `M3.5 0V${H} M22 3.5H44A26.5 26.5 0 0 1 44 56.5H22`, extra: { fill: true, d: 'M50 64l9-6 25 42h-14Z' } },
  },
};

/** SVG markup for a word in one of the styles. */
export function wordmarkSVG(word = 'THUMPER', style = 'thin', { color = 'currentColor', gap = 30, title = word } = {}) {
  const s = STYLES[style];
  let x = 0;
  const parts = [];
  for (const ch of word.toUpperCase()) {
    const g = s[ch];
    if (!g) { x += 50; continue; }
    parts.push(`<g transform="translate(${x} 0)"><path d="${g.d}" fill="none" stroke="${color}" stroke-width="${s.stroke}" stroke-linecap="butt" stroke-linejoin="miter"/>${g.extra ? `<path d="${g.extra.d}" fill="${color}"/>` : ''}</g>`);
    x += g.w + gap;
  }
  const w = x - gap;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${w + 8} ${H + 8}" role="img" aria-label="${title}"><title>${title}</title>${parts.join('')}</svg>`;
}

export const WORDMARK_STYLES = Object.keys(STYLES);
