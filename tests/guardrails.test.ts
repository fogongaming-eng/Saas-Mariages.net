import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkBeforeDraft, checkDraft, expressesDiscontent, extractAmounts, maxDiscountPercent, promisesAvailability, stripEmoji,
} from '../lib/control/guardrails';

const lead = { status: 'nouveau', weddingDate: '2027-06-12', message: 'Bonjour' };
const profile = { pricing: 'Formule journée : 1 500 €\nFormule soirée 900', offers: 'Album 250 €' };
const draft = (body: string) => ({ subject: 'Votre demande', body });

test('montants : normalisés quelle que soit l’écriture', () => {
  assert.deepEqual(extractAmounts('1 500 €, 1.500 euros, 1500€ et 99,90 €'), ['1500', '99,90']);
  assert.deepEqual(extractAmounts('rien à signaler'), []);
});

test('article 4 : un montant du profil passe, un montant inventé est signalé', () => {
  assert.equal(checkDraft({ draft: draft('La formule journée est à 1500 €, la soirée à 900 €.'), profile, lead, dateBlocked: false }).checks.length, 0);
  const result = checkDraft({ draft: draft('Je vous propose la formule à 2 200 €.'), profile, lead, dateBlocked: false });
  assert.equal(result.checks.length, 1);
  assert.match(result.checks[0]!, /2200 €/);
  assert.equal(result.violations[0]!.ruleId, 'ARTICLE 4');
});

test('article 4 : sans profil, tout montant est à vérifier', () => {
  const result = checkDraft({ draft: draft('Comptez 800 €.'), profile: null, lead, dateBlocked: false });
  assert.equal(result.checks.length, 1);
});

test('article 4 : promesse de disponibilité détectée, formule de politesse ignorée', () => {
  assert.equal(promisesAvailability('Bonne nouvelle, je suis disponible le 12 juin !'), true);
  assert.equal(promisesAvailability('Votre date est encore libre.'), true);
  assert.equal(promisesAvailability('Nous sommes libres ce jour-là.'), true);
  assert.equal(promisesAvailability('Je bloque la date pour vous.'), true);
  assert.equal(promisesAvailability('Je reste disponible pour en discuter.'), false);
  assert.equal(promisesAvailability('Je suis disponible pour en parler par téléphone.'), false);
});

test('article 4 : disponibilité promise sur une date réservée = blocage', () => {
  const result = checkDraft({ draft: draft('Je suis disponible le 12 juin.'), profile, lead, dateBlocked: true });
  assert.equal(result.violations.some((v) => v.ruleId === 'ARTICLE 4' && v.severity === 'block'), true);
  assert.equal(result.checks.length, 1);
});

test('article 4 : disponibilité promise sans date connue = à confirmer ; date libre = rien', () => {
  assert.equal(checkDraft({ draft: draft('Je suis disponible le jour J.'), profile, lead: { ...lead, weddingDate: null }, dateBlocked: false }).checks.length, 1);
  assert.equal(checkDraft({ draft: draft('Je suis disponible le 12 juin.'), profile, lead, dateBlocked: false }).checks.length, 0);
});

test('article 5 : emoji retirés, sans autre point à vérifier', () => {
  assert.equal(stripEmoji('Merci 😊 et à bientôt 🎉'), 'Merci et à bientôt');
  const result = checkDraft({ draft: draft('Merci pour votre message 💍\nÀ bientôt'), profile, lead, dateBlocked: false });
  assert.equal(result.body, 'Merci pour votre message\nÀ bientôt');
  assert.equal(result.checks.length, 0);
  assert.equal(result.violations[0]!.severity, 'info');
});

test('article 3 : remise au-delà de 15 % signalée', () => {
  assert.equal(maxDiscountPercent('une remise de 20 % sur la formule'), 20);
  assert.equal(maxDiscountPercent('10 % de réduction'), 10);
  assert.equal(maxDiscountPercent('TVA à 20 % incluse'), 0);
  assert.equal(checkDraft({ draft: draft('Je vous accorde une remise de 25 %.'), profile, lead, dateBlocked: false }).checks.length, 1);
  assert.equal(checkDraft({ draft: draft('Je vous accorde une remise de 10 %.'), profile, lead, dateBlocked: false }).checks.length, 0);
});

