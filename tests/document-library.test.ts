import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('librairie de documents : les anciennes adresses mènent à « Fichiers Drive »', () => {
  for (const page of ['bibliotheque', 'librairie', 'documents-drive', 'drive']) {
    const source = readFileSync(resolve(root, `app/(app)/dashboard/${page}/page.tsx`), 'utf8');
    assert.match(source, /permanentRedirect\('\/dashboard\/fichiers'\)/);
  }
  assert.equal(existsSync(resolve(root, 'lib/google/drive.ts')), true);
  assert.equal(existsSync(resolve(root, 'lib/google/drive-api.ts')), true);
});

test('librairie de documents : le lien est présent dans la barre latérale', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8') + readFileSync(resolve(root, 'components/app/navigation.ts'), 'utf8');
  assert.match(sidebar, /\/dashboard\/fichiers/);
  assert.match(sidebar, /Fichiers/);
});
