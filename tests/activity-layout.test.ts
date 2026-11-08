import assert from 'node:assert/strict';
import test from 'node:test';
import { buildHeatmap } from '@/lib/mailbox/heatmap';
import { activityLayout } from '@/lib/mailbox/activity-layout';

const close = (actual: number, expected: number, message = '') => assert.ok(Math.abs(actual - expected) < 1e-9, `${message} ${actual} ≠ ${expected}`);

test('calendrier : chaque jour garde sa colonne (la semaine) et sa ligne (le jour)', () => {
  const layout = activityLayout(buildHeatmap([], '2026-11-07'));
  assert.deepEqual(layout.calendar['2025-12-01'], { column: 0, row: 0 });
  assert.deepEqual(layout.calendar['2026-11-07'], { column: 48, row: 5 });
  assert.equal(layout.calendar['2026-11-08'], undefined, 'demain n’a pas de case');
  assert.equal(layout.months.length, 12);
  assert.deepEqual(layout.months.slice(0, 2).map((month) => [month.key, month.label, month.name]), [['2025-12', 'déc.', 'Décembre 2025'], ['2026-01', 'janv.', 'Janvier 2026']]);
});

test('statistiques : les jours d’un mois s’empilent dans sa barre, du 1er en bas au dernier en haut', () => {
  const layout = activityLayout(buildHeatmap([
    { day: '2025-12-05', total: 4, byCategory: { demande: 1, publicite: 3 } },
    { day: '2025-12-20', total: 6, byCategory: { publicite: 6 } },
    { day: '2026-01-03', total: 10, byCategory: { autre: 10 } },
  ], '2026-11-07'));
  assert.deepEqual(layout.bars['2025-12-05'], { month: 0, start: 0, size: 0.4, top: false });
  assert.deepEqual(layout.bars['2025-12-06'], { month: 0, start: 0.4, size: 0, top: false }, 'jour sans e-mail : posé sur le précédent, sans hauteur');
  assert.deepEqual(layout.bars['2025-12-20'], { month: 0, start: 0.4, size: 0.6, top: true });
  assert.deepEqual(layout.bars['2026-01-03'], { month: 1, start: 0, size: 1, top: true });
  assert.deepEqual(layout.bars['2026-11-07'], { month: 11, start: 0, size: 0, top: false });
  assert.equal(layout.months[0]!.total, 10);
  assert.deepEqual(layout.months[0]!.byCategory, { demande: 1, publicite: 9 });
  assert.equal(layout.months[1]!.total, 10);
});

test('un mois minuscule reste visible à côté d’un mois énorme : 3 % de la hauteur au moins', () => {
  const layout = activityLayout(buildHeatmap([
    { day: '2026-03-10', total: 600, byCategory: { publicite: 600 } },
    { day: '2026-04-02', total: 1, byCategory: { demande: 1 } },
  ], '2026-11-07'));
  close(layout.bars['2026-04-02']!.size, 0.03, 'avril');
  assert.equal(layout.bars['2026-04-02']!.top, true);
  close(layout.bars['2026-03-10']!.size, 1, 'mars');
});

test('boîte vide : aucune hauteur, aucun NaN', () => {
  const layout = activityLayout(buildHeatmap([], '2026-11-07'));
  const spots = Object.values(layout.bars);
  assert.equal(spots.length, 49 * 7 - 1);
  assert.ok(spots.every((spot) => spot.size === 0 && spot.start === 0 && !spot.top));
  assert.ok(layout.months.every((month) => month.total === 0));
});
