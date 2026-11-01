/**
 * Équipe d'agents (Paperclip) : accès par jeton, signaux réels sans donnée de couple, retours des prestataires
 * (envoi, limite, isolation entre prestataires, réponse de l'équipe) et erreurs serveur regroupées et nettoyées.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq, sql } from 'drizzle-orm';
import * as schema from '../lib/db/schema';
import { agentsAuthorized, agentsToken } from '../lib/agents/auth';
import { answerFeedback, median, productSignals } from '../lib/admin/service';
import { FEEDBACK_LIMIT_PER_HOUR, feedbackForTeam, saveFeedback } from '../lib/feedback';
import { normalizeRoute, recordServerError, scrubPersonalData } from '../lib/error-log';

const TOKEN = 'a'.repeat(16) + 'b'.repeat(16) + 'c'.repeat(8);

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  await db.execute(sql`set time zone 'UTC'`);
  const [a] = await db.insert(schema.teams).values({ name: 'Studio A' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'Studio B' }).returning();
  const [ua] = await db.insert(schema.users).values({ email: 'anne@studio-a.fr', passwordHash: 'x', name: 'Anne' }).returning();
  const [ub] = await db.insert(schema.users).values({ email: 'bruno@studio-b.fr', passwordHash: 'x', name: 'Bruno' }).returning();
  return { db, a: a!.id, b: b!.id, ua: ua!.id, ub: ub!.id };
}

test('accès des agents : fermé sans jeton, jeton trop court ou différent ; ouvert avec le bon jeton', () => {
  assert.equal(agentsToken({}), null);
  assert.equal(agentsToken({ AGENTS_API_TOKEN: 'court' }), null, 'moins de 32 caractères : refusé');
  const env = { AGENTS_API_TOKEN: ` ${TOKEN} ` };
  assert.equal(agentsAuthorized(`Bearer ${TOKEN}`, env), true);
  assert.equal(agentsAuthorized(`Bearer ${TOKEN}x`, env), false);
  assert.equal(agentsAuthorized(TOKEN, env), false, 'le préfixe Bearer est exigé');
  assert.equal(agentsAuthorized(null, env), false);
  assert.equal(agentsAuthorized(`Bearer ${TOKEN}`, {}), false, 'sans jeton configuré, personne n’entre');
  assert.equal(agentsAuthorized('Bearer court', { AGENTS_API_TOKEN: 'court' }), false);
});

test('nettoyage : adresses, téléphones, numéros longs et jetons retirés ; dates et prix gardés', () => {
  const text = 'Écrire à lea.martin@exemple.fr ou au 06 12 34 56 78 / +33 6 12 34 56 78 / 0612345678, carte 4970 1012 3456 7890, '
    + 'jeton ya29.abcdefghijklmnopqrstuvwxyz0123, mariage le 14/06/2027 pour 1 250 €';
  const clean = scrubPersonalData(text, 2000);
  for (const secret of ['lea.martin', '06 12 34 56 78', '+33 6', '0612345678', '4970 1012', 'abcdefghijklmnopqrstuvwxyz0123']) {
    assert.ok(!clean.includes(secret), `« ${secret} » retiré`);
  }
  assert.match(clean, /14\/06\/2027/);
  assert.match(clean, /1 250 €/);
  assert.equal(scrubPersonalData('ligne 1\nligne 2'), 'ligne 1', 'erreur : première ligne seulement');
  assert.equal(scrubPersonalData('ligne 1\nligne 2', 300, { firstLine: false }), 'ligne 1\nligne 2');
  assert.equal(scrubPersonalData('Failed query: select 1 params: lea@exemple.fr,42'), 'Failed query: select 1 params: <retirés>');
  assert.equal(normalizeRoute('/dashboard/demandes/12?ia=1'), '/dashboard/demandes/[id]');
  assert.equal(normalizeRoute('/api/agents/retours/7'), '/api/agents/retours/[id]');
});

test('erreurs serveur : regroupées par empreinte, nettoyées, sans les signaux de contrôle de Next.js', async () => {
  const { db } = await setup();
  const boom = new Error('Lecture impossible pour lea@exemple.fr');
  await recordServerError(db, { route: '/dashboard/demandes/12', kind: 'render', error: boom });
  await recordServerError(db, { route: '/dashboard/demandes/45', kind: 'render', error: boom });
  await recordServerError(db, { route: '/dashboard', kind: 'render', error: Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/connexion;307;' }) });
  await recordServerError(db, { route: '/dashboard', kind: 'render', error: Object.assign(new Error('introuvable'), { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }) });
  const rows = await db.select().from(schema.errorEvents);
  assert.equal(rows.length, 1, 'même erreur sur deux fiches : une seule ligne ; redirection et 404 ignorées');
  assert.equal(rows[0]!.count, 2);
  assert.equal(rows[0]!.route, '/dashboard/demandes/[id]');
  assert.equal(rows[0]!.message, 'Error: Lecture impossible pour <e-mail>');
});

test('retour d’un prestataire : enregistré, validé, page interne seulement, limité par heure', async () => {
  const { db, a, ua } = await setup();
  const ok = await saveFeedback(db, a, ua, { kind: 'idee', message: 'Envoyer le devis en PDF', page: '/dashboard/demandes/3' });
  assert.equal(ok.ok, true);
  assert.equal((await saveFeedback(db, a, ua, { kind: 'autre', message: 'Bonjour à tous' })).ok, false, 'type inconnu refusé');
  const short = await saveFeedback(db, a, ua, { kind: 'probleme', message: 'ok' });
  assert.equal(short.ok, false);
  assert.match(short.ok ? '' : short.error, /5 caractères/);
  await saveFeedback(db, a, ua, { kind: 'probleme', message: 'Le bouton ne répond pas', page: 'https://ailleurs.example/piege' });
  await saveFeedback(db, a, ua, { kind: 'probleme', message: 'Le bouton ne répond pas', page: '//ailleurs.example' });
  const pages = (await db.select({ page: schema.feedback.page }).from(schema.feedback)).map((row) => row.page);
  assert.deepEqual(pages, ['/dashboard/demandes/3', null, null], 'une adresse externe n’est jamais gardée');

  for (let i = pages.length; i < FEEDBACK_LIMIT_PER_HOUR; i += 1) await saveFeedback(db, a, ua, { kind: 'idee', message: `Idée numéro ${i}` });
  const limited = await saveFeedback(db, a, ua, { kind: 'idee', message: 'Encore une idée' });
  assert.equal(limited.ok, false, `au-delà de ${FEEDBACK_LIMIT_PER_HOUR} messages par heure : refusé`);
  const later = await saveFeedback(db, a, ua, { kind: 'idee', message: 'Une idée le lendemain' }, new Date(Date.now() + 2 * 3_600_000));
  assert.equal(later.ok, true, 'une heure plus tard, c’est de nouveau possible');
});

test('isolation : un prestataire ne voit que ses retours et la suite donnée', async () => {
  const { db, a, b, ua, ub } = await setup();
  await saveFeedback(db, a, ua, { kind: 'idee', message: 'Idée du studio A' });
  await saveFeedback(db, b, ub, { kind: 'probleme', message: 'Souci du studio B' });
  const mine = await feedbackForTeam(db, a);
  assert.deepEqual(mine.map((row) => row.message), ['Idée du studio A']);
  assert.deepEqual((await feedbackForTeam(db, b)).map((row) => row.message), ['Souci du studio B']);
});

test('réponse de l’équipe : statut et note visibles du prestataire ; note obligatoire pour livré ou refusé', async () => {
  const { db, a, ua } = await setup();
  const saved = await saveFeedback(db, a, ua, { kind: 'idee', message: 'Exporter en PDF' });
  const id = saved.ok ? saved.id : 0;
  assert.equal((await answerFeedback(db, id, { status: 'livre' })).ok, false, 'livré sans note : refusé');
  assert.equal((await answerFeedback(db, id, { status: 'nouveau', note: 'x' })).ok, false, 'retour en arrière impossible');
  assert.equal((await answerFeedback(db, id, { status: 'pris_en_charge' })).ok, true);
  const done = await answerFeedback(db, id, { status: 'livre', note: 'Disponible : bouton « PDF » sur la fiche.' });
  assert.equal(done.ok, true);
  const missing = await answerFeedback(db, 999, { status: 'pris_en_charge' });
  assert.equal(missing.ok, false);
  assert.ok(!missing.ok && 'notFound' in missing);
  const [row] = await feedbackForTeam(db, a);
  assert.equal(row!.status, 'livre');
  assert.equal(row!.agentNote, 'Disponible : bouton « PDF » sur la fiche.');
});

test('signaux : chiffres justes sur 7 jours, sans nom de couple, adresse ni jeton', async () => {
  const { db, a, b, ua } = await setup();
  const now = new Date();
  const old = new Date(now.getTime() - 40 * 86_400_000);
  const [lead] = await db.insert(schema.leads).values([
    { teamId: a, coupleName: 'Léa et Tom', email: 'lea.tom@exemple.fr', source: 'mariages_net', createdAt: new Date(now.getTime() - 3_600_000), firstResponseAt: new Date(now.getTime() - 3_000_000) },
    { teamId: a, coupleName: 'Inès et Marc', email: 'ines@exemple.fr', source: 'email', status: 'gagne' },
    { teamId: b, coupleName: 'Ancien couple', source: 'mariages_net', createdAt: old, updatedAt: old },
  ]).returning();
  await db.insert(schema.leadMessages).values([
    { teamId: a, leadId: lead!.id, kind: 'draft', body: 'Bonjour Léa', aiGenerated: true },
    { teamId: a, leadId: lead!.id, kind: 'sent', body: 'Bonjour Léa' },
  ]);
  const [google] = await db.insert(schema.destinations).values([
    { teamId: a, kind: 'google', label: 'Google', config: { mode: 'oauth', email: 'pro@gmail.com', services: 'gmail calendar', refreshTokenEnc: 'jeton-chiffre-secret' } },
    { teamId: b, kind: 'google', label: 'Google', config: { mode: 'oauth', email: 'autre@gmail.com', services: 'calendar', refreshTokenEnc: 'x', reconnect: 'true' } },
  ]).returning();
  await db.insert(schema.mailboxSyncs).values({ teamId: a, destinationId: google!.id, email: 'pro@gmail.com', status: 'erreur', lastError: 'Gmail a refusé l’accès pour pro@gmail.com' });
  await saveFeedback(db, a, ua, { kind: 'probleme', message: 'Le couple lea.tom@exemple.fr ne reçoit rien\nau 06 12 34 56 78' });
  await recordServerError(db, { route: '/dashboard/agenda', kind: 'render', error: new Error('Agenda injoignable') });

  const signals = await productSignals(db, now, { NODE_ENV: 'test', COMMIT_SHA: 'abc1234' });
  assert.deepEqual(signals.espaces, { total: 2, actifs7j: 1, nouveaux7j: 2 });
  assert.equal(signals.demandes.recues7j, 2);
  assert.equal(signals.demandes.repondues7j, 1);
  assert.equal(signals.demandes.signees7j, 1);
  assert.deepEqual(signals.demandes.parSource7j, { mariages_net: 1, email: 1 });
  assert.equal(signals.demandes.delaiMedianReponseMinutes30j, 10);
  assert.equal(signals.google.comptesRelies, 2);
  assert.equal(signals.google.avecGmail, 1);
  assert.equal(signals.google.aReconnecter, 1);
  assert.deepEqual(signals.google.boites, { erreur: 1 });
  assert.deepEqual(signals.google.erreursDuTri, [{ message: 'Gmail a refusé l’accès pour <e-mail>', boites: 1 }]);
  assert.equal(signals.ia.brouillons7j, 1);
  assert.equal(signals.ia.envois7j, 1);
  assert.equal(signals.retours.ouverts, 1);
  assert.equal(signals.retours.derniers[0]!.message, 'Le couple <e-mail> ne reçoit rien\nau <téléphone>');
  assert.equal(signals.erreurs.length, 1);
  assert.deepEqual(signals.telephone, { appareilsRelies: 0, appels7j: 0, appelsReconnus7j: 0 });
  assert.deepEqual(signals.version, { commit: 'abc1234', environnement: 'test' });

  const json = JSON.stringify(signals);
  for (const secret of ['Léa et Tom', 'Inès', 'Ancien couple', 'lea.tom@exemple.fr', 'pro@gmail.com', 'autre@gmail.com', 'jeton-chiffre-secret', 'Studio A', 'anne@studio-a.fr']) {
    assert.ok(!json.includes(secret), `les signaux ne contiennent pas « ${secret} »`);
  }
});

test('signaux : base vide, aucun chiffre inventé', async () => {
  const { db } = await setup();
  await db.delete(schema.teams).where(eq(schema.teams.name, 'Studio B'));
  const signals = await productSignals(db, new Date(), {});
  assert.equal(signals.demandes.recues7j, 0);
  assert.equal(signals.demandes.delaiMedianReponseMinutes30j, null);
  assert.equal(signals.ia.fournisseur, null);
  assert.deepEqual(signals.retours.derniers, []);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 3);
  assert.equal(median([]), null);
});
