import assert from 'node:assert/strict';
import test from 'node:test';
import { findCity, findPhone, findTrade, findWebsite, htmlToText, readSignature } from '@/lib/onboarding-ai/signature';

test('signature Gmail : ce qui y est écrit, rien d’autre', () => {
  const html = `<div dir="ltr"><b>Camille Martin</b><br>Photographe de mariage &amp; famille<br>Atelier Lumière — 12 rue des Lilas, 69002 LYON<br>
    Tél. : 06.12.34.56.78 · <a href="https://www.atelier-lumiere.fr">www.atelier-lumiere.fr</a><br>
    <a href="https://instagram.com/atelierlumiere">Instagram</a> · camille@atelier-lumiere.fr</div>`;
  const text = htmlToText(html);
  assert.ok(text.startsWith('Camille Martin\nPhotographe de mariage & famille'));
  assert.deepEqual(readSignature(html), {
    signature: text,
    phone: '06 12 34 56 78',
    website: 'https://www.atelier-lumiere.fr',
    city: 'Lyon',
    trade: 'Photographe de mariage & famille',
  });
  assert.deepEqual(readSignature(''), { signature: null, phone: null, website: null, city: null, trade: null });
  assert.deepEqual(readSignature(null), { signature: null, phone: null, website: null, city: null, trade: null });
});

test('téléphones français, quelle que soit l’écriture', () => {
  assert.equal(findPhone('Mobile +33 (0)6 12 34 56 78'), '+33 6 12 34 56 78');
  assert.equal(findPhone('appelez le 0033 4 78 90 12 34'), '+33 4 78 90 12 34');
  assert.equal(findPhone('04-78-90-12-34'), '04 78 90 12 34');
  assert.equal(findPhone('Commande n° 123456789'), null, 'un numéro de commande n’est pas un téléphone');
  assert.equal(findPhone('SIRET 81234567800012'), null);
});

test('site : le domaine de l’entreprise, jamais une messagerie ou Mariages.net', () => {
  assert.equal(findWebsite('contact@atelier.fr — gmail.com'), null, 'une adresse e-mail n’est pas un site');
  assert.equal(findWebsite('Retrouvez-moi sur mariages.net/photographe'), null);
  assert.equal(findWebsite('instagram.com/studio et studio-bleu.com'), 'https://studio-bleu.com');
  assert.equal(findWebsite('instagram.com/studio'), 'https://instagram.com/studio', 'un réseau social, à défaut de site');
  assert.equal(findWebsite('Visitez https://fleurs-de-lune.fr/galerie.'), 'https://fleurs-de-lune.fr/galerie');
});

test('ville et métier', () => {
  assert.equal(findCity('8 place Bellecour\n69002 Lyon Cedex 02'), 'Lyon');
  assert.equal(findCity('13100 aix-en-provence, France'), 'Aix-En-Provence');
  assert.equal(findCity('Tel 01 23 45 67 89'), null);
  assert.equal(findTrade('Jean Dupont\nTraiteur événementiel | Lyon'), 'Traiteur événementiel · Lyon');
  assert.equal(findTrade('Le Domaine des Tilleuls, lieu de réception pour vos mariages, séminaires et anniversaires en Bourgogne du Sud'), 'Lieu de réception', 'ligne trop longue : le métier seulement');
  assert.equal(findTrade('Bonne journée\nMarie'), null);
});
