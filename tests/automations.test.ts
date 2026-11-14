import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOMATIONS, AUTOMATION_IDS, automationById, isEffective, partialNote, unavailableReason, type AutomationContext,
} from '../lib/automations/catalog';
import { automationAction, automationActionLabel, historySentence, parseAutomationAction } from '../lib/automations/journal';

const ready: AutomationContext = { emailReady: true, autoSendAllowed: true, followUpAllowed: true };
const draft = automationById('brouillon')!;
const reply = automationById('premiere-reponse')!;
const followUps = automationById('relances')!;

test('catalogue : trois automatisations, chacune sur sa colonne ; les envois portent un avertissement versionné', () => {
  assert.deepEqual([...AUTOMATION_IDS], ['brouillon', 'premiere-reponse', 'relances']);
  assert.deepEqual(AUTOMATIONS.map((automation) => automation.id), [...AUTOMATION_IDS]);
  assert.equal(new Set(AUTOMATIONS.map((automation) => automation.column)).size, AUTOMATIONS.length);
  assert.deepEqual(AUTOMATIONS.map((automation) => automation.column), ['autoDraft', 'autoReply', 'autoFollowUp']);
  assert.equal(draft.consent, null, 'le brouillon ne fait rien partir : pas d’avertissement');
  for (const automation of [reply, followUps]) {
    assert.equal(automation.consent?.version, '2026-11-14');
    assert.match(automation.consent!.acceptance, /^J’ai compris/);
    assert.ok(automation.consent!.question.endsWith('?'));
    for (const text of [automation.consent!.changes, automation.consent!.safeguards, automation.consent!.risk]) assert.ok(text.length > 20);
  }
  assert.equal(automationById('inconnu'), null);
  assert.equal(automationById('constructor'), null, 'une clé héritée de l’objet n’est pas une automatisation');
});

test('disponibilité : e-mail, profil prudent et offre ferment chacun ce qui les concerne, jamais le brouillon', () => {
  assert.equal(unavailableReason(draft, { emailReady: false, autoSendAllowed: false, followUpAllowed: false }), null);
  assert.equal(unavailableReason(reply, ready), null);
  assert.equal(unavailableReason(followUps, ready), null);
  const noEmail = { ...ready, emailReady: false };
  assert.match(unavailableReason(reply, noEmail)!, /envoi d’e-mails/);
  assert.match(unavailableReason(followUps, noEmail)!, /envoi d’e-mails/);
  const prudent = { ...ready, autoSendAllowed: false };
  assert.match(unavailableReason(reply, prudent)!, /phase de lancement/);
  assert.equal(unavailableReason(followUps, prudent), null, 'les relances écrites depuis vos modèles peuvent partir seules');
  assert.match(partialNote(followUps, prudent)!, /modèles/);
  assert.equal(partialNote(followUps, ready), null);
  assert.equal(partialNote(reply, prudent), null);
  assert.match(unavailableReason(followUps, { ...ready, followUpAllowed: false })!, /offre/);
});

test('effectif : activé et disponible, sinon rien ne part', () => {
  assert.equal(isEffective(reply, true, ready), true);
  assert.equal(isEffective(reply, false, ready), false);
  assert.equal(isEffective(reply, true, { ...ready, emailReady: false }), false);
  assert.equal(isEffective(draft, true, { emailReady: false, autoSendAllowed: false, followUpAllowed: false }), true);
});

