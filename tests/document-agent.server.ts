import test from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { drizzleControlStore } from '../lib/control/store';
import { documentReportWithControl } from '../lib/control/document-agent';
import type { DocumentReportResult } from '../lib/ai/document-report';

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [team] = await db.insert(schema.teams).values({ name: 'Studio A' }).returning();
  return { db, store: drizzleControlStore(db as never), teamId: team!.id };
}

const input = (teamId: number, idempotencyKey: string) => ({
  teamId,
  leadId: 12,
  coupleName: 'Léa & Thomas',
  weddingDate: '2027-06-14',
  location: 'Domaine de Rochevieille',
  guests: 120,
  budget: 2500,
  messages: [{ kind: 'received', body: 'Nous souhaitons échanger sur votre prestation.', createdAt: new Date('2026-10-25T10:00:00Z') }],
  idempotencyKey,
});

const generated = (summary: string): DocumentReportResult => ({
  ok: true,
  report: { summary, nextSteps: ['Confirmer les éléments manquants avec le couple.'], questions: [] },
  usage: { provider: 'ollama', model: 'qwen-test', inputTokens: 80, outputTokens: 40 },
});

test('compte rendu : sortie IA validée, faits ajoutés par le code et trace conservée', async () => {
  const { db, store, teamId } = await setup();
  const result = await documentReportWithControl(store, input(teamId, 'report-1'), async () => generated('Le couple souhaite une prestation photo naturelle et veut échanger sur ses attentes.'));
  assert.equal(result.ok, true);
  assert.equal(result.ok && result.text.includes('Budget communiqué : 2\u202f500 €'), true);
  assert.equal(result.ok && result.text.includes('Le couple souhaite une prestation photo naturelle'), true);
  const [run] = await db.select().from(schema.agentRuns);
  assert.equal(run!.trigger, 'document.compte_rendu');
  assert.equal(run!.status, 'succeeded');
  assert.equal(run!.entityId, 12);
  const steps = await db.select().from(schema.agentSteps).where(eq(schema.agentSteps.runId, run!.id));
  assert.deepEqual(steps.map((step) => step.type).sort(), ['decision', 'guardrail_check', 'llm_call']);
});

test('compte rendu : chiffre ou disponibilité inventés bloquent le brouillon', async () => {
  const { db, store, teamId } = await setup();
  let calls = 0;
  const result = await documentReportWithControl(store, input(teamId, 'report-2'), async () => {
    calls++;
    return generated('Le couple prévoit 140 invités et vous êtes disponible à cette date.');
  });
  assert.equal(calls, 1);
  assert.equal(result.ok, false);
  assert.match(result.ok ? '' : result.error, /chiffre, un montant ou une disponibilité/);
  const [run] = await db.select().from(schema.agentRuns);
  assert.equal(run!.status, 'succeeded');
  const violations = await db.select().from(schema.constitutionViolations).where(eq(schema.constitutionViolations.runId, run!.id));
  assert.equal(violations[0]?.ruleId, 'rapport_chiffre');
  assert.equal(violations[0]?.actionTaken, 'blocked');
});

test('compte rendu : idempotence empêche de regénérer la même demande', async () => {
  const { store, teamId } = await setup();
  let calls = 0;
  const generate = async () => { calls++; return generated('Le couple demande un échange sur les détails de la journée.'); };
  assert.equal((await documentReportWithControl(store, input(teamId, 'report-duplicate'), generate)).ok, true);
  const repeated = await documentReportWithControl(store, input(teamId, 'report-duplicate'), generate);
  assert.equal(repeated.ok, false);
  assert.match(repeated.ok ? '' : repeated.error, /déjà été traitée/);
  assert.equal(calls, 1);
});