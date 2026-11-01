import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('module Tableur : les fichiers attendus existent', () => {
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/tableur/page.tsx')), true);
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/tableur/actions.ts')), true);
  assert.equal(existsSync(resolve(root, 'components/app/spreadsheet-editor.tsx')), true);
  assert.equal(existsSync(resolve(root, 'lib/google/sheets.ts')), true);
});

test('module Tableur : le lien hub est présent dans la barre latérale', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8') + readFileSync(resolve(root, 'components/app/navigation.ts'), 'utf8');
  assert.match(sidebar, /\/dashboard\/fichiers/);
  assert.match(sidebar, /Fichiers/);
});

test('module Tableur : l’éditeur sérialise les cellules en JSON', () => {
  const component = readFileSync(resolve(root, 'components/app/spreadsheet-editor.tsx'), 'utf8');
  assert.match(component, /JSON\.stringify\(values\)/);
  assert.match(component, /name="values"/);
});