test('codes du Journal : la version de l’avertissement est gardée à l’activation', () => {
  assert.equal(automationAction('premiere-reponse', true, '2026-11-14'), 'AUTOMATION_ON:premiere-reponse:2026-11-14');
  assert.equal(automationAction('relances', false), 'AUTOMATION_OFF:relances');
  assert.equal(automationAction('brouillon', true), 'AUTOMATION_ON:brouillon');
  assert.deepEqual(parseAutomationAction('AUTOMATION_ON:premiere-reponse:2026-11-14'), { id: 'premiere-reponse', enabled: true, version: '2026-11-14' });
  assert.deepEqual(parseAutomationAction('AUTOMATION_OFF:relances'), { id: 'relances', enabled: false, version: null });
  assert.deepEqual(parseAutomationAction('AUTOMATION_ON:brouillon'), { id: 'brouillon', enabled: true, version: null });
  for (const code of ['SIGN_IN', 'AUTOMATION_ON:inconnu:x', 'AUTOMATION_MAYBE:relances', 'AUTOMATION_ON:', '']) assert.equal(parseAutomationAction(code), null, code);
});

test('libellés du Journal et phrase d’historique', () => {
  assert.equal(automationActionLabel('AUTOMATION_ON:premiere-reponse:2026-11-14'), 'Envoi automatique de la première réponse activé');
  assert.equal(automationActionLabel('AUTOMATION_OFF:brouillon'), 'Brouillon à chaque demande désactivé');
  assert.equal(automationActionLabel('AUTOMATION_ON:relances:2026-11-14'), 'Envoi automatique des relances activé');
  assert.equal(automationActionLabel('SIGN_IN'), null);
  const at = new Date('2026-11-14T17:05:00Z');
  assert.equal(historySentence({ enabled: true, at, by: 'Camille Martin' }), 'Activé le 14 nov. 2026 à 18:05 par Camille Martin.');
  assert.equal(historySentence({ enabled: false, at, by: null }), 'Désactivé le 14 nov. 2026 à 18:05.');
});

test('vue d’une automatisation : en attente, note des relances, activation sans confirmation au Journal', async () => {
  const { automationView } = await import('../lib/automations/view');
  const at = new Date('2026-11-14T17:05:00Z');
  const fresh = automationView(reply, false, ready, null);
  assert.deepEqual({ ...fresh, consent: fresh.consent?.version }, {
    id: 'premiere-reponse', title: reply.title, description: reply.description, enabled: false, unavailable: null, note: null, history: null, consent: '2026-11-14',
  });
  const noEmail = { ...ready, emailReady: false };
  assert.equal(automationView(reply, false, noEmail, null).unavailable, 'L’envoi d’e-mails n’est pas encore configuré sur le serveur.');
  assert.equal(automationView(reply, false, noEmail, null).note, null, 'éteinte : la raison suffit');
  const waiting = automationView(reply, true, noEmail, { enabled: true, at, by: 'Camille Martin' });
  assert.equal(waiting.note, 'En attente : l’envoi d’e-mails n’est pas encore configuré sur le serveur.');
  assert.equal(waiting.history, 'Activé le 14 nov. 2026 à 18:05 par Camille Martin.');
  assert.match(automationView(followUps, false, { ...ready, autoSendAllowed: false }, null).note!, /modèles/);
  assert.match(automationView(reply, true, ready, null).note!, /désactivez puis réactivez/, 'activée avant le centre : rien au Journal');
  assert.match(automationView(reply, true, ready, { enabled: false, at, by: null }).note!, /désactivez puis réactivez/);
  assert.equal(automationView(draft, true, ready, null).note, null, 'le brouillon n’a pas d’avertissement à inscrire');
});

test('mention sur Demandes : seulement les envois réellement actifs, dits en une phrase', async () => {
  const { activeSendsSentence } = await import('../lib/automations/view');
  assert.equal(activeSendsSentence([]), null);
  assert.equal(activeSendsSentence(['premiere-reponse']), 'Envoi automatique activé : la première réponse part sans relecture quand tout est sûr.');
  assert.equal(activeSendsSentence(['relances']), 'Envoi automatique activé : les relances partent sans relecture.');
  assert.equal(activeSendsSentence(['premiere-reponse', 'relances']), 'Envois automatiques activés : la première réponse, quand tout est sûr, et les relances partent sans relecture.');
});
