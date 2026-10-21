import { suite, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLeadEmail } from '../lib/leads/parse-email';

const htmlEmail = {
  html: '<table><tr><td>Nom</td><td>Julie Durand</td></tr></table>',
};

const allCapsEmail = {
  html: '<p>NOM : Julie Durand</p><p>DATE DU MARIAGE : 3 octobre 2027</p>',
};

const dateAndBudgetEmail = {
  subject: 'Demande de mariage',
  html: '<p>NOM : Julie Durand</p><p>DATE DU MARIAGE : 3 octobre 2027</p><p>BUDGET : 4 000 €</p>',
};

const noFieldsEmail = {
  subject: 'Demande de mariage',
  html: '<p>Julie Durand souhaite se marier avec Marc Dupont.</p>',
};

suite('parseLeadEmail', () => {
  test('notification en HTML uniquement', () => {
    const result = parseLeadEmail(htmlEmail);
    assert.strictEqual(result.coupleName, 'Julie Durand');
    assert.strictEqual(result.email, null);
    assert.strictEqual(result.phone, null);
    assert.strictEqual(result.weddingDate, null);
    assert.strictEqual(result.guests, null);
    assert.strictEqual(result.location, null);
    assert.strictEqual(result.budget, null);
    assert.strictEqual(result.message, 'Nom : Julie Durand');
    assert.strictEqual(result.fromMariagesNet, false);
  });

  test('libellés en majuscules', () => {
    const result = parseLeadEmail(allCapsEmail);
    assert.strictEqual(result.coupleName, 'Julie Durand');
    assert.strictEqual(result.email, null);
    assert.strictEqual(result.phone, null);
    assert.strictEqual(result.weddingDate, '2027-10-03');
    assert.strictEqual(result.guests, null);
    assert.strictEqual(result.location, null);
    assert.strictEqual(result.budget, null);
    assert.strictEqual(result.message, 'NOM : Julie Durand\nDATE DU MARIAGE : 3 octobre 2027');
    assert.strictEqual(result.fromMariagesNet, false);
  });

  test('date écrite et budget', () => {
    const result = parseLeadEmail(dateAndBudgetEmail);
    assert.strictEqual(result.coupleName, 'Julie Durand');
    assert.strictEqual(result.email, null);
    assert.strictEqual(result.phone, null);
    assert.strictEqual(result.weddingDate, '2027-10-03');
    assert.strictEqual(result.guests, null);
    assert.strictEqual(result.location, null);
    assert.strictEqual(result.budget, 4000);
    assert.strictEqual(result.message, 'NOM : Julie Durand\nDATE DU MARIAGE : 3 octobre 2027\nBUDGET : 4 000 €');
    assert.strictEqual(result.fromMariagesNet, false);
  });

  test('e-mail sans aucun champ reconnu', () => {
    const result = parseLeadEmail(noFieldsEmail);
    assert.strictEqual(result.coupleName, 'Couple sans nom');
    assert.strictEqual(result.email, null);
    assert.strictEqual(result.phone, null);
    assert.strictEqual(result.weddingDate, null);
    assert.strictEqual(result.guests, null);
    assert.strictEqual(result.location, null);
    assert.strictEqual(result.budget, null);
    assert.strictEqual(result.message, 'Julie Durand souhaite se marier avec Marc Dupont.');
    assert.strictEqual(result.fromMariagesNet, false);
  });
});
