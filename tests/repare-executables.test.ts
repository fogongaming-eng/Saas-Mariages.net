/**
 * Dossier copié (Drive, archive, autre ordinateur) : « npm run demarrer » rend leur droit d'exécution aux programmes
 * de node_modules (sinon « Permission denied » au démarrage) et repère les liens devenus copies (réinstallation).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repairExecutables } from '../scripts/repare-executables.mjs';

const executable = (path: string) => (statSync(path).mode & 0o111) === 0o111;

function copiedFolder() {
  const root = join(mkdtempSync(join(tmpdir(), 'aumatly-copie-')), 'node_modules');
  const write = (path: string, mode = 0o644) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, '#!/usr/bin/env node\n');
    chmodSync(path, mode);
  };
  write(join(root, 'tsx', 'dist', 'cli.mjs'));
  write(join(root, '@esbuild', 'darwin-arm64', 'bin', 'esbuild'));
  write(join(root, 'drizzle-kit', 'node_modules', 'esbuild', 'bin', 'esbuild'));
  mkdirSync(join(root, '.bin'), { recursive: true });
  symlinkSync('../tsx/dist/cli.mjs', join(root, '.bin', 'tsx'));
  return root;
}

test('rend le droit d’exécution aux liens de .bin et aux dossiers bin/, y compris imbriqués', { skip: process.platform === 'win32' }, () => {
  const root = copiedFolder();
  assert.equal(executable(join(root, 'tsx', 'dist', 'cli.mjs')), false);
  const report = repairExecutables(root);
  assert.equal(report.fixed, 3);
  assert.deepEqual(report.brokenLinks, []);
  assert.ok(executable(join(root, 'tsx', 'dist', 'cli.mjs')));
  assert.ok(executable(join(root, '@esbuild', 'darwin-arm64', 'bin', 'esbuild')));
  assert.ok(executable(join(root, 'drizzle-kit', 'node_modules', 'esbuild', 'bin', 'esbuild')));
  // Deuxième passage : rien à refaire.
  assert.equal(repairExecutables(root).fixed, 0);
});

test('un lien de .bin devenu fichier ordinaire (copie) est signalé pour réinstallation', { skip: process.platform === 'win32' }, () => {
  const root = copiedFolder();
  writeFileSync(join(root, '.bin', 'next'), '#!/usr/bin/env node\nrequire("../server")\n');
  const report = repairExecutables(root);
  assert.deepEqual(report.brokenLinks, [join(root, '.bin', 'next')]);
});

test('dossier sans node_modules : rien à faire, aucune erreur', () => {
  assert.deepEqual(repairExecutables(join(tmpdir(), 'aumatly-absent', 'node_modules')), { fixed: 0, brokenLinks: [] });
});
