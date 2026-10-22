/** Décisions du cycle de vie d'une demande (utilisées par le workflow Temporal). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { canAutoSend, followUpDue, followUpWait, shouldDraft, type LeadSnapshot } from '../temporal/lead-logic';

const base: LeadSnapshot = {
  closed: false, hasDraft: false, draftIsFollowUp: false, nextMode: 'reponse', lastKind: 'received', channel: 'email',
  aiReady: true, autoDraft: true, autoReply: false, autoFollowUp: false, canEmail: true, dateConflict: false, followUpInMs: null,
};
const okDraft = { ok: true, autoSendAllowed: true, checks: 0 };

test('nouvelle demande : on rédige ; brouillon déjà là, demande close ou IA absente : non', () => {
  assert.equal(shouldDraft(base), true);
  assert.equal(shouldDraft({ ...base, hasDraft: true }), false);
  assert.equal(shouldDraft({ ...base, closed: true }), false);
  assert.equal(shouldDraft({ ...base, aiReady: false }), false);
});

test('relance : rédigée seulement quand elle est due', () => {
  const waiting = { ...base, nextMode: 'relance' as const, lastKind: 'sent' as const };
  assert.equal(shouldDraft({ ...waiting, followUpInMs: 3 * 86_400_000 }), false);
  assert.equal(shouldDraft({ ...waiting, followUpInMs: -5 }), true);
  assert.equal(shouldDraft({ ...waiting, followUpInMs: null }), false, 'aucune relance programmée');
  assert.equal(followUpDue({ ...waiting, followUpInMs: 30_000 }), true, 'tolérance d’horloge');
});

test('envoi sans validation : seulement par e-mail, option activée, rien à vérifier', () => {
  assert.equal(canAutoSend({ ...base, autoReply: true }, okDraft, 'reponse'), true);
  assert.equal(canAutoSend(base, okDraft, 'reponse'), false, 'option désactivée');
  assert.equal(canAutoSend({ ...base, autoReply: true }, { ...okDraft, checks: 1 }, 'reponse'), false, 'point à vérifier');
  assert.equal(canAutoSend({ ...base, autoReply: true }, { ...okDraft, autoSendAllowed: false }, 'reponse'), false, 'profil prudent');
  assert.equal(canAutoSend({ ...base, autoReply: true, dateConflict: true }, okDraft, 'reponse'), false, 'date prise');
  assert.equal(canAutoSend({ ...base, autoReply: true, autoFollowUp: true, channel: 'mariages' }, okDraft, 'reponse'), false, 'Mariages.net exige une validation');
  assert.equal(canAutoSend({ ...base, autoFollowUp: true }, okDraft, 'relance'), true);
});

test('attente du couple : jusqu’à la relance prévue, sinon sans limite', () => {
  assert.equal(followUpWait({ ...base, followUpInMs: 3 * 86_400_000 }), '259200000 milliseconds');
  assert.equal(followUpWait({ ...base, followUpInMs: null }), null);
  assert.equal(followUpWait({ ...base, followUpInMs: -10 }), '1000 milliseconds');
});
