/**
 * Assistant de connexion : l'adresse Supabase se colle telle que « Connect » l'affiche ([YOUR-PASSWORD]),
 * le mot de passe à part ; il est encodé, jamais affiché.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanPasted, databaseUrlAdvice, isDatabaseUrl, maskDatabaseUrl, needsPassword, withPassword } from '../lib/integrations/database-url';

const TEMPLATE = 'postgresql://postgres.abcdefghijkl:[YOUR-PASSWORD]@aws-0-eu-west-3.pooler.supabase.com:6543/postgres';

test('le gabarit de Supabase demande le mot de passe à part, puis le place encodé', () => {
  assert.equal(needsPassword(TEMPLATE), true);
  const url = withPassword(TEMPLATE, 'p@ss:w/rd#1');
  assert.equal(url, 'postgresql://postgres.abcdefghijkl:p%40ss%3Aw%2Frd%231@aws-0-eu-west-3.pooler.supabase.com:6543/postgres');
  assert.equal(needsPassword(url), false);
  // postgres.js relit le mot de passe décodé.
  assert.equal(decodeURIComponent(new URL(url).password), 'p@ss:w/rd#1');
});

test('une adresse sans mot de passe le demande aussi ; une adresse complète non', () => {
  const bare = 'postgresql://postgres.abcdefghijkl@aws-0-eu-west-3.pooler.supabase.com:6543/postgres';
  assert.equal(needsPassword(bare), true);
  assert.equal(decodeURIComponent(new URL(withPassword(bare, 'motdepasse')).password), 'motdepasse');
  assert.equal(needsPassword('postgresql://u:secret@host:6543/postgres'), false);
});

test('l’adresse affichée masque le mot de passe', () => {
  const masked = maskDatabaseUrl(withPassword(TEMPLATE, 'TresSecret123'));
  assert.equal(masked, 'postgresql://postgres.abcdefghijkl:•••@aws-0-eu-west-3.pooler.supabase.com:6543/postgres');
  assert.ok(!masked.includes('TresSecret123'));
  assert.equal(maskDatabaseUrl('pas une adresse'), 'adresse illisible');
});

test('copier-coller : espaces et guillemets autour retirés ; seules les adresses postgres sont acceptées', () => {
  assert.equal(cleanPasted(`  "${TEMPLATE}"\n`), TEMPLATE);
  assert.equal(isDatabaseUrl(TEMPLATE), true);
  assert.equal(isDatabaseUrl('https://supabase.com/dashboard/project/abc'), false);
  assert.equal(isDatabaseUrl('postgres://u:p@h/db'), true);
});

test('conseils : Direct connection (IPv6), mot de passe refusé, projet en pause', () => {
  assert.match(databaseUrlAdvice('postgresql://postgres:x@db.abcdefghijkl.supabase.co:5432/postgres', 'connexion refusée')!, /Transaction pooler/);
  assert.match(databaseUrlAdvice(TEMPLATE, 'mot de passe refusé')!, /Reset database password/);
  assert.match(databaseUrlAdvice(TEMPLATE, 'serveur injoignable (projet en pause ou connexion internet coupée)')!, /paused/);
  assert.equal(databaseUrlAdvice(TEMPLATE, 'connexion refusée'), null);
});
