import assert from 'node:assert/strict';
import test from 'node:test';
import { estMigree, versPortail } from '@/lib/portail/liens';

// Portail unifié : seuls les liens vers une page déjà migrée changent d'adresse ; les autres restent dans l'ancienne
// interface, servie derrière la porte d'entrée, pour qu'aucun module ne devienne inaccessible pendant la migration.
test('liens du portail : pages migrées converties, requête et ancre gardées', () => {
  assert.equal(versPortail('/dashboard'), '/accueil');
  assert.equal(versPortail('/dashboard/'), '/accueil');
  assert.equal(versPortail('/dashboard/demandes'), '/demandes');
  assert.equal(versPortail('/dashboard/demandes/42'), '/demandes/42');
  assert.equal(versPortail('/dashboard/demandes?statut=nouveau'), '/demandes?statut=nouveau');
  assert.equal(versPortail('/dashboard/demandes/42#conversation'), '/demandes/42#conversation');
});

test('liens du portail : pages pas encore migrées et liens externes inchangés', () => {
  for (const href of ['/dashboard/agenda', '/dashboard/taches?tache=3', '/dashboard/demandes/nouvelle', '/dashboard/demandes/42/devis', '/dashboard/emails?categorie=devis', 'https://exemple.fr/dashboard', 'mailto:a@b.fr']) {
    assert.equal(versPortail(href), href, href);
  }
  assert.equal(estMigree('/dashboard/demandes/7'), true);
  assert.equal(estMigree('/dashboard/agenda'), false);
});
