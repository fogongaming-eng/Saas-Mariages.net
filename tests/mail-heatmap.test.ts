import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays, buildHeatmap, levelOf, mondayOf } from '@/lib/mailbox/heatmap';

test('calendrier d’activité : semaines du lundi au dimanche, jusqu’à aujourd’hui', () => {
  assert.equal(mondayOf('2026-11-07'), '2026-11-02', 'un samedi → le lundi de sa semaine');
  assert.equal(mondayOf('2026-11-02'), '2026-11-02');
  assert.equal(addDays('2026-10-24', 8), '2026-11-01', 'le passage à l’heure d’hiver ne décale rien');
  const map = buildHeatmap([
    { day: '2026-11-07', total: 12, byCategory: { demande: 2, publicite: 10 } },
    { day: '2026-11-05', total: 3, byCategory: { demande: 3 } },
    { day: '2026-01-15', total: 6, byCategory: { autre: 6 } },
    { day: '2024-01-01', total: 99, byCategory: { autre: 99 } },
  ], '2026-11-07');
  assert.equal(map.weeks.length, 53);
  assert.equal(map.weeks.at(-1)!.start, '2026-11-02');
  const last = map.weeks.at(-1)!.cells;
  assert.equal(last[5]!.day, '2026-11-07');
  assert.equal(last[5]!.level, 4);
  assert.equal(last[3]!.level, 1, '3 e-mails sur un maximum de 12 : premier palier');
  assert.equal(last[6]!.future, true, 'dimanche n’est pas encore arrivé');
  assert.equal(map.total, 21, 'seulement la période affichée');
  assert.equal(map.max, 12);
  assert.equal(map.activeDays, 3);
  assert.equal(map.busiest?.day, '2026-11-07');
  assert.ok(map.months.some((month) => month.label === 'nov.'));
  assert.ok(map.months.every((month, index) => index === 0 || month.column > map.months[index - 1]!.column), 'mois dans l’ordre');
});

test('teintes : rien, puis quatre paliers', () => {
  assert.equal(levelOf(0, 10), 0);
  assert.equal(levelOf(1, 10), 1);
  assert.equal(levelOf(5, 10), 2);
  assert.equal(levelOf(7, 10), 3);
  assert.equal(levelOf(10, 10), 4);
  assert.equal(buildHeatmap([], '2026-11-07').busiest, null, 'boîte vide : pas de jour « le plus chargé »');
});
