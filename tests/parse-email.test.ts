import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlToText, parseFrenchDate, parseLeadEmail, tokenFromRecipients } from '../lib/leads/parse-email';

test('lit les formats de date courants', () => {
  assert.equal(parseFrenchDate('14/06/2027'), '2027-06-14');
  assert.equal(parseFrenchDate('samedi 14 juin 2027'), '2027-06-14');
  assert.equal(parseFrenchDate('1er août 2027'), '2027-08-01');
  assert.equal(parseFrenchDate('2027-09-06'), '2027-09-06');
  assert.equal(parseFrenchDate('6-9-27'), '2027-09-06');
  assert.equal(parseFrenchDate('bientôt'), null);
  assert.equal(parseFrenchDate('45/13/2027'), null);
});

test('extrait une notification de type Mariages.net (texte synthétique)', () => {
  const lead = parseLeadEmail({
    from: 'Mariages.net <notifications@mariages.net>',
    subject: 'Nouvelle demande de Léa Martin',
    text: 'Vous avez reçu une nouvelle demande\n\nNom : Léa Martin\nE-mail : Lea.Martin@Exemple.fr\nTéléphone : 06 12 34 56 78\nDate du mariage : 14/06/2027\nNombre d\'invités : 120\nLieu : Domaine de Rochevieille\nBudget : 2 500 €\nMessage : Bonjour,\nnous aimons votre travail.\nÊtes-vous disponible ?\n\nL\'équipe Mariages.net',
  });
  assert.equal(lead.coupleName, 'Léa Martin');
  assert.equal(lead.email, 'lea.martin@exemple.fr');
  assert.equal(lead.phone, '0612345678');
  assert.equal(lead.weddingDate, '2027-06-14');
  assert.equal(lead.guests, 120);
  assert.equal(lead.location, 'Domaine de Rochevieille');
  assert.equal(lead.budget, 2500);
  assert.equal(lead.message, 'Bonjour,\nnous aimons votre travail.\nÊtes-vous disponible ?');
  assert.equal(lead.fromMariagesNet, true);
});

test('n’utilise jamais l’adresse de la plateforme comme contact du couple', () => {
  const lead = parseLeadEmail({ from: 'Mariages.net <no-reply@mariages.net>', subject: 'Nouveau message', text: 'Un couple vous a écrit.' });
  assert.equal(lead.email, null);
  assert.equal(lead.coupleName, 'Couple sans nom');
  assert.equal(lead.message, 'Un couple vous a écrit.');
});

test('message direct d’un couple : expéditeur et texte complet', () => {
  const lead = parseLeadEmail({ from: '"Inès Benali" <ines@exemple.fr>', subject: 'Photos de mariage', text: 'Bonjour, êtes-vous libre le 6 septembre 2027 ?' });
  assert.equal(lead.coupleName, 'Inès Benali');
  assert.equal(lead.email, 'ines@exemple.fr');
  assert.equal(lead.fromMariagesNet, false);
});

test('reply-to sert de contact quand la plateforme relaie', () => {
  const lead = parseLeadEmail({ from: 'Mariages.net <no-reply@mariages.net>', replyTo: 'Chloé <chloe@exemple.fr>', text: 'Date du mariage : 23 mai 2027' });
  assert.equal(lead.email, 'chloe@exemple.fr');
  assert.equal(lead.coupleName, 'Chloé');
});

test('convertit le HTML en texte lisible', () => {
  assert.equal(htmlToText('<p>Nom&nbsp;: Léa</p><style>p{}</style><div>Lieu : Lyon<br>fin</div>'), 'Nom : Léa\nLieu : Lyon\nfin');
});

test('retrouve le jeton de l’espace dans l’adresse de réception', () => {
  const token = 'a1b2c3d4e5f6a7b8c9d0e1f2';
  assert.equal(tokenFromRecipients(`aumatly.contact+${token}@gmail.com`), token);
  assert.equal(tokenFromRecipients(`"Atelier" aumatly.contact+${token.toUpperCase()}@gmail.com autre@exemple.fr`), token);
  assert.equal(tokenFromRecipients(`abc123+${token}@inbound.postmarkapp.com`), token);
  assert.equal(tokenFromRecipients('aumatly.contact@gmail.com'), null);
  assert.equal(tokenFromRecipients('aumatly.contact+court@gmail.com'), null);
});
