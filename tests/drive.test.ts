import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('Google Drive : les fichiers attendus existent', () => {
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/drive/page.tsx')), true);
  assert.equal(existsSync(resolve(root, 'components/app/drive-explorer.tsx')), true);
  assert.equal(existsSync(resolve(root, 'lib/google/drive.ts')), true);
});

test('Google Drive : le lien est présent dans la barre latérale', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8') + readFileSync(resolve(root, 'components/app/navigation.ts'), 'utf8');
  assert.match(sidebar, /\/dashboard\/fichiers/);
});


