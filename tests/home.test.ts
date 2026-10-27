import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('accueil : la page du tableau de bord existe', () => {
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/page.tsx')), true);
});

test('navigation : la barre latérale expose les pôles d\'action', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8');
  assert.match(sidebar, /OPÉRATIONS/);
  assert.match(sidebar, /GESTION & ATELIER/);
  assert.match(sidebar, /Accueil/);
  assert.match(sidebar, /Demandes/);
  assert.match(sidebar, /Agenda/);
  assert.match(sidebar, /Boîte mail/);
  assert.match(sidebar, /Devis & Cash/);
  assert.match(sidebar, /Fichiers Drive/);
  assert.match(sidebar, /Rapports/);
  assert.match(sidebar, /⚙️ Réglages/);
  assert.match(sidebar, /Aumatly/);
});
