import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTodo, type TodoLead } from '@/lib/home/todo';

const now = new Date('2026-11-08T10:00:00+01:00');
const hours = (n: number) => new Date(now.getTime() - n * 3_600_000);
const lead = (id: number, coupleName: string, status: TodoLead['status'], extra: Partial<TodoLead> = {}): TodoLead => ({
  id, coupleName, status, createdAt: hours(id), nextFollowUpAt: null, followUpCount: 0, ...extra,
});

test('à faire : réponses d’abord (la plus ancienne en tête), puis relances dues, dates en double, tâches du jour', () => {
  const { items, total } = buildTodo({
    leads: [
      lead(1, 'Léa et Tom', 'nouveau'),
      lead(5, 'Inès et Hugo', 'nouveau'),
      lead(2, 'Sarah et Noé', 'repondu', { nextFollowUpAt: new Date(now.getTime() - 60_000), followUpCount: 1 }),
      lead(3, 'Zoé et Paul', 'devis', { nextFollowUpAt: new Date(now.getTime() + 86_400_000) }),
    ],
    draftedLeadIds: new Set([5]),
    conflicts: [{ date: '2027-06-12', couples: ['Léa et Tom', 'Inès et Hugo'] }],
    tasksToday: [{ id: 9, title: 'Commander les fleurs', time: '14:00' }],
    now,
  });
  assert.deepEqual(items.map((item) => item.title), [
    'Relire la réponse prête pour Inès et Hugo',
    'Répondre à Léa et Tom',
    'Relancer Sarah et Noé',
    'Même date : 12 juin 2027',
    'Commander les fleurs',
  ]);
  assert.equal(total, 5);
  assert.deepEqual(items.map((item) => item.href), ['/dashboard/demandes/5', '/dashboard/demandes/1', '/dashboard/demandes/2', '/dashboard/agenda', '/dashboard/taches?tache=9']);
  assert.deepEqual(items.map((item) => item.meta), ['Reçue il y a 5 h', 'Reçue il y a 1 h', 'Relance n°2', 'Léa et Tom, Inès et Hugo', 'Aujourd’hui à 14:00']);
  assert.equal(new Set(items.map((item) => item.key)).size, items.length);
});

test('à faire : au plus 8 lignes, le total compte tout', () => {
  const leads = Array.from({ length: 12 }, (_, index) => lead(index + 1, `Client ${index + 1}`, 'nouveau'));
  const { items, total } = buildTodo({ leads, draftedLeadIds: new Set(), conflicts: [], tasksToday: [], now });
  assert.equal(items.length, 8);
  assert.equal(total, 12);
});

test('à faire : une relance pas encore due, une demande signée ou perdue n’y figurent pas', () => {
  const { items, total } = buildTodo({
    leads: [lead(1, 'A', 'gagne'), lead(2, 'B', 'perdu'), lead(3, 'C', 'repondu', { nextFollowUpAt: new Date(now.getTime() + 3_600_000) })],
    draftedLeadIds: new Set([1]), conflicts: [], tasksToday: [{ id: 4, title: 'Sans heure', time: null }], now,
  });
  assert.deepEqual(items.map((item) => [item.title, item.meta]), [['Sans heure', 'Aujourd’hui']]);
  assert.equal(total, 1);
});

test('à faire : une demande reçue il y a plusieurs jours dit depuis quand', () => {
  const { items } = buildTodo({ leads: [lead(1, 'A', 'nouveau', { createdAt: new Date(now.getTime() - 3 * 86_400_000) }), lead(2, 'B', 'nouveau', { createdAt: new Date(now.getTime() - 5 * 60_000) })], draftedLeadIds: new Set(), conflicts: [], tasksToday: [], now });
  assert.deepEqual(items.map((item) => item.meta), ['Reçue il y a 3 j', 'Reçue il y a 5 min']);
});

test('à faire : rien à faire, liste vide', () => {
  assert.deepEqual(buildTodo({ leads: [], draftedLeadIds: new Set(), conflicts: [], tasksToday: [], now }), { items: [], total: 0 });
});
