import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();

test('accueil : la page du tableau de bord existe', () => {
  assert.equal(existsSync(resolve(root, 'app/(app)/dashboard/page.tsx')), true);
});

test('navigation : chaque page de l’espace est accessible depuis la barre latérale ou un menu', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8') + readFileSync(resolve(root, 'components/app/navigation.ts'), 'utf8');
  // Menu simple : huit entrées et Paramètres ; les pages sœurs sont des onglets (navigation.ts).
  for (const entry of ['Accueil', 'Demandes', 'E-mails', 'Agenda', 'Tâches', 'Devis et contrats', 'Tableur', 'Fichiers', 'Paramètres']) assert.match(sidebar, new RegExp(`label: '${entry}'`));
  // Pages joignables ailleurs : l'aide (menu Aide), « À traiter » (bandeau de l'accueil), les appels entrants et les pages de détail.
  const elsewhere = new Set(['aide', 'notifications']);
  const dashboard = resolve(root, 'app/(app)/dashboard');
  for (const entry of readdirSync(dashboard, { withFileTypes: true })) {
    const page = resolve(dashboard, entry.name, 'page.tsx');
    if (!entry.isDirectory() || !existsSync(page) || elsewhere.has(entry.name)) continue;
    // Une adresse inconnue de l'espace ([...introuvable]) n'est pas une page : elle affiche la page introuvable.
    if (entry.name.startsWith('[')) continue;
    if (/permanentRedirect\(/.test(readFileSync(page, 'utf8'))) continue;
    assert.ok(sidebar.includes(`'/dashboard/${entry.name}'`), `/dashboard/${entry.name} manque dans la barre latérale`);
  }
});

test('navigation : aucun compteur écrit en dur, tous viennent des données de l’équipe', () => {
  const sidebar = readFileSync(resolve(root, 'components/app/sidebar.tsx'), 'utf8');
  assert.doesNotMatch(sidebar, /badge:\s*["'`]\d/);
  const layout = readFileSync(resolve(root, 'app/(app)/dashboard/layout.tsx'), 'utf8');
  assert.match(layout, /counters=\{\{ newLeads, todo, mailsToReview, tasks \}\}/);
});
