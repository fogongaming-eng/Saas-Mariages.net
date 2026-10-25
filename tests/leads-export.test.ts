import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, leadsCsv } from '../lib/leads/export';

test('cellule CSV : guillemets, séparateur, et aucune formule exécutable', () => {
  assert.equal(csvCell('Léa & Thomas'), 'Léa & Thomas');
  assert.equal(csvCell('Lyon; Rhône'), '"Lyon; Rhône"');
  assert.equal(csvCell('Il a dit "oui"'), '"Il a dit ""oui"""');
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+33612345678'), "'+33612345678");
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(120), '120');
});

test('export : en-tête français, BOM pour Excel, une ligne par demande', () => {
  const csv = leadsCsv([{
    id: 1, teamId: 1, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', phone: '06 12 34 56 78', phoneE164: '+33612345678',
    weddingDate: '2027-06-14', location: 'Domaine de Rochevieille', guests: 120, budget: 2500, status: 'gagne', source: 'mariages_net',
    createdAt: new Date('2026-10-20T09:12:00Z'), lastContactAt: null, notes: 'Appeler le soir\nAprès 19 h',
  } as never]);
  assert.ok(csv.startsWith('﻿Couple;E-mail;Téléphone;Date du mariage'));
  const [, row] = csv.trim().split('\r\n');
  assert.ok(row.startsWith("Léa & Thomas;lea@exemple.fr;06 12 34 56 78;14/06/2027;Domaine de Rochevieille;120;2500;Signé;Mariages.net;20/10/2026;;"));
  assert.ok(row.endsWith('"Appeler le soir\nAprès 19 h"'));
});
