/**
 * Filtre « personne » : seuls les e-mails écrits par un humain peuvent devenir des demandes ou des conversations.
 * Robots, marques, boîtes de service et listes de diffusion sont écartés par le code, sans appel à l'IA.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { addressOf, displayNameOf, isPersonSender, personVerdict } from '../lib/mailbox/person';
import { ruleDecision, triageEmail, type TriageEmail } from '../lib/mailbox/triage';

const mail = (over: Partial<TriageEmail>): TriageEmail => ({ from: 'Inconnu <x@exemple.fr>', replyTo: null, subject: 'Bonjour', text: 'Texte', html: null, listUnsubscribe: false, bulk: false, ...over });
const none = new Set<string>();

test('une personne : boîte personnelle ou adresse nominative', () => {
  assert.equal(isPersonSender({ from: 'Léa Martin <lea.martin@gmail.com>' }), true);
  assert.equal(isPersonSender({ from: 'ines@orange.fr' }), true);
  assert.equal(isPersonSender({ from: '"Tom Durand" <tom.durand@entreprise.fr>' }), true);
  assert.equal(personVerdict({ from: 'Léa <lea@gmail.com>' }).reason, 'Boîte personnelle');
});

test('pas une personne : adresses automatiques et boîtes de rôle', () => {
  for (const from of [
    'noreply@boutique.fr', 'No Reply <no-reply@service.com>', 'newsletter@marque.fr', 'notifications@app.io', 'mailer-daemon@googlemail.com',
    'contact@atelier-fleurs.fr', 'info@traiteur.fr', 'support@outil.com', 'Facturation <billing@saas.com>', 'bonjour@agence.fr',
    'reservations@hotel.fr', 'contact.paris@enseigne.fr',
  ]) assert.equal(isPersonSender({ from }), false, from);
});

test('pas une personne : nom d’expéditeur de société, identifiant généré, adresse sans forme d’adresse', () => {
  assert.equal(isPersonSender({ from: 'L’équipe Canva <lea@canva.com>' }), false);
  assert.equal(isPersonSender({ from: 'Atelier Fleurs SAS <lea@atelier-fleurs.fr>' }), false);
  assert.equal(isPersonSender({ from: 'Bounce <bounce+8f3a9c@mg.exemple.com>' }), false);
  assert.equal(isPersonSender({ from: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2@mail.exemple.com' }), false);
  assert.equal(isPersonSender({ from: 'Quelqu’un sans adresse' }), false);
  assert.equal(isPersonSender({ from: null }), false);
});

test('pas une personne : en-têtes de liste ou d’envoi automatique, même depuis une adresse nominative', () => {
  assert.equal(isPersonSender({ from: 'Léa <lea@gmail.com>', listUnsubscribe: true }), false);
  assert.equal(isPersonSender({ from: 'Léa <lea@gmail.com>', bulk: true }), false);
  assert.equal(isPersonSender({ from: 'Léa <lea@gmail.com>', listId: '<promo.exemple.com>' }), false);
  assert.equal(isPersonSender({ from: 'Léa <lea@gmail.com>', autoSubmitted: true }), false);
});

test('formulaire de contact d’un site : adresse technique, mais « Répondre à » = la personne', () => {
  const form = { from: 'Site du photographe <noreply@wixsite.com>', replyTo: 'Inès Roy <ines.roy@gmail.com>' };
  assert.equal(isPersonSender(form), true);
  assert.equal(isPersonSender({ ...form, listUnsubscribe: true }), false, 'une lettre d’information reste écartée');
  assert.equal(isPersonSender({ from: 'noreply@marque.fr', replyTo: 'contact@marque.fr' }), false, 'Répondre à = autre adresse de service');
});

test('lecture des adresses', () => {
  assert.equal(addressOf('Léa <Lea@Gmail.com>'), 'lea@gmail.com');
  assert.equal(displayNameOf('"Léa Martin" <lea@gmail.com>'), 'Léa Martin');
  assert.equal(displayNameOf('lea@gmail.com'), null);
});

test('tri : un message d’un robot qui parle de mariage ou de dates n’est jamais une demande', () => {
  const promo = mail({ from: 'Atelier Fleurs <newsletter@atelier-fleurs.fr>', subject: 'Mariage : -20 % sur nos formules, date limite dimanche', text: 'Profitez de notre formule mariage. Désinscription en bas.' });
  const decision = ruleDecision(promo, none);
  assert.deepEqual([decision?.category, decision?.decidedBy], ['publicite', 'regle']);
  assert.equal(ruleDecision(mail({ from: 'Wedding Planner <contact@wedding-planner.fr>', subject: 'Votre mariage', text: 'date du mariage : 12 juin 2027' }), none)?.category, 'publicite');
});

test('tri : une vraie personne qui écrit à propos de son mariage reste une demande', () => {
  const decision = ruleDecision(mail({ from: 'Inès Roy <ines.roy@gmail.com>', subject: 'Photographe pour notre mariage', text: 'Bonjour, date du mariage : 12 juin 2027. Nombre d’invités : 90.' }), none);
  assert.equal(decision?.category, 'demande');
});

test('tri : une notification Mariages.net reste une demande (elle relaie une personne), expéditeur technique ou non', async () => {
  let calls = 0;
  const decision = await triageEmail(mail({ from: 'Mariages.net <noreply@mariages.net>', subject: 'Nouvelle demande de Léa & Tom' }), none, async () => { calls++; return null; });
  assert.deepEqual([decision.category, decision.decidedBy, calls], ['demande', 'regle', 0]);
});

test('tri : un expéditeur déclaré dans les réglages reste prioritaire sur le filtre personne', () => {
  const shop = mail({ from: 'Atelier Fleurs <contact@atelier-fleurs.fr>', subject: 'Nouvelle commande client', text: 'Un client vous écrit.' });
  assert.equal(ruleDecision(shop, none, ['atelier-fleurs.fr'])?.category, 'demande');
  assert.equal(ruleDecision(shop, none)?.category, 'publicite');
});

test('tri : un couple déjà suivi qui répond reste une conversation', () => {
  assert.equal(ruleDecision(mail({ from: 'Léa <lea@gmail.com>', subject: 'Re: votre devis' }), new Set(['lea@gmail.com']))?.category, 'couple');
});

test('tri : une personne dont le message est ambigu part à l’IA, pas au rebut', async () => {
  const decision = await triageEmail(mail({ from: 'Paul Petit <paul.petit@gmail.com>', subject: 'Question', text: 'Pouvez-vous me rappeler ?' }), none, async () => ({ categorie: 'autre', raison: 'Demande de rappel' }));
  assert.deepEqual([decision.category, decision.decidedBy], ['autre', 'ia']);
});
