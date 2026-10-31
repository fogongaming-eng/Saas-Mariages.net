import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('Google Drive library : les fichiers attendus existent', () => {
  assert.equal(existsSync(resolve(root, 'lib/google/drive-api.ts')), true);
  assert.equal(existsSync(resolve(root, 'components/app/google-drive-library.tsx')), true);
});

test('Google Drive library : exports driveRequest', () => {
  const lib = readFileSync(resolve(root, 'lib/google/drive-api.ts'), 'utf8');
  assert.match(lib, /export async function driveRequest/);
});
