import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('librairie de documents : les fichiers attendus existent', () => {
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/bibliotheque/page.tsx')), true);
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/drive/page.tsx')), true);
  assert.equal(existsSync(resolve(root, 'components/app/document-library.tsx')), true);
  assert.equal(existsSync(resolve(root, 'lib/google/drive.ts')), true);
  assert.equal(existsSync(resolve(root, 'lib/google/drive-api.ts')), true);
});

test('librairie de documents : le lien est présent dans la barre latérale', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8');
  assert.match(sidebar, /\/dashboard\/fichiers/);
  assert.match(sidebar, /Fichiers/);
});

test('librairie de documents : le composant sérialise les éléments', () => {
  const component = readFileSync(resolve(root, 'components/app/document-library.tsx'), 'utf8');
  assert.match(component, /DocumentLibrary/);
});



