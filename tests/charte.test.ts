import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

// Charte sombre (spécification de la refonte, 8 nov. 2026) : surfaces étagées, trois niveaux de texte, un seul accent.
const css = readFileSync(resolve(process.cwd(), 'app/globals.css'), 'utf8');
const start = css.indexOf('.dark {');
const dark = css.slice(start, css.indexOf('}', start));

function token(name: string): string {
  const match = dark.match(new RegExp(`(?:^|[\\s;{])--${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  assert.ok(match, `--${name} absent du bloc .dark`);
  return match[1]!.toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [light, darkest] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (darkest! + 0.05);
}

const SURFACES = ['background', 'card', 'secondary', 'muted', 'popover'];

test('charte : fond, surfaces étagées, textes et accent tels que la spécification les fixe', () => {
  assert.equal(token('background'), '#050505');
  assert.equal(token('card'), '#0c0c0c');
  assert.equal(token('secondary'), '#111111');
  assert.equal(token('muted'), '#171717');
  assert.equal(token('popover'), '#171717');
  assert.equal(token('foreground'), '#f0f0f0');
  assert.equal(token('muted-foreground'), '#8f8f8f');
  assert.equal(token('subtle-foreground'), '#5c5c5c');
  assert.equal(token('ring'), '#438bff');
  for (const name of ['border', 'border-subtle']) {
    const level = Number.parseInt(token(name).slice(1, 3), 16);
    assert.ok(level >= 0x1f && level <= 0x29, `--${name} hors de la plage #1F1F1F–#292929`);
  }
  assert.ok(luminance(token('border-subtle')) < luminance(token('border')), 'la séparation fine est plus discrète que la bordure');
});

test('charte : le texte principal et le texte secondaire restent lisibles (≥ 4,5:1) sur chaque surface', () => {
  for (const surface of SURFACES) {
    for (const text of ['foreground', 'muted-foreground']) {
      const ratio = contrast(token(text), token(surface));
      assert.ok(ratio >= 4.5, `--${text} sur --${surface} : ${ratio.toFixed(2)}:1`);
    }
  }
  // Le tertiaire ne porte que du texte non essentiel (indications, éléments désactivés).
  assert.ok(contrast(token('subtle-foreground'), token('background')) >= 3);
});

test('charte : les nouveaux jetons sont utilisables en classes Tailwind', () => {
  assert.match(css, /--color-border-subtle:\s*var\(--border-subtle\)/);
  assert.match(css, /--color-subtle-foreground:\s*var\(--subtle-foreground\)/);
});

test('charte : aucune couleur écrite en dur dans les pages et composants de l’espace', () => {
  const root = process.cwd();
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.tsx')) {
        const hits = readFileSync(path, 'utf8').match(/\[#[0-9a-fA-F]{3,8}\]|\b(?:text|bg|border|divide|ring|outline)-white\b/g);
        if (hits) offenders.push(`${relative(root, path)} (${hits.length})`);
      }
    }
  };
  walk(resolve(root, 'app/(app)'));
  walk(resolve(root, 'components/app'));
  assert.deepEqual(offenders, []);
});

test('charte : pas de halo coloré qui suit la souris (décision du fondateur, 14 nov. 2026)', () => {
  const layout = readFileSync(resolve(process.cwd(), 'app/layout.tsx'), 'utf8');
  assert.doesNotMatch(layout, /AmbientSpotlight|ambient-spotlight/, 'le halo violet et cyan a été retiré : le bleu reste au focus');
  assert.doesNotMatch(layout, /radial-gradient/);
});
