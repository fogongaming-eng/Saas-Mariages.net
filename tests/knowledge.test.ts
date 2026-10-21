import test from 'node:test';
import assert from 'node:assert/strict';
import { compileKnowledge, knowledgeToPrompt, type KnowledgeLead } from '../lib/ai/knowledge';

const d = (iso: string) => new Date(iso);
const lead = (status: KnowledgeLead['status'], replyHours: number | null, extra: Partial<KnowledgeLead> = {}): KnowledgeLead => ({
  status, budget: null, signedAmount: null, createdAt: d('2026-10-01T08:00:00Z'),
  firstResponseAt: replyHours === null ? null : new Date(d('2026-10-01T08:00:00Z').getTime() + replyHours * 3600_000),
  messages: [], ...extra,
});

test('moins de 3 demandes : aucun enseignement', () => {
  assert.equal(knowledgeToPrompt(compileKnowledge([lead('nouveau', null)])), '');
  assert.equal(compileKnowledge([]).winRate, null);
});

test('taux de signature, délai médian et réussite rapide/lente', () => {
  const leads = [lead('gagne', 1), lead('gagne', 1), lead('perdu', 1), lead('gagne', 30), lead('perdu', 30), lead('perdu', 30), lead('nouveau', null)];
  const k = compileKnowledge(leads);
  assert.equal(k.totalLeads, 7);
  assert.equal(k.winRate, 3 / 6);
  assert.equal(k.medianFirstResponseHours, 15.5);
  assert.equal(k.winRateFastReply, 2 / 3);
  assert.equal(k.winRateSlowReply, 1 / 3);
  assert.equal(compileKnowledge([lead('gagne', 1)]).averageFollowUpsBeforeWin, 0);
});

test('sujets, montant moyen et exemples gagnants', () => {
  const sent = (body: string, at: string, isFollowUp = false) => ({ kind: 'sent' as const, body, createdAt: d(at), isFollowUp });
  const recv = (body: string) => ({ kind: 'received' as const, body, createdAt: d('2026-10-01T08:00:00Z'), isFollowUp: false });
  const leads = [
    lead('gagne', 1, { signedAmount: 2000, messages: [recv('Quels sont vos tarifs ? Êtes-vous disponible ?'), sent('Bonjour, voici ma proposition.', '2026-10-01T09:00:00Z'), sent('Relance', '2026-10-05T09:00:00Z', true)] }),
    lead('gagne', 2, { signedAmount: 3000, messages: [recv('Pouvez-vous nous envoyer un devis ?'), sent('Réponse deux.', '2026-10-02T09:00:00Z')] }),
    lead('perdu', 3, { messages: [recv('Quel prix pour l’album ?')] }),
  ];
  const k = compileKnowledge(leads);
  assert.equal(k.averageSignedAmount, 2500);
  assert.equal(k.averageFollowUpsBeforeWin, 0.5);
  assert.deepEqual(k.topQuestions.find((q) => q.topic === 'tarifs'), { topic: 'tarifs', count: 2 });
  assert.deepEqual(k.winningExamples, ['Réponse deux.', 'Bonjour, voici ma proposition.']);
  const prompt = knowledgeToPrompt(k);
  assert.match(prompt, /taux de signature 67 %/);
  assert.match(prompt, /sans jamais recopier/);
  assert.ok(prompt.length < 2500);
});
