import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

// Textes de l'espace (spécification de la refonte, principe 3) : une phrase courte sous un titre, des informations séparées
// par des virgules, des libellés en casse normale.
const root = process.cwd();

function screens(): { path: string; lines: string[] }[] {
  const files: { path: string; lines: string[] }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.tsx')) files.push({ path: relative(root, path), lines: readFileSync(path, 'utf8').split('\n') });
    }
  };
  walk(resolve(root, 'app/(app)'));
  walk(resolve(root, 'components/app'));
  return files;
}

/** Une ligne de commentaire (// …, /* … *\/, {/* … *\/}) ne s'affiche pas : elle n'est pas un texte de l'interface. */
const isComment = (line: string) => /^\s*(\/\/|\/\*|\*|\{\/\*)/.test(line);

test('textes : aucun point médian dans les pages et composants de l’espace', () => {
  const offenders = screens().flatMap(({ path, lines }) => lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !isComment(line) && line.includes('·'))
    .map(({ index }) => `${path}:${index + 1}`));
  assert.deepEqual(offenders, []);
});

test('textes : aucun libellé en capitales', () => {
  const offenders = screens().flatMap(({ path, lines }) => lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /(?<![:\w-])uppercase\b/.test(line))
    .map(({ index }) => `${path}:${index + 1}`));
  assert.deepEqual(offenders, []);
});

test('textes : la phrase sous un titre tient en 80 caractères', () => {
  const offenders = screens().flatMap(({ path, lines }) => lines.flatMap((line, index) => [...line.matchAll(/description="([^"]*)"/g)]
    .filter((match) => match[1]!.length > 80)
    .map((match) => `${path}:${index + 1} (${match[1]!.length})`)));
  assert.deepEqual(offenders, []);
});
