import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocalDraftSchema, fallbackDraft, polishLocal } from '../lib/ai/draft-local';

const profile = { signature: 'Cordialement,\nAtelier Lumière', pricing: 'Forfait 1 200 €', offers: '' } as never;

test('accepte des listes sous forme de texte et nettoie le markdown', () => {
  const raw = LocalDraftSchema.parse({ subject: '', body: '**Bonjour** Léa et Thomas, merci pour votre message, nous serions ravis de vous accompagner pour ce beau projet.', checks: 'Vérifier la date', plan: ['a'] });
  const out = polishLocal(raw, { teamName: 'Atelier', profile })!;
  assert.ok(!out.body.includes('**'));
  assert.ok(out.body.endsWith('Atelier Lumière'));
  assert.deepEqual(out.checks, ['Vérifier la date']);
  assert.equal(out.subject, 'Votre demande — Atelier');
});

test('signale un montant absent du profil et rejette un corps trop court', () => {
  const long = 'Bonjour, nous proposons une prestation complète à 3 500 € pour votre mariage, avec un échange préalable.';
  const out = polishLocal(LocalDraftSchema.parse({ body: long }), { teamName: 'A', profile })!;
  assert.ok(out.checks.some((c) => c.includes('3 500 €')));
  assert.equal(polishLocal(LocalDraftSchema.parse({ body: 'ok' }), { teamName: 'A', profile }), null);
});

test('brouillon de secours utilisable', () => {
  const lead = { coupleName: 'Léa & Thomas', weddingDate: null, location: null } as never;
  const d = fallbackDraft({ teamName: 'Atelier', profile, lead, dateBlocked: true, mode: 'reponse' });
  assert.match(d.body, /déjà réservée/);
  assert.ok(d.body.endsWith('Atelier Lumière'));
});