test('article 8 : couple mécontent = escalade', () => {
  assert.equal(expressesDiscontent('Nous sommes très déçus de votre prestation, nous voulons être remboursés.'), true);
  assert.equal(expressesDiscontent('Merci beaucoup, à très vite !'), false);
  const result = checkDraft({ draft: draft('Bonjour, je comprends.'), profile, lead, dateBlocked: false, lastReceived: 'C’est inadmissible.' });
  assert.equal(result.escalation, 'client_mecontent');
  assert.equal(result.checks.length, 1);
});

test('article 5 : aucune relance sur une demande close', () => {
  assert.equal(checkBeforeDraft({ lead: { ...lead, status: 'perdu' }, mode: 'relance' })[0]!.severity, 'block');
  assert.equal(checkBeforeDraft({ lead: { ...lead, status: 'gagne' }, mode: 'relance' }).length, 1);
  assert.equal(checkBeforeDraft({ lead: { ...lead, status: 'perdu' }, mode: 'reponse' }).length, 0);
  assert.equal(checkBeforeDraft({ lead: { ...lead, status: 'repondu' }, mode: 'relance' }).length, 0);
});

test('article 5 : tutoiement détecté, « le ton » ne l’est pas', async () => {
  const { tutoie } = await import('../lib/control/guardrails');
  assert.equal(tutoie('Merci pour ton message, tu es adorable.'), true);
  assert.equal(tutoie('Je te propose un appel ? Toi et ta moitié.'), true);
  assert.equal(tutoie('Le ton de la journée sera doux. Vous êtes les bienvenus.'), false);
  const result = checkDraft({ draft: draft('Merci pour ton message.'), profile, lead, dateBlocked: false });
  assert.equal(result.checks.length, 1);
  assert.equal(result.corrections.length, 1);
});

test('chaque problème réparable donne une consigne de correction ; l’escalade non', () => {
  const result = checkDraft({ draft: draft('Je suis disponible le 12 juin, pour 3 000 € avec 30 % de remise.'), profile, lead, dateBlocked: true, lastReceived: 'Inadmissible.' });
  assert.equal(result.corrections.length, 3);
  assert.equal(result.checks.length, 4);
});

test('refuser une remise n’est pas en annoncer une', () => {
  assert.equal(maxDiscountPercent('Je ne peux malheureusement pas accorder une remise de 50 %.'), 0);
  assert.equal(maxDiscountPercent('Une remise de 50 % est impossible.'), 0);
  assert.equal(maxDiscountPercent('Je ne pratique aucune remise de 50 %. Mais je vous offre 20 % de réduction.'), 20);
});

test('date inconnue : la question est reconnue sous plusieurs formes', async () => {
  const { asksForDate } = await import('../lib/control/guardrails');
  assert.equal(asksForDate('Quelle est la date de votre mariage ?'), true);
  assert.equal(asksForDate('Pourriez-vous m’indiquer la date exacte de votre mariage.'), true);
  assert.equal(asksForDate('Quand aura lieu votre mariage ?'), true);
  assert.equal(asksForDate('Je vous propose un appel.'), false);
  const result = checkDraft({ draft: draft('Merci pour votre message, appelons-nous.'), profile, lead: { ...lead, weddingDate: null }, dateBlocked: false });
  assert.equal(result.corrections.length, 1);
  assert.equal(result.checks.length, 0);
});

test('rappeler le budget du couple n’est pas inventer un prix', () => {
  assert.equal(checkDraft({ draft: draft('Votre budget de 2 500 € est bien noté.'), profile, lead: { ...lead, budget: 2500 }, dateBlocked: false }).checks.length, 0);
});
