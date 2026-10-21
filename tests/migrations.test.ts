import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Drizzle n'applique une migration que si sa date est postérieure à la dernière appliquée :
// une date dans le désordre est sautée en silence sur une base existante (local ou Supabase).
test('les migrations sont datées dans l’ordre', () => {
  const journal = JSON.parse(readFileSync('lib/db/migrations/meta/_journal.json', 'utf8')) as { entries: { tag: string; when: number }[] };
  for (let i = 1; i < journal.entries.length; i++) {
    const [previous, current] = [journal.entries[i - 1]!, journal.entries[i]!];
    assert.ok(current.when > previous.when, `${current.tag} doit être daté après ${previous.tag}`);
  }
});
