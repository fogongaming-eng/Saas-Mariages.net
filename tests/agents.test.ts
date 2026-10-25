// Boucle produit ↔ agents : retours des prestataires, erreurs serveur, signaux agrégés.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.PGLITE_DIR = mkdtempSync(path.join(tmpdir(), 'aumatly-agents-'));
process.env.AUTH_SECRET = 'secret-de-test-'.padEnd(64, 'x');
delete process.env.POSTGRES_URL;

let m: any;
before(async () => {
  const { getDb } = await import('../lib/db/drizzle');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(getDb() as never, { migrationsFolder: './lib/db/migrations' });
  m = {
    db: getDb(),
    schema: await import('../lib/db/schema'),
    feedback: await import('../lib/feedback'),
    errors: await import('../lib/error-log'),
    signals: await import('../lib/agents/signals'),
    auth: await import('../lib/agents/auth'),
  };
});

test('accès des agents : jeton long obligatoire, comparaison stricte', () => {
  const env = { AGENTS_API_TOKEN: 'a'.repeat(40) };
  assert.equal(m.auth.agentsAuthorized(`Bearer ${'a'.repeat(40)}`, env), true);
  assert.equal(m.auth.agentsAuthorized(`Bearer ${'a'.repeat(39)}`, env), false);
  assert.equal(m.auth.agentsAuthorized(null, env), false);
  assert.equal(m.auth.agentsAuthorized('Bearer court', { AGENTS_API_TOKEN: 'court' }), false, 'jeton trop court refusé');
  assert.equal(m.auth.agentsAuthorized('Bearer x', {}), false, 'sans jeton configuré : fermé');
});

test('message d’erreur nettoyé : ni e-mail, ni numéro, ni jeton, ni paramètres SQL', () => {
  const clean = m.errors.scrubErrorMessage('Failed query: select * from leads where email = $1 params: lea@exemple.fr,0612345678\nstack');
  assert.equal(clean.includes('lea@exemple.fr'), false);
  assert.equal(clean.includes('0612345678'), false);
  assert.match(clean, /params: <retirés>/);
  assert.equal(m.errors.scrubErrorMessage('Jeton abcdefghijklmnopqrstuvwxyz0123 refusé pour lea@exemple.fr'), 'Jeton <jeton> refusé pour <e-mail>');
});

test('erreurs serveur regroupées par empreinte, identifiants retirés de la route', async () => {
  await m.errors.recordServerError({ route: '/dashboard/demandes/42', kind: 'render', error: new Error('Boom pour lea@exemple.fr') });
  await m.errors.recordServerError({ route: '/dashboard/demandes/7?x=1', kind: 'render', error: new Error('Boom pour lea@exemple.fr') });
  const rows = await m.db.select().from(m.schema.errorEvents);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].count, 2);
  assert.equal(rows[0].route, '/dashboard/demandes/[id]');
  assert.equal(rows[0].message, 'Error: Boom pour <e-mail>');
});

test('retours des prestataires et signaux agrégés, sans donnée de couple', async () => {
  const { db, schema } = m;
  const [team] = await db.insert(schema.teams).values({ name: 'Studio Signal' }).returning();
  const [user] = await db.insert(schema.users).values({ email: 'pro@studio.fr', name: 'Pro' }).returning();
  await db.insert(schema.leads).values({ teamId: team.id, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', source: 'mariages_net', createdAt: new Date(Date.now() - 3_600_000), firstResponseAt: new Date() });
  const parsed = m.feedback.feedbackInputSchema.parse({ kind: 'idee', message: 'Exporter le devis en PDF', page: '/dashboard/demandes/1' });
  const saved = await m.feedback.saveFeedback(team.id, user.id, parsed);
  assert.equal(m.feedback.feedbackInputSchema.safeParse({ kind: 'idee', message: 'ok' }).success, false, 'message trop court refusé');
  assert.equal(m.feedback.feedbackInputSchema.parse({ kind: 'probleme', message: 'Page blanche', page: 'https://ailleurs' }).page, null, 'seulement un chemin interne');

  const signals = await m.signals.productSignals();
  assert.equal(signals.demandes.recues7j >= 1, true);
  assert.equal(signals.demandes.repondues7j >= 1, true);
  assert.equal(signals.demandes.delaiMedianReponseMinutes30j >= 59, true);
  assert.equal(signals.retours.ouverts >= 1, true);
  assert.equal(signals.retours.derniers[0].message, 'Exporter le devis en PDF');
  assert.ok(signals.erreurs.length >= 1);
  const text = JSON.stringify(signals);
  for (const secret of ['lea@exemple.fr', 'Léa & Thomas', 'pro@studio.fr', 'Studio Signal']) assert.equal(text.includes(secret), false, `aucune donnée personnelle : ${secret}`);

  const updated = await m.feedback.updateFeedbackStatus(saved.id, 'livre', 'Disponible : bouton « PDF » sur chaque devis.');
  assert.equal(updated.status, 'livre');
  const recent = await m.feedback.feedbackForTeam(team.id);
  assert.equal(recent[0].agentNote, 'Disponible : bouton « PDF » sur chaque devis.');
  assert.equal((await m.signals.productSignals()).retours.derniers.some((item: any) => item.id === saved.id), false, 'un retour livré sort de la liste ouverte');
});

test('médiane', () => {
  assert.equal(m.signals.median([]), null);
  assert.equal(m.signals.median([5, 1, 3]), 3);
  assert.equal(m.signals.median([1, 2, 3, 4]), 3);
});
