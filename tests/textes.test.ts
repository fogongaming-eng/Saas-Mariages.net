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

test('textes : une phrase construite sous un titre tient aussi en 80 caractères', () => {
  // Gabarit description={`…`} : chaque expression ${…} compte pour 6 caractères.
  const offenders = screens().flatMap(({ path, lines }) => lines.flatMap((line, index) => [...line.matchAll(/description=\{`([^`]*)`\}/g)]
    .map((match) => match[1]!.replace(/\$\{[^}]*\}/g, 'xxxxxx').length)
    .filter((length) => length > 80)
    .map((length) => `${path}:${index + 1} (${length})`)));
  assert.deepEqual(offenders, []);
});

test('textes : aucun émoji dans les pages et composants de l’espace', () => {
  const offenders = screens().flatMap(({ path, lines }) => lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !isComment(line) && /\p{Extended_Pictographic}/u.test(line))
    .map(({ index }) => `${path}:${index + 1}`));
  assert.deepEqual(offenders, []);
});

test('couleurs : ni vert écrit en dur ni accent décoratif dans l’espace', () => {
  // Les états passent par les variables (text-success, bg-success/10…) ou le badge commun ; le bleu reste au focus.
  const offenders = screens().flatMap(({ path, lines }) => lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => !isComment(line)
      && (/\b(?:bg|text|border)-(?:emerald|green|lime|teal)-\d/.test(line) || /accent="(?:green|violet|orange|red|pink|purple)"/.test(line)))
    .map(({ index }) => `${path}:${index + 1}`));
  assert.deepEqual(offenders, []);
});

test('textes : les notifications de démonstration s’écrivent comme les vraies', () => {
  const seed = readFileSync(resolve(root, 'lib/db/seed.ts'), 'utf8');
  assert.doesNotMatch(seed, / · /, 'pas de point médian dans une notification');
  assert.match(seed, /buildRecap\(/, 'le même récapitulatif que les vraies notifications (date en toutes lettres)');
});
