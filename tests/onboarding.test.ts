import test from 'node:test';
import assert from 'node:assert/strict';
import { setupSteps, type SetupState } from '../lib/onboarding';

const empty: SetupState = {
  hasProfile: false, receivedByEmail: false, googleConnected: false, googleAvailable: false,
  blockedDates: 0, alertDestinations: 0, aiUsed: false, hasLeads: false,
};

test('nouveau prestataire : 5 étapes à faire, dans l’ordre utile', () => {
  const steps = setupSteps(empty);
  assert.deepEqual(steps.map((s) => s.id), ['profil', 'reception', 'agenda', 'alertes', 'essai']);
  assert.equal(steps.filter((s) => s.done).length, 0);
  assert.deepEqual(steps.filter((s) => s.optional).map((s) => s.id), ['agenda', 'alertes']);
});

test('chaque étape est cochée d’après la base, pas d’après un clic', () => {
  const steps = setupSteps({ ...empty, hasProfile: true, receivedByEmail: true, blockedDates: 2, alertDestinations: 1, aiUsed: true, hasLeads: true });
  assert.equal(steps.every((s) => s.done), true);
});

test('agenda : liaison Google en un clic (toutes les applications) si elle est disponible, sinon dates à la main', () => {
  const google = setupSteps({ ...empty, googleAvailable: true }).find((s) => s.id === 'agenda')!;
  assert.equal(google.external, true);
  // Une seule autorisation relie tout : plus de lien limité à l'agenda.
  assert.equal(google.href, '/api/google/start');
  assert.equal(google.brand, 'googlecalendar');
  const manual = setupSteps(empty).find((s) => s.id === 'agenda')!;
  assert.equal(manual.href, '/dashboard/profil#agenda');
  assert.equal(setupSteps({ ...empty, googleAvailable: true, googleConnected: true }).find((s) => s.id === 'agenda')!.done, true);
});

test('essai : sans demande, on en ajoute une vraie (aucune demande d’exemple)', () => {
  const step = setupSteps(empty).find((s) => s.id === 'essai')!;
  assert.equal(step.cta, 'Ajouter une demande');
  assert.equal(step.href, '/dashboard/demandes/nouvelle');
  assert.equal(setupSteps({ ...empty, hasLeads: true }).find((s) => s.id === 'essai')!.href, '/dashboard/demandes');
});
