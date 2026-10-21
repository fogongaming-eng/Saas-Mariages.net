import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDraftMode } from '../lib/leads/render';

const at = (min: number) => new Date(2026, 9, 21, 10, min);

test('rien d’envoyé encore : c’est une réponse', () => {
  assert.equal(nextDraftMode([]), 'reponse');
  assert.equal(nextDraftMode([{ kind: 'received', createdAt: at(0) }]), 'reponse');
});

test('le prestataire a écrit en dernier : c’est une relance', () => {
  assert.equal(nextDraftMode([{ kind: 'received', createdAt: at(0) }, { kind: 'sent', createdAt: at(5) }]), 'relance');
});

test('le couple a répondu après la relance : on lui répond', () => {
  assert.equal(nextDraftMode([{ kind: 'sent', createdAt: at(5) }, { kind: 'received', createdAt: at(9) }, { kind: 'received', createdAt: at(1) }]), 'reponse');
});

test('un brouillon en cours ne compte pas', () => {
  assert.equal(nextDraftMode([{ kind: 'sent', createdAt: at(5) }, { kind: 'draft', createdAt: at(8) }]), 'relance');
});
