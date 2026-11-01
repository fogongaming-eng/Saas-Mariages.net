import test from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { drizzleControlStore } from '../lib/control/store';
import { documentChecks, writeDocumentWithControl, type DocumentWriteInput } from '../lib/control/document-agent';
import type { DocumentDraftResult, DocumentPrompt } from '../lib/ai/document-draft';

// Rédaction de documents en direct, sous contrôle : le texte arrive morceau par morceau, la trace est complète, et les
// montants du catalogue passent tandis qu'un montant inventé devient un point à vérifier.
async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  const [team, other] = await db.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  return { db, store: drizzleControlStore(db as never), teamId: team!.id, otherId: other!.id };
}

const input = (teamId: number, idempotencyKey: string, over: Partial<DocumentWriteInput> = {}): DocumentWriteInput => ({
  teamId,
  target: { type: 'google_document', id: 7, label: 'Document Google studio@exemple.fr' },
  preset: 'devis',
  prompt: { system: 'Consignes', user: 'Tâche : devis' },
  content: 'Devis — Léa & Thomas',
  catalogCents: [180000, 15050],
  profile: { pricing: 'Forfait cérémonie 900 €', offers: null },
  leadBudget: 2500,
  idempotencyKey,
  ...over,
});

/** IA simulée au niveau du réseau du modèle : elle écrit son texte en plusieurs morceaux, comme en vrai. */
const writer = (text: string) => async (_prompt: DocumentPrompt, onText: (chunk: string) => void): Promise<DocumentDraftResult> => {
  for (let index = 0; index < text.length; index += 12) onText(text.slice(index, index + 12));
  return { ok: true, text, usage: { provider: 'ollama', model: 'qwen-test', inputTokens: 300, outputTokens: 120 } };
};

test('document : texte reçu en direct, trace complète, montants du catalogue acceptés', async () => {
  const { db, store, teamId } = await setup();
  const chunks: string[] = [];
  const text = 'Devis\n- Reportage photo : 1 800 € HT\n- Album : 150,50 € HT\n- Cérémonie : 900 €\nBudget évoqué : 2 500 €.';
  const result = await writeDocumentWithControl(store, input(teamId, 'doc-1'), (chunk) => chunks.push(chunk), { generate: writer(text) });
  assert.equal(result.ok, true);
  assert.ok(chunks.length > 3, 'le texte arrive en plusieurs morceaux');
  assert.equal(chunks.join(''), text);
  if (!result.ok) return;
  assert.equal(result.text, text);
  assert.deepEqual(result.checks, [], 'tarifs, profil et budget du couple : rien à vérifier');
  const steps = await db.select().from(schema.agentSteps).where(eq(schema.agentSteps.runId, result.runId));
  assert.deepEqual(steps.map((step) => step.type), ['llm_call', 'guardrail_check', 'decision']);
  assert.equal(steps[0]!.model, 'ollama:qwen-test');
  const [run] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, result.runId));
  assert.equal(run!.status, 'succeeded');
  assert.equal(run!.trigger, 'document.devis');
});

test('document : montant inventé, disponibilité promise, tutoiement, remise : points à vérifier avant insertion', async () => {
  const { store, teamId } = await setup();
  const text = 'Bonjour, nous sommes disponibles le 12 juin. Total : 2 100 € avec une remise de 20 % pour toi 🎉';
  const result = await writeDocumentWithControl(store, input(teamId, 'doc-2'), () => undefined, { generate: writer(text) });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.ok(!result.text.includes('🎉'), 'emoji retiré du texte final');
  assert.equal(result.checks.length, 4);
  assert.match(result.checks[0]!, /2100 €/);
  assert.match(result.checks.join(' '), /disponibilité/);
  assert.match(result.checks.join(' '), /Remise de 20 %/);
  assert.match(result.checks.join(' '), /tutoie/);
  assert.deepEqual(documentChecks('Le reportage photo est à 1 800 € HT.', { content: '', catalogCents: [180000], profile: null, leadBudget: null }).checks, []);
  assert.equal(documentChecks('Prix : 1 800 €.', { content: 'Tarif 1 800 € convenu', catalogCents: [], profile: null, leadBudget: null }).checks.length, 0, 'montant déjà écrit dans le document');
});

test('document : même demande relancée = refusée, arrêt et IA indisponible expliqués', async () => {
  const { store, teamId } = await setup();
  assert.equal((await writeDocumentWithControl(store, input(teamId, 'doc-3'), () => undefined, { generate: writer('Texte') })).ok, true);
  const repeated = await writeDocumentWithControl(store, input(teamId, 'doc-3'), () => undefined, { generate: writer('Texte') });
  assert.deepEqual(repeated.ok ? null : repeated.code, 'duplicate');
  const stopped = await writeDocumentWithControl(store, input(teamId, 'doc-4'), () => undefined, { generate: async () => ({ ok: false, reason: 'stopped' }) });
  assert.deepEqual(stopped.ok ? null : stopped.code, 'stopped');
  const cut = await writeDocumentWithControl(store, input(teamId, 'doc-5'), () => undefined, { generate: async () => ({ ok: false, reason: 'invalid' }) });
  assert.match(cut.ok ? '' : cut.error, /coupée ou illisible/);
});

test('document : arrêt d’urgence global, aucune rédaction', async () => {
  const { store, teamId } = await setup();
  const previous = process.env.AGENTS_DISABLED;
  process.env.AGENTS_DISABLED = 'true';
  try {
    let called = false;
    const result = await writeDocumentWithControl(store, input(teamId, 'doc-6'), () => undefined, { generate: async () => { called = true; return { ok: true, text: 'x' }; } });
    assert.deepEqual(result.ok ? null : result.code, 'blocked');
    assert.equal(called, false);
  } finally {
    if (previous === undefined) delete process.env.AGENTS_DISABLED;
    else process.env.AGENTS_DISABLED = previous;
  }
});
