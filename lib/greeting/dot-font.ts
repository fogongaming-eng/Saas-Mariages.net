// Police de points du calendrier (fichier pur, testé seul) : sept lignes, comme les sept jours d'une colonne.
// Capitales et lettres hautes sur sept lignes, minuscules sur les cinq du bas ; « # » allume une case.

const GLYPHS: Record<string, string[]> = {
  B: ['###.', '#..#', '#..#', '###.', '#..#', '#..#', '###.'],
  C: ['.###', '#...', '#...', '#...', '#...', '#...', '.###'],
  H: ['#..#', '#..#', '#..#', '####', '#..#', '#..#', '#..#'],
  S: ['.###', '#...', '#...', '.##.', '...#', '...#', '###.'],
  a: ['....', '....', '.##.', '...#', '.###', '#..#', '.###'],
  c: ['....', '....', '.###', '#...', '#...', '#...', '.###'],
  e: ['....', '....', '.##.', '#..#', '####', '#...', '.###'],
  i: ['#', '.', '#', '#', '#', '#', '#'],
  j: ['.#', '..', '.#', '.#', '.#', '.#', '#.'],
  l: ['#', '#', '#', '#', '#', '#', '#'],
  n: ['....', '....', '###.', '#..#', '#..#', '#..#', '#..#'],
  o: ['....', '....', '.##.', '#..#', '#..#', '#..#', '.##.'],
  r: ['...', '...', '#.#', '##.', '#..', '#..', '#..'],
  s: ['....', '....', '.###', '#...', '.##.', '...#', '###.'],
  t: ['.#.', '.#.', '###', '.#.', '.#.', '.#.', '..#'],
  u: ['....', '....', '#..#', '#..#', '#..#', '#..#', '.###'],
  v: ['.....', '.....', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
  '0': ['.##.', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.'],
  '4': ['#..#', '#..#', '#..#', '####', '...#', '...#', '...#'],
  ' ': ['.', '.', '.', '.', '.', '.', '.'],
};

/** Les cases allumées d'un mot, colonne par colonne, et sa largeur (une colonne vide entre deux lettres). */
export function wordPixels(word: string): { width: number; cells: [column: number, row: number][] } {
  const cells: [number, number][] = [];
  let x = 0;
  [...word].forEach((char, index) => {
    const glyph = GLYPHS[char];
    if (!glyph) throw new Error(`Lettre absente de la police de points : ${char}`);
    if (index > 0) x += 1;
    glyph.forEach((line, row) => [...line].forEach((pixel, column) => { if (pixel === '#') cells.push([x + column, row]); }));
    x += glyph[0]!.length;
  });
  return { width: x, cells };
}

/** Première colonne du mot dans un calendrier de `weeks` colonnes : centré, jamais sur la première colonne. */
export function wordOffset(width: number, weeks: number): number {
  return Math.max(1, Math.floor((weeks - width) / 2));
}
