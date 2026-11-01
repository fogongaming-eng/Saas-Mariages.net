import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('module Tableur : le tableur intégré et son enregistrement existent', () => {
  for (const file of [
    'app/(app)/dashboard/tableur/page.tsx',
    'app/(app)/dashboard/tableur/workbook-actions.ts',
    'app/(app)/dashboard/fichiers/sheet/[id]/page.tsx',
    'components/app/google-sheet-workbook.tsx',
    'lib/google/workbook.ts',
    'lib/google/workbook-api.ts',
  ]) assert.equal(existsSync(resolve(root, file)), true, file);
  // L'ancienne grille de cases sans outils a disparu.
  assert.equal(existsSync(resolve(root, 'components/app/spreadsheet-editor.tsx')), false);
  assert.equal(existsSync(resolve(root, 'components/app/fichier-spreadsheet-editor.tsx')), false);
});

test('module Tableur : le lien hub est présent dans la barre latérale', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8') + readFileSync(resolve(root, 'components/app/navigation.ts'), 'utf8');
  assert.match(sidebar, /\/dashboard\/fichiers/);
  assert.match(sidebar, /Fichiers/);
});

test('module Tableur : palette d’outils complète, en français, enregistrement automatique', () => {
  const component = readFileSync(resolve(root, 'components/app/google-sheet-workbook.tsx'), 'utf8');
  for (const preset of ['UniverSheetsCorePreset', 'UniverSheetsSortPreset', 'UniverSheetsFilterPreset', 'UniverSheetsFindReplacePreset']) assert.match(component, new RegExp(preset));
  assert.match(component, /toolbar: true/);
  assert.match(component, /formulaBar: true/);
  assert.match(component, /LocaleType\.FR_FR/);
  assert.match(component, /saveWorkbookAction/);
});
