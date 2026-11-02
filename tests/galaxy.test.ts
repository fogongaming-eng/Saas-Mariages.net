import assert from 'node:assert/strict';
import test from 'node:test';
import { GALAXY_ROOT, buildGalaxy, formatSize, settle } from '@/lib/drive/galaxy';

const item = (googleId: string, parentGoogleId: string | null, kind: string, extra: { size?: number; modifiedAt?: string } = {}) => ({
  googleId, parentGoogleId, name: googleId, kind, size: extra.size ?? null, modifiedAt: extra.modifiedAt ?? null,
});

test('galaxie : chaque fichier relié à son dossier, le reste autour de « Mon Drive »', () => {
  const galaxy = buildGalaxy([
    item('Couples', null, 'folder'),
    item('Lea-Thomas', 'Couples', 'folder'),
    item('devis-lea', 'Lea-Thomas', 'doc', { modifiedAt: '2026-10-01T10:00:00Z' }),
    item('photo', 'Lea-Thomas', 'image', { size: 2_400_000, modifiedAt: '2026-10-02T10:00:00Z' }),
    item('partage', 'dossier-inconnu', 'pdf'),
    item('boucle', 'boucle', 'folder'),
  ]);
  assert.equal(galaxy.nodes[0]!.id, GALAXY_ROOT);
  assert.equal(galaxy.nodes.length, 7);
  const byId = new Map(galaxy.nodes.map((node) => [node.id, node]));
  assert.equal(byId.get('devis-lea')!.parent, 'Lea-Thomas');
  assert.equal(byId.get('partage')!.parent, GALAXY_ROOT, 'dossier non indexé : autour de Mon Drive');
  assert.equal(byId.get('boucle')!.parent, GALAXY_ROOT, 'un dossier qui se contient lui-même ne crée pas de boucle');
  assert.equal(byId.get('Lea-Thomas')!.children, 2);
  assert.equal(byId.get('devis-lea')!.depth, 3);
  assert.equal(galaxy.links.length, 6);
  assert.ok(byId.get('photo')!.radius > byId.get('devis-lea')!.radius, 'un gros fichier est un plus gros astre');
  assert.equal(galaxy.truncated, false);
});

test('galaxie : limitée aux dossiers et aux fichiers les plus récents, et c’est signalé', () => {
  const items = [item('A', null, 'folder'), ...Array.from({ length: 20 }, (_, n) => item(`f${n}`, 'A', 'doc', { modifiedAt: `2026-10-${String(n + 1).padStart(2, '0')}T10:00:00Z` }))];
  const galaxy = buildGalaxy(items, 6);
  assert.equal(galaxy.truncated, true);
  assert.deepEqual(galaxy.nodes.map((node) => node.id), [GALAXY_ROOT, 'A', 'f19', 'f18', 'f17', 'f16']);
});

test('galaxie : la disposition se stabilise, sans nœud superposé ni position invalide', () => {
  const items = [item('A', null, 'folder'), item('B', null, 'folder'), ...Array.from({ length: 30 }, (_, n) => item(`f${n}`, n % 2 ? 'A' : 'B', 'doc'))];
  const galaxy = settle(buildGalaxy(items));
  for (const node of galaxy.nodes) assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y), node.id);
  const root = galaxy.nodes[0]!;
  assert.deepEqual([root.x, root.y], [0, 0]);
  const files = galaxy.nodes.filter((node) => node.kind === 'doc');
  const tooClose = files.some((a, i) => files.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 2));
  assert.equal(tooClose, false);
});

test('tailles lisibles', () => {
  assert.equal(formatSize(null), '—');
  assert.equal(formatSize(900), '900 o');
  assert.equal(formatSize(2_400_000), '2,3 Mo');
  assert.equal(formatSize(15 * 1024 * 1024 * 1024), '15 Go');
});
