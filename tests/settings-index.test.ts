import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { SETTINGS_ENTRIES, SETTINGS_GROUPS, fold, hiddenSettingsFor, searchSettings } from '../components/app/settings-index';

test('réglages : chaque catégorie mène à une vraie page, sans doublon', () => {
  const hrefs = SETTINGS_ENTRIES.map((entry) => entry.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.ok(SETTINGS_GROUPS.every((group) => group.items.length > 0));
  for (const href of ['/dashboard/compte', '/dashboard/equipe', '/dashboard/automatisations', '/dashboard/parametres/ia', '/dashboard/abonnement']) assert.ok(hrefs.includes(href), href);
});

test('recherche des réglages : sans accents, par mots-clés, le titre d’abord', () => {
  assert.equal(fold('Téléphone ÉQUIPE'), 'telephone equipe');
  assert.equal(searchSettings('mot de passe')[0]!.href, '/dashboard/compte');
  assert.equal(searchSettings('qr code')[0]!.href, '/dashboard/equipe');
  assert.equal(searchSettings('gmail')[0]!.href, '/dashboard/automatisations');
  assert.equal(searchSettings('gemini')[0]!.href, '/dashboard/parametres/ia');
  assert.ok(searchSettings('telephone').some((entry) => entry.href === '/dashboard/automatisations'), 'sans accent : « telephone » trouve « téléphone »');
  assert.equal(searchSettings('profils')[0]!.href, '/dashboard/equipe', 'le titre passe avant les mots-clés');
  assert.deepEqual(searchSettings('zzzz'), []);
  assert.equal(searchSettings('   ').length, SETTINGS_ENTRIES.length);
});

test('réglage « Salutation » : trouvé par « bonjour » ou « accueil », réservé au responsable de l’espace', () => {
  assert.equal(searchSettings('bonjour')[0]!.href, '/dashboard/parametres/salutation');
  assert.equal(searchSettings('accueil animation')[0]!.href, '/dashboard/parametres/salutation');
  assert.deepEqual(hiddenSettingsFor({ kind: 'compte' }, 'owner'), []);
  assert.deepEqual(hiddenSettingsFor({ kind: 'compte' }, 'member'), ['/dashboard/parametres/salutation']);
  assert.deepEqual(hiddenSettingsFor({ kind: 'profil' }, 'member'), ['/dashboard/compte', '/dashboard/parametres/salutation']);
});

test('chaque page des Paramètres porte le nom de son entrée du menu', () => {
  const mismatches = SETTINGS_ENTRIES.flatMap((entry) => {
    const file = `app/(app)${entry.href}/page.tsx`;
    if (!existsSync(file)) return [];
    const title = readFileSync(file, 'utf8').match(/<PageHeader[\s\S]*?title=["{]`?([^"`}]*)/)?.[1];
    return title === undefined || title === entry.title ? [] : [`${entry.href} : « ${title} » au lieu de « ${entry.title} »`];
  });
  assert.deepEqual(mismatches, []);
});

test('réglage « Automatisations » : trouvé par « automatique », « relance automatique » ou « sans relecture »', () => {
  assert.ok(SETTINGS_ENTRIES.some((entry) => entry.href === '/dashboard/parametres/automatisations' && entry.title === 'Automatisations'));
  for (const query of ['automatique', 'relance automatique', 'sans relecture', 'envoi automatique', 'automatisation']) {
    assert.equal(searchSettings(query)[0]?.href, '/dashboard/parametres/automatisations', query);
  }
});
