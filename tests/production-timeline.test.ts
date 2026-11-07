import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, groupOf, remainingMinutes } from '../lib/production/timeline';

const task = (id: number, extra: Partial<Parameters<typeof groupOf>[0]> = {}) => ({
  id, status: 'a_faire' as const, scheduledStart: null, scheduledEnd: null, deadlineAt: null, doneAt: null, assignee: { id: 2 }, ...extra,
});
const now = new Date('2026-11-10T13:30:00.000Z');

test('historique : terminées (dans l’ordre où elles ont été faites), en cours, temps à indiquer, à venir', () => {
  const tasks = [
    task(1, { scheduledStart: '2026-11-12T08:00:00.000Z', scheduledEnd: '2026-11-12T09:00:00.000Z' }),
    task(2, { status: 'terminee', doneAt: '2026-11-09T16:00:00.000Z' }),
    task(3, { scheduledStart: '2026-11-10T13:00:00.000Z', scheduledEnd: '2026-11-10T15:00:00.000Z' }),
    task(4, { deadlineAt: '2026-11-14T11:00:00.000Z' }),
    task(5, { status: 'terminee', doneAt: '2026-11-08T10:00:00.000Z' }),
    task(6, { scheduledStart: '2026-11-11T08:00:00.000Z', scheduledEnd: '2026-11-11T09:00:00.000Z' }),
    task(7, { deadlineAt: '2026-11-12T11:00:00.000Z' }),
  ];
  const { entries, current } = buildTimeline(tasks, now, 2);
  assert.deepEqual(entries.map((entry) => entry.task.id), [5, 2, 3, 7, 4, 6, 1]);
  assert.deepEqual(entries.map((entry) => entry.group), ['faite', 'faite', 'en_cours', 'a_planifier', 'a_planifier', 'a_venir', 'a_venir']);
  assert.equal(current, 3, 'la tâche commencée est celle affichée en grand');
});

test('tâche actuelle : sinon une de mes tâches sans temps, sinon la prochaine, sinon la dernière terminée', () => {
  assert.equal(buildTimeline([task(1, { scheduledStart: '2026-11-11T08:00:00.000Z', scheduledEnd: '2026-11-11T09:00:00.000Z' }), task(2)], now, 2).current, 2);
  assert.equal(buildTimeline([task(1, { scheduledStart: '2026-11-11T08:00:00.000Z', scheduledEnd: '2026-11-11T09:00:00.000Z' }), task(2, { assignee: { id: 9 } })], now, 2).current, 1);
  assert.equal(buildTimeline([task(1, { status: 'terminee', doneAt: '2026-11-08T10:00:00.000Z' }), task(2, { status: 'terminee', doneAt: '2026-11-09T10:00:00.000Z' })], now, 2).current, 2);
  assert.equal(buildTimeline([], now, 2).current, null);
});

test('un créneau passé mais non validé reste « en cours » ; temps restant seulement pendant le créneau', () => {
  assert.equal(groupOf(task(1, { scheduledStart: '2026-11-09T08:00:00.000Z', scheduledEnd: '2026-11-09T09:00:00.000Z' }), now), 'en_cours');
  assert.equal(remainingMinutes(task(1, { scheduledStart: '2026-11-10T13:00:00.000Z', scheduledEnd: '2026-11-10T15:00:00.000Z' }), now), 90);
  assert.equal(remainingMinutes(task(1, { scheduledStart: '2026-11-10T14:00:00.000Z', scheduledEnd: '2026-11-10T15:00:00.000Z' }), now), null);
  assert.equal(remainingMinutes(task(1, { status: 'terminee', scheduledStart: '2026-11-10T13:00:00.000Z', scheduledEnd: '2026-11-10T15:00:00.000Z' }), now), null);
});
