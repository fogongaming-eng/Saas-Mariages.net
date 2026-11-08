import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, buildHeatmap, levelOf, mondayOf, periodStart } from '@/lib/mailbox/heatmap';

test('période : douze mois civils, du 1er du mois onze mois plus tôt jusqu’à aujourd’hui', () => {
  assert.equal(periodStart('2026-11-07'), '2025-12-01');
  assert.equal(periodStart('2026-01-31'), '2025-02-01', 'le changement d’année ne décale rien');
  assert.equal(periodStart('2026-12-01'), '2026-01-01');
});

test('calendrier d’activité : semaines du lundi au dimanche, sur les douze mois', () => {
  assert.equal(mondayOf('2026-11-07'), '2026-11-02', 'un samedi → le lundi de sa semaine');
  assert.equal(mondayOf('2026-11-02'), '2026-11-02');
  assert.equal(addDays('2026-10-24', 8), '2026-11-01', 'le passage à l’heure d’hiver ne décale rien');
  const map = buildHeatmap([
    { day: '2026-11-07', total: 12, byCategory: { demande: 2, publicite: 10 } },
    { day: '2026-11-05', total: 3, byCategory: { demande: 3 } },
    { day: '2026-01-15', total: 6, byCategory: { autre: 6 } },
    { day: '2025-11-20', total: 40, byCategory: { autre: 40 } },
    { day: '2024-01-01', total: 99, byCategory: { autre: 99 } },
  ], '2026-11-07');
  assert.equal(map.weeks.length, 49);
  assert.equal(map.weeks[0]!.start, '2025-12-01');
  assert.equal(map.weeks.at(-1)!.start, '2026-11-02');
  const last = map.weeks.at(-1)!.cells;
  assert.equal(last[5]!.day, '2026-11-07');
  assert.equal(last[5]!.level, 4);
  assert.equal(last[3]!.level, 1, '3 e-mails sur un maximum de 12 : premier palier');
  assert.equal(last[6]!.future, true, 'dimanche n’est pas encore arrivé');
  assert.equal(map.total, 21, 'seulement la période affichée : ni novembre 2025, ni 2024');
  assert.equal(map.max, 12);
  assert.equal(map.activeDays, 3);
  assert.equal(map.busiest?.day, '2026-11-07');
  assert.deepEqual(map.months.map((month) => month.key), [
    '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11',
  ]);
  assert.equal(map.months[0]!.label, 'déc.');
  assert.equal(map.months[0]!.column, 0, 'le premier mois commence à la première colonne');
  assert.equal(map.months.at(-1)!.label, 'nov.');
  assert.ok(map.months.every((month, index) => index === 0 || month.column > map.months[index - 1]!.column), 'mois dans l’ordre');
});

test('période qui commence un mardi : la case du lundi d’avant reste hors période', () => {
  const map = buildHeatmap([{ day: '2025-03-31', total: 5, byCategory: { autre: 5 } }], '2026-03-15');
  assert.equal(map.weeks[0]!.start, '2025-03-31');
  assert.equal(map.weeks[0]!.cells[0]!.before, true);
  assert.equal(map.weeks[0]!.cells[0]!.level, 0);
  assert.equal(map.weeks[0]!.cells[1]!.day, '2025-04-01');
  assert.equal(map.weeks[0]!.cells[1]!.before, false);
  assert.equal(map.total, 0, 'le 31 mars n’est pas compté');
  assert.equal(map.months[0]!.key, '2025-04');
});

test('teintes : rien, puis quatre paliers', () => {
  assert.equal(levelOf(0, 10), 0);
  assert.equal(levelOf(1, 10), 1);
  assert.equal(levelOf(5, 10), 2);
  assert.equal(levelOf(7, 10), 3);
  assert.equal(levelOf(10, 10), 4);
  assert.equal(buildHeatmap([], '2026-11-07').busiest, null, 'boîte vide : pas de jour « le plus chargé »');
});
