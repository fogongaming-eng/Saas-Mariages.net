import assert from 'node:assert/strict';
import test from 'node:test';
import { checkProposal, ownText, profileSources } from '@/lib/onboarding-ai/profile-sources';

test('e-mails envoyés : seul le texte du prestataire est gardé, sans la citation du message d’origine', () => {
  const mail = 'Bonjour Léa,\n\nMa formule Signature est à 2 400 €.\n\nBelle journée,\nCamille — Atelier Lumière\n\nLe mar. 12 mars 2026 à 10:02, Léa <lea@exemple.fr> a écrit :\n> Bonjour, quel est votre tarif ?\n> Merci';
  assert.equal(ownText(mail), 'Bonjour Léa,\n\nMa formule Signature est à 2 400 €.\n\nBelle journée,\nCamille — Atelier Lumière');
  assert.equal(ownText('Merci !\n> ancien message\nFrom: someone'), 'Merci !');
});

test('sources : résumé lisible pour le prestataire, montants qu’il a lui-même écrits', () => {
  const sources = profileSources({
    teamName: 'Atelier Lumière',
    googleName: 'Camille Martin',
    sentEmails: [
      { subject: 'Re: Votre mariage', to: 'lea@exemple.fr', text: 'Bonjour, ma formule Essentielle est à 1 600 € et la Signature à 2 400 €.\nCamille' },
      { subject: 'ok', to: 'x@exemple.fr', text: 'Merci' },
    ],
    platformRequests: [{ subject: 'Nouvelle demande pour Atelier Lumière', body: 'Léa vous a envoyé une demande' }],
    appReplies: [],
    templates: [],
    catalog: [{ name: 'Album', description: null, priceCents: 15050, unit: 'pièce' }],
  });
  assert.deepEqual(sources.summary, ['1 e-mail que vous avez envoyé', '1 demande reçue via Mariages.net', '1 tarif du catalogue']);
  assert.ok(sources.amounts.has('1600') && sources.amounts.has('2400') && sources.amounts.has('150,50'));
  assert.match(sources.text, /Nom du compte Google : Camille Martin/);
  assert.match(sources.text, /Demande reçue via Mariages.net n° 1 — objet : Nouvelle demande pour Atelier Lumière/);
  assert.doesNotMatch(sources.text, /E-mail envoyé n° 2/, 'un e-mail trop court n’apprend rien');
});

test('proposition de l’IA : un prix jamais écrit par le prestataire est retiré avec sa ligne, et signalé', () => {
  const { data, checks } = checkProposal({
    trade: ' Photographe de mariage ', city: 'Lyon', serviceArea: null, description: 'Un regard doux et naturel.',
    offers: 'Formule Essentielle : 1 600 €\nFormule Prestige : 3 900 €\nAlbum premium', pricing: 'Signature : 2 400 €\nDrone : 350 €',
    tone: 'chaleureux', signature: '',
  }, new Set(['1600', '2400']));
  assert.deepEqual(data, {
    trade: 'Photographe de mariage', city: 'Lyon', description: 'Un regard doux et naturel.',
    offers: 'Formule Essentielle : 1 600 €\nAlbum premium', pricing: 'Signature : 2 400 €', tone: 'chaleureux',
  });
  assert.equal(checks.length, 1);
  assert.match(checks[0]!, /3900 €, 350 €/);
});
