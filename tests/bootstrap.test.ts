import test from 'node:test';
import assert from 'node:assert/strict';
import { startOpenLeadWorkflows } from '../lib/leads/bootstrap-logic';

test('le bootstrap demande les leads équipe par équipe et conserve leur équipe', async () => {
  const queried: number[] = [];
  const started: [number, number][] = [];
  const count = await startOpenLeadWorkflows(
    [11, 22],
    async (teamId) => {
      queried.push(teamId);
      return [{ id: teamId * 10 }];
    },
    async (teamId, leadId) => {
      started.push([teamId, leadId]);
      return true;
    },
  );

  assert.deepEqual(queried, [11, 22]);
  assert.deepEqual(started, [[11, 110], [22, 220]]);
  assert.equal(count, 2);
});

test('le bootstrap propage une erreur de lecture au lieu de déclarer le travail fait', async () => {
  await assert.rejects(
    startOpenLeadWorkflows([11], async () => { throw new Error('base indisponible'); }, async () => true),
    /base indisponible/,
  );
});
