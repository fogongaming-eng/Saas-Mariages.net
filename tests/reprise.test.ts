/**
 * Reprise d'une ancienne base dans le moteur PostgreSQL d'Aumatly, sur une vraie base (PGlite, schéma à jour).
 * Données fictives au format de l'export Supabase (schéma 0013) : colonnes manquantes ou inconnues, compte Google
 * sans nom, lien vers une exécution d'agent non reprise.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '../lib/db/schema';
import { importReprise, isRepriseFile, type RepriseFile } from '../lib/db/reprise';
import { FILE } from './fixtures/reprise';

async function engine() {
  const pg = new PGlite();
  await migrate(drizzle(pg, { schema }), { migrationsFolder: './lib/db/migrations' });
  const run = (target: { query: PGlite['query'] }) => async (query: string, params?: unknown[]) => (await target.query(query, params)).rows as Record<string, unknown>[];
  const reprise = (file: RepriseFile) => pg.transaction((tx) => importReprise(run(tx as never), file));
  return { pg, exec: run(pg), reprise };
}

test('reprend comptes, équipes, réglages et demandes en gardant leurs identifiants', async () => {
  const { exec, reprise } = await engine();
  const result = await reprise(FILE);
  assert.equal(result.status, 'importe');
  assert.deepEqual(result.status === 'importe' && result.counts, {
    teams: 2, users: 2, team_members: 2, agents: 1, agent_budget: 1, business_profiles: 1, templates: 1, leads: 1,
    lead_messages: 1, notifications: 1, constitution_violations: 1, activity_logs: 1,
    runtime_profiles: 0, // déjà créé par la migration 0005 : gardé tel quel
  });
  const [lead] = await exec('select id, team_id, couple_name, wedding_date::text as day from leads');
  assert.deepEqual(lead, { id: 7, team_id: 2, couple_name: 'Julie & Paul', day: '2027-06-14' });
  const [team] = await exec('select follow_up_days from teams where id = 1');
  assert.deepEqual(team!.follow_up_days, [3, 7]);
  const [violation] = await exec('select run_id, detail from constitution_violations');
  assert.deepEqual(violation, { run_id: null, detail: { message: 'Date inconnue.' } });
});

test('comptes repris utilisables : nom complété, connexion par mot de passe et par Google', async () => {
  const { exec, reprise } = await engine();
  await reprise(FILE);
  const users = await exec('select id, name, email_verified from users order by id');
  assert.deepEqual(users, [{ id: 1, name: 'Camille Test', email_verified: false }, { id: 2, name: 'pro.test', email_verified: true }]);
  const accounts = await exec('select user_id, provider_id, account_id from auth_accounts order by user_id, provider_id');
  assert.deepEqual(accounts, [
    { user_id: 1, provider_id: 'credential', account_id: '1' },
    { user_id: 2, provider_id: 'credential', account_id: '2' },
    { user_id: 2, provider_id: 'google', account_id: '108450318588087000000' },
  ]);
});

test('les compteurs repartent après les identifiants repris', async () => {
  const { exec, reprise } = await engine();
  await reprise(FILE);
  const [lead] = await exec(`insert into leads (team_id, couple_name, message, source) values (2, 'Nouveau', 'Bonjour', 'email') returning id`);
  assert.equal(lead!.id, 8);
  const [agent] = await exec(`insert into agents (name, role) values ('redaction', 'Rédige') returning id`);
  assert.equal(agent!.id, 165);
});

test('relancer la reprise ne crée aucun doublon', async () => {
  const { exec, reprise } = await engine();
  await reprise(FILE);
  assert.deepEqual(await reprise(FILE), { status: 'deja_fait' });
  const [{ n }] = await exec('select count(*)::int as n from leads') as { n: number }[];
  assert.equal(n, 1);
});

test('une base qui contient déjà un autre compte au même numéro n’est pas modifiée', async () => {
  const { exec, reprise } = await engine();
  await exec(`insert into users (id, name, email, password_hash) values (1, 'Autre', 'autre@exemple.fr', 'x')`);
  const result = await reprise(FILE);
  assert.equal(result.status, 'conflit');
  const [{ n }] = await exec('select count(*)::int as n from teams') as { n: number }[];
  assert.equal(n, 0);
});

test('reconnaît un fichier de reprise', () => {
  assert.equal(isRepriseFile(FILE), true);
  assert.equal(isRepriseFile({ tables: {} }), false);
  assert.equal(isRepriseFile(null), false);
});

test('le compte de démonstration et son équipe ne sont jamais repris dans la vraie base', async () => {
  const { exec, reprise } = await engine();
  const withDemo: RepriseFile = {
    ...FILE,
    tables: {
      ...FILE.tables,
      teams: [...FILE.tables.teams!, { id: 9, name: 'Atelier Démo', inbound_token: 'dddddddddddddddddddddddd' }],
      users: [...FILE.tables.users!, { id: 9, name: 'Démo', email: 'demo@aumatly.fr', password_hash: 'x', role: 'owner' }],
      team_members: [...FILE.tables.team_members!, { id: 9, user_id: 9, team_id: 9, role: 'owner' }],
      leads: [...FILE.tables.leads!, { id: 99, team_id: 9, couple_name: 'Couple inventé', message: 'Bonjour', source: 'mariages_net' }],
      activity_logs: [...FILE.tables.activity_logs!, { id: 99, team_id: 9, user_id: 9, action: 'SIGN_IN' }],
    },
  };
  const result = await reprise(withDemo);
  assert.equal(result.status, 'importe');
  const [counts] = await exec(`select (select count(*)::int from users where email = 'demo@aumatly.fr') as demo,
    (select count(*)::int from teams where id = 9) as team, (select count(*)::int from leads where id = 99) as lead,
    (select count(*)::int from users) as users`);
  assert.deepEqual(counts, { demo: 0, team: 0, lead: 0, users: 2 });
});

