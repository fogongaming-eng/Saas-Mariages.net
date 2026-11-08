import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTasks, type GroupableTask } from '@/lib/production/groups';

const now = new Date('2026-11-08T10:00:00+01:00');
const task = (id: number, over: Partial<GroupableTask> = {}): GroupableTask => ({
  id, status: 'a_faire', deadlineAt: null, scheduledStart: null, scheduledEnd: null, doneAt: null, ...over,
});

test('tâches : En retard, Aujourd’hui, À venir, Terminées, chacune dans l’ordre qui sert', () => {
  const groups = groupTasks([
    task(6),
    task(5, { scheduledStart: '2026-11-10T08:00:00.000Z', scheduledEnd: '2026-11-10T10:00:00.000Z' }),
    task(4, { deadlineAt: '2026-11-08T19:00:00.000Z' }),
    task(3, { scheduledStart: '2026-11-08T13:00:00.000Z', scheduledEnd: '2026-11-08T15:00:00.000Z' }),
    task(2, { scheduledStart: '2026-11-08T06:00:00.000Z', scheduledEnd: '2026-11-08T08:00:00.000Z' }),
    task(1, { deadlineAt: '2026-11-07T17:00:00.000Z' }),
    task(7, { status: 'terminee', doneAt: '2026-11-07T12:00:00.000Z' }),
    task(8, { status: 'terminee', doneAt: '2026-11-08T08:30:00.000Z' }),
  ], now);
  assert.deepEqual(groups.map((group) => [group.label, group.tasks.map((entry) => entry.id)]), [
    ['En retard', [1, 2]],
    ['Aujourd’hui', [3, 4]],
    ['À venir', [5, 6]],
    ['Terminées', [8, 7]],
  ]);
});

test('tâches : un groupe vide n’apparaît pas ; une tâche commencée hier et finie demain se fait aujourd’hui, pas en retard', () => {
  assert.deepEqual(groupTasks([task(1, { status: 'terminee', doneAt: '2026-11-01T10:00:00.000Z' })], now).map((group) => group.key), ['terminees']);
  const ongoing = task(2, { scheduledStart: '2026-11-07T09:00:00.000Z', scheduledEnd: '2026-11-09T09:00:00.000Z', deadlineAt: '2026-11-09T12:00:00.000Z' });
  assert.deepEqual(groupTasks([ongoing], now).map((group) => group.key), ['aujourdhui']);
  assert.deepEqual(groupTasks([], now), []);
});
