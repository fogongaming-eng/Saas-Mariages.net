// Vue « galaxie » des fichiers (façon Obsidian) : chaque dossier est un astre, ses fichiers gravitent autour.
// Fichier pur : construction du graphe et disposition par forces (répulsion, ressorts, gravité), testées seules.

export type GalaxyItem = { googleId: string; parentGoogleId: string | null; name: string; kind: string; size: number | null; modifiedAt: string | null; hasThumbnail?: boolean };
export type GalaxyNode = {
  id: string; name: string; kind: string; parent: string | null; size: number | null; modifiedAt: string | null;
  depth: number; children: number; radius: number; x: number; y: number; vx: number; vy: number;
  /** Google fournit une miniature : elle s'affiche dans l'astre quand on s'approche. */
  thumb: boolean;
};
export type GalaxyLink = { source: number; target: number };
export type Galaxy = { nodes: GalaxyNode[]; links: GalaxyLink[]; truncated: boolean };

export const GALAXY_ROOT = '__mon-drive__';
export const GALAXY_LIMIT = 700;

/** Couleur de chaque sorte de fichier : un accent de la charte (`app/tokens.css`), le même dans la liste et la galaxie. */
export const KIND_COLOR_VARS: Record<string, string> = {
  root: '--tactile-iris', folder: '--tactile-yellow', doc: '--tactile-blue', sheet: '--tactile-green', slides: '--tactile-orange',
  pdf: '--tactile-red', image: '--tactile-violet', video: '--tactile-pink', other: '--tactile-dim',
};
/** Valeurs de ces variables, pour le dessin quand la feuille de style ne peut pas être lue. */
export const KIND_COLORS: Record<string, string> = {
  root: '#e9e7f2', folder: '#ffe16b', doc: '#438bff', sheet: '#65e6a0', slides: '#ff9a48', pdf: '#ff4f58', image: '#875bff',
  video: '#ff62b8', other: '#b9b9b9',
};
/** Couleur CSS d'une sorte de fichier (variable de la charte). */
export const kindColor = (kind: string) => `var(${KIND_COLOR_VARS[kind] ?? KIND_COLOR_VARS.other})`;
export const KIND_LABELS: Record<string, string> = {
  folder: 'Dossier', doc: 'Document', sheet: 'Tableur', slides: 'Présentation', pdf: 'PDF', image: 'Image', video: 'Vidéo',
  other: 'Autre fichier',
};

/**
 * Graphe des fichiers : un nœud par élément (dossiers d'abord, puis les fichiers les plus récents, dans la limite de
 * `GALAXY_LIMIT`), relié à son dossier ; ce qui n'a pas de dossier connu tourne autour de « Mon Drive ».
 */
export function buildGalaxy(items: GalaxyItem[], limit = GALAXY_LIMIT): Galaxy {
  const folders = items.filter((item) => item.kind === 'folder');
  const files = items.filter((item) => item.kind !== 'folder')
    .sort((a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? ''));
  const kept = [...folders, ...files].slice(0, Math.max(1, limit - 1));
  const truncated = kept.length < items.length;
  const ids = new Set(kept.map((item) => item.googleId));
  const nodes: GalaxyNode[] = [{
    id: GALAXY_ROOT, name: 'Mon Drive', kind: 'root', parent: null, size: null, modifiedAt: null,
    depth: 0, children: 0, radius: 14, x: 0, y: 0, vx: 0, vy: 0, thumb: false,
  }];
  const index = new Map<string, number>([[GALAXY_ROOT, 0]]);
  for (const item of kept) {
    index.set(item.googleId, nodes.length);
    nodes.push({
      id: item.googleId, name: item.name, kind: item.kind, size: item.size, modifiedAt: item.modifiedAt,
      parent: item.parentGoogleId && ids.has(item.parentGoogleId) && item.parentGoogleId !== item.googleId ? item.parentGoogleId : GALAXY_ROOT,
      depth: 1, children: 0, radius: 4, x: 0, y: 0, vx: 0, vy: 0, thumb: Boolean(item.hasThumbnail),
    });
  }
  const links: GalaxyLink[] = [];
  for (const [position, node] of nodes.entries()) {
    if (!node.parent) continue;
    const parent = index.get(node.parent);
    if (parent === undefined) continue;
    links.push({ source: parent, target: position });
    nodes[parent]!.children += 1;
  }
  // Profondeur (pour la disposition initiale) : nombre de dossiers jusqu'à la racine, sans boucle possible.
  const depthOf = (position: number): number => {
    let depth = 0;
    let current = nodes[position]!;
    const seen = new Set<string>();
    while (current.parent && !seen.has(current.id) && depth < 50) {
      seen.add(current.id);
      depth += 1;
      current = nodes[index.get(current.parent)!]!;
    }
    return depth;
  };
  nodes.forEach((node, position) => {
    node.depth = depthOf(position);
    if (node.kind === 'folder') node.radius = Math.min(16, 6 + Math.sqrt(node.children) * 2);
    else if (node.kind !== 'root') node.radius = node.size ? Math.min(9, 3 + Math.log10(Math.max(node.size, 10)) * 0.9) : 4;
  });
  seed(nodes, index);
  return { nodes, links, truncated };
}

