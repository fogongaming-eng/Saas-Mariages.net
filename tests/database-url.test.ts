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

test('identifiant du projet reconnu dans ce que l’on colle', async () => {
  const { supabaseProjectRef } = await import('../lib/integrations/database-url');
  const ref = 'wmiisvvmebbftynhknny';
  assert.equal(supabaseProjectRef(ref), ref);
  assert.equal(supabaseProjectRef(` ${ref}\n`), ref);
  assert.equal(supabaseProjectRef(`https://supabase.com/dashboard/project/${ref}?showConnect=true&connectTab=direct`), ref);
  assert.equal(supabaseProjectRef(`https://supabase.com/dashboard/project/${ref}/database/settings`), ref);
  assert.equal(supabaseProjectRef(`https://${ref}.supabase.co`), ref);
  assert.equal(supabaseProjectRef('npx skills add supabase/agent-skills'), null);
  assert.equal(supabaseProjectRef('https://supabase.com/dashboard/org/pwvdgrrhtzsesssbktua?showConnect=true'), null);
  assert.equal(supabaseProjectRef('abc'), null);
});

test('adresses candidates du pooler : Paris d’abord, deux générations, mot de passe encodé', async () => {
  const { poolerCandidates, SUPABASE_REGIONS } = await import('../lib/integrations/database-url');
  const candidates = poolerCandidates('wmiisvvmebbftynhknny', 'a@b');
  assert.equal(candidates.length, SUPABASE_REGIONS.length * 2);
  assert.equal(candidates[0], 'postgresql://postgres.wmiisvvmebbftynhknny:a%40b@aws-0-eu-west-3.pooler.supabase.com:6543/postgres');
  assert.ok(candidates.includes('postgresql://postgres.wmiisvvmebbftynhknny:a%40b@aws-1-eu-west-3.pooler.supabase.com:6543/postgres'));
});

test('recherche du serveur : la première adresse qui répond gagne ; sinon la raison la plus utile', async () => {
  const { firstWorkingUrl } = await import('../lib/integrations/database-url');
  const fail = (message: string, code?: string) => Object.assign(new Error(message), code ? { code } : {});
  const tenant = () => Promise.reject(fail('Tenant or user not found'));
  // Le bon serveur répond (même lentement) pendant que les autres refusent le projet.
  const found = await firstWorkingUrl(['a', 'b', 'c'], (url) => (url === 'b' ? new Promise((r) => setTimeout(r, 20)) : tenant()));
  assert.deepEqual(found, { url: 'b' });
  // Le bon serveur refuse le mot de passe : c'est le mot de passe qu'il faut corriger.
  const wrong = await firstWorkingUrl(['a', 'b'], (url) => (url === 'a' ? Promise.reject(fail('password authentication failed for user "postgres"', '28P01')) : tenant()));
  assert.deepEqual(wrong, { failure: 'mot_de_passe' });
  // Personne ne connaît le projet.
  assert.deepEqual(await firstWorkingUrl(['a', 'b'], tenant), { failure: 'projet_inconnu' });
  // Aucun serveur joignable (pas d'internet).
  assert.deepEqual(await firstWorkingUrl(['a'], () => Promise.reject(fail('getaddrinfo ENOTFOUND host', 'ENOTFOUND'))), { failure: 'injoignable' });
  assert.deepEqual(await firstWorkingUrl([], tenant), { failure: 'projet_inconnu' });
});
