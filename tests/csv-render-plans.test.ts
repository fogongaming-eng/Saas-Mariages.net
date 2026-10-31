import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLeadsCsv } from '../lib/leads/csv';
import { renderTemplate } from '../lib/leads/render';

test('importe un CSV à point-virgule avec guillemets et retours à la ligne', () => {
  const csv = '﻿Nom;E-mail;Date de l\'événement;Invités;Message\n"Léa & Thomas";lea@exemple.fr;14/06/2027;120;"Bonjour,\nvous êtes libres ?"\nInès;INES@EXEMPLE.FR;06/09/2027;;Merci';
  const rows = parseLeadsCsv(csv);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', phone: null, weddingDate: '2027-06-14', guests: 120, location: null, budget: null, message: 'Bonjour,\nvous êtes libres ?' });
  assert.equal(rows[1].email, 'ines@exemple.fr');
  assert.equal(rows[1].guests, null);
});

test('refuse un CSV sans colonne de nom ni d’e-mail', () => {
  assert.deepEqual(parseLeadsCsv('a,b\n1,2'), []);
});

test('remplit les variables d’un modèle', () => {
  const text = renderTemplate('Bonjour {{prenoms}}, pour le {{date}} à {{lieu}}. {{signature}} {{inconnu}}', { coupleName: 'Léa & Thomas', weddingDate: '2027-06-14', location: 'Lyon', guests: null }, { name: 'Atelier', signature: 'Camille' });
  assert.equal(text, 'Bonjour Léa & Thomas, pour le 14 juin 2027 à Lyon. Camille {{inconnu}}');
});

test('lancement gratuit : chaque espace reçoit les fonctions Essentiel', async () => {
  const { planForTeam, LAUNCH_PLAN, PLANS } = await import('../lib/plans');
  assert.equal(planForTeam(null), LAUNCH_PLAN);
  assert.equal(LAUNCH_PLAN.priceEur, 0);
  assert.equal(LAUNCH_PLAN.autoFollowUp, PLANS.essentiel.autoFollowUp);
});

test('forfaits payants : ouverts seulement si l’abonnement est actif', async () => {
  process.env.PAID_PLANS_ENABLED = 'true';
  const { planForTeam, PLANS } = await import('../lib/plans');
  assert.equal(planForTeam({ planName: 'Essentiel', subscriptionStatus: 'trialing' }), PLANS.essentiel);
  assert.equal(planForTeam({ planName: 'Pro', subscriptionStatus: 'active' }), PLANS.pro);
  assert.equal(planForTeam({ planName: 'Pro', subscriptionStatus: 'canceled' }), PLANS.decouverte);
  assert.equal(planForTeam(null), PLANS.decouverte);
  delete process.env.PAID_PLANS_ENABLED;
});

test('import : la colonne du nom n’est jamais « Nombre d’invités » ni l’e-mail du contact', () => {
  const csv = 'Nombre d’invités;Contact e-mail;Nom des mariés;Date\n120;lea@exemple.fr;Léa & Thomas;14/06/2027';
  const [row] = parseLeadsCsv(csv);
  assert.equal(row!.coupleName, 'Léa & Thomas');
  assert.equal(row!.email, 'lea@exemple.fr');
  assert.equal(row!.guests, 120);
  const [couple] = parseLeadsCsv('Couple,E-mail\nInès et Hugo,ines@exemple.fr');
  assert.equal(couple!.coupleName, 'Inès et Hugo');
});