/** Position de départ : chaque niveau sur un anneau, les enfants près de leur dossier (disposition stable, sans hasard). */
function seed(nodes: GalaxyNode[], index: Map<string, number>) {
  const byParent = new Map<string, number[]>();
  nodes.forEach((node, position) => {
    if (!node.parent) return;
    const list = byParent.get(node.parent) ?? [];
    list.push(position);
    byParent.set(node.parent, list);
  });
  const place = (parentId: string, angleStart: number, angleSpan: number, depth: number) => {
    const children = byParent.get(parentId) ?? [];
    const parent = nodes[index.get(parentId)!]!;
    children.forEach((position, order) => {
      const angle = angleStart + (angleSpan * (order + 0.5)) / Math.max(children.length, 1);
      const distance = 60 + depth * 70;
      const node = nodes[position]!;
      node.x = parent.x + Math.cos(angle) * (depth === 0 ? distance : 45 + Math.sqrt(children.length) * 6);
      node.y = parent.y + Math.sin(angle) * (depth === 0 ? distance : 45 + Math.sqrt(children.length) * 6);
      if (byParent.has(node.id)) place(node.id, angle - angleSpan / Math.max(children.length, 1) / 2, angleSpan / Math.max(children.length, 1), depth + 1);
    });
  };
  place(GALAXY_ROOT, 0, Math.PI * 2, 0);
}

/**
 * Un pas de simulation : les nœuds se repoussent (plus fort pour les dossiers), les liens tirent chaque fichier vers son
 * dossier, une légère gravité garde la galaxie centrée. `alpha` décroît pour que tout se stabilise.
 */
export function tick(galaxy: Galaxy, alpha: number) {
  const { nodes, links } = galaxy;
  const count = nodes.length;
  for (let i = 0; i < count; i++) {
    const a = nodes[i]!;
    for (let j = i + 1; j < count; j++) {
      const b = nodes[j]!;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let distance2 = dx * dx + dy * dy;
      if (distance2 > 250_000) continue; // au-delà de 500 px, plus d'influence
      if (distance2 < 1) { dx = (i % 7) - 3 || 1; dy = (j % 5) - 2 || 1; distance2 = dx * dx + dy * dy; }
      const strength = (alpha * 900 * (a.radius + b.radius)) / 10 / distance2;
      const fx = dx * strength;
      const fy = dy * strength;
      a.vx -= fx; a.vy -= fy;
      b.vx += fx; b.vy += fy;
    }
  }
  for (const { source, target } of links) {
    const a = nodes[source]!;
    const b = nodes[target]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.sqrt(dx * dx + dy * dy) || 1;
    const rest = b.kind === 'folder' ? 70 : 34 + a.radius;
    const pull = ((distance - rest) / distance) * alpha * 0.35;
    a.vx += dx * pull * 0.3; a.vy += dy * pull * 0.3;
    b.vx -= dx * pull; b.vy -= dy * pull;
  }
  for (const node of nodes) {
    node.vx -= node.x * 0.004 * alpha;
    node.vy -= node.y * 0.004 * alpha;
    if (node.kind === 'root') { node.vx = 0; node.vy = 0; node.x = 0; node.y = 0; continue; }
    node.vx *= 0.6;
    node.vy *= 0.6;
    node.x += node.vx;
    node.y += node.vy;
  }
}

/** Disposition complète, d'un coup (tests, ou affichage sans animation). */
export function settle(galaxy: Galaxy, ticks = 220): Galaxy {
  for (let step = 0; step < ticks; step++) tick(galaxy, 1 - step / ticks);
  return galaxy;
}

/** Taille lisible (« 2,4 Mo »). */
export function formatSize(bytes: number | null): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} o`;
  const units = ['Ko', 'Mo', 'Go', 'To'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`;
}
