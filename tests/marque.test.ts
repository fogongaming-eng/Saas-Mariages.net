// Aucun reste de la base technique dans les textes visibles (cahier des charges « Expérience client »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const FORBIDDEN = /\b(Next\.js|Vercel|SaaS Starter|ACME|shadcn|Lorem ipsum)\b/i;
// Citations légales assumées : l'hébergeur figure parmi les sous-traitants.
const ALLOWED = new Set([path.join('app', '(marketing)', 'confidentialite', 'page.tsx')]);

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : tsxFiles(full);
    return full.endsWith('.tsx') ? [full] : [];
  });
}

/** Chaînes et textes JSX d'un fichier, commentaires retirés. */
function visibleTexts(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`])\/\/.*$/gm, '$1');
  const strings = [...code.matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)].map((match) => match[0]);
  const jsx = [...code.matchAll(/>([^<>{}]+)</g)].map((match) => match[1]);
  return [...strings, ...jsx];
}

test('aucun texte visible ne mentionne la base technique (Next.js, Vercel, starter…)', () => {
  const offenders = [...tsxFiles('app'), ...tsxFiles('components')]
    .filter((file) => !ALLOWED.has(file))
    .flatMap((file) => visibleTexts(readFileSync(file, 'utf8')).filter((text) => FORBIDDEN.test(text)).map((text) => `${file} : ${text.trim().slice(0, 80)}`));
  assert.deepEqual(offenders, []);
});
