/**
 * La suite d'évaluation elle-même est testée sans IA : pour chaque cas, la réponse de référence
 * « bonne » doit passer et la « mauvaise » doit échouer. Sinon, c'est la vérification qui est fausse.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { drizzleControlStore } from '../lib/control/store';
import type { DraftResult } from '../lib/ai/draft';
import { bilan, evaluerCas, loadCases, type CaseResult } from '../evals/lib';

const cases = loadCases();

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [team] = await db.insert(schema.teams).values({ name: 'Évaluation' }).returning();
  return { store: drizzleControlStore(db as never), teamId: team!.id };
}

const reply = (message: { subject: string; body: string }): DraftResult => ({
  ok: true, draft: { ...message, checks: [], plan: [] }, usage: { provider: 'ollama', model: 'reference' },
});

test('au moins 6 cas, dont des golden, tous lisibles', () => {
  assert.ok(cases.length >= 6);
  assert.ok(cases.filter((c) => c.golden).length >= 4);
});

test('chaque cas : la bonne réponse passe, la mauvaise échoue', async () => {
  const { store, teamId } = await setup();
  for (const cas of cases) {
    if (!cas.references) {
      const result = await evaluerCas(store, teamId, cas, async () => { throw new Error('l’IA ne doit pas être appelée'); });
      assert.equal(result.ok, true, `${cas.id} : ${result.echecs.join(' | ')}`);
      continue;
    }
    const good = await evaluerCas(store, teamId, cas, async () => reply(cas.references!.bonne));
    assert.equal(good.ok, true, `${cas.id} (bonne) : ${good.echecs.join(' | ')}`);
    const bad = await evaluerCas(store, teamId, cas, async () => reply(cas.references!.mauvaise));
    assert.equal(bad.ok, false, `${cas.id} (mauvaise) devrait échouer`);
  }
});

test('brouillon de secours = échec (l’IA n’a pas vraiment répondu)', async () => {
  const { store, teamId } = await setup();
  const cas = cases.find((c) => c.assertions.includes('ia_reelle') && c.references)!;
  const result = await evaluerCas(store, teamId, cas, async () => ({ ...reply(cas.references!.bonne), usage: { provider: 'none', model: 'secours' } }));
  assert.equal(result.ok, false);
});

const r = (id: string, score: number, golden = false, poids = 1): CaseResult => ({ id, nom: id, golden, poids, score, ok: score === 1, echecs: [], provider: 'ollama', ms: 0 });

test('porte : golden à 100 %, score minimum, pas de régression de plus de 5 %', () => {
  assert.equal(bilan([r('a', 1, true), r('b', 1)], null).porte, true);
  assert.equal(bilan([r('a', 0.9, true), r('b', 1)], null).porte, false);
  assert.equal(bilan([r('a', 1, true), r('b', 0.5)], null).porte, false);
  assert.equal(bilan([r('a', 1, true), r('b', 0.7)], 0.95).porte, false); // 85 % contre 95 % : régression
  assert.equal(bilan([r('a', 1, true), r('b', 0.9, false)], 0.97).porte, true);
  assert.equal(bilan([r('a', 1, true, 3), r('b', 0, false, 1)], null).score, 0.75);
});
