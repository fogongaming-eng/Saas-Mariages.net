/**
 * Ressources de l'application Android : chaque style Material 3 d'un écran existe dans la bibliothèque déclarée
 * (com.google.android.material 1.12). Un style inexistant casse la compilation de l'application signée sur GitHub.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LAYOUTS = join('android', 'app', 'src', 'main', 'res', 'layout');
// Styles Material 3 vérifiés dans la bibliothèque (le bouton plein est « Widget.Material3.Button », sans suffixe).
const MATERIAL3 = new Set([
  'Widget.Material3.Button',
  'Widget.Material3.Button.TonalButton',
  'Widget.Material3.Button.OutlinedButton',
  'Widget.Material3.Button.TextButton',
  'Widget.Material3.Button.ElevatedButton',
  'Widget.Material3.TextInputLayout.OutlinedBox',
  'Widget.Material3.TextInputLayout.FilledBox',
]);

test('les écrans Android n’utilisent que des styles Material 3 qui existent', () => {
  const unknown: string[] = [];
  for (const file of readdirSync(LAYOUTS).filter((name) => name.endsWith('.xml'))) {
    const xml = readFileSync(join(LAYOUTS, file), 'utf8');
    for (const match of xml.matchAll(/@style\/(Widget\.Material3\.[\w.]+)/g)) {
      if (!MATERIAL3.has(match[1]!)) unknown.push(`${file} : ${match[1]}`);
    }
  }
  assert.deepEqual(unknown, []);
});

test('aucune classe déclarée deux fois dans le paquet de l’application (même privée, même nom de fichier .class)', () => {
  const SOURCES = join('android', 'app', 'src', 'main', 'java', 'fr', 'aumatly', 'app');
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const file of readdirSync(SOURCES).filter((name) => name.endsWith('.kt'))) {
    const code = readFileSync(join(SOURCES, file), 'utf8');
    for (const match of code.matchAll(/^(?:(?:private|internal|data|sealed|enum|abstract|open)\s+)*(?:class|object|interface)\s+(\w+)/gm)) {
      const name = match[1]!;
      if (seen.has(name)) duplicates.push(`${name} : ${seen.get(name)} et ${file}`);
      else seen.set(name, file);
    }
  }
  assert.deepEqual(duplicates, []);
});
