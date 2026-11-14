import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { asc, eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import type { AutomationContext } from '@/lib/automations/catalog';
import { automationHistory, saveFollowUpDays, setAutomation } from '@/lib/automations/service';

// Centre des automatisations : la base est réelle (PGlite). Une activation à risque exige l'avertissement en vigueur,
// s'inscrit une seule fois au Journal, et ne touche jamais un autre espace.
test('automatisations : activation confirmée, retrait en un clic, une ligne au Journal, chaque espace chez soi', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  const [camille, leo] = await database.insert(schema.users).values([
    { email: 'camille@a.fr', name: 'Camille Martin', passwordHash: 'x' },
    { email: 'leo@a.fr', passwordHash: 'x' },
  ]).returning();
  assert.ok(teamA && teamB && camille && leo);
  const owner = { teamId: teamA.id, userId: camille.id, role: 'owner' };
  const member = { teamId: teamA.id, userId: leo.id, role: 'member' };
  const ready: AutomationContext = { emailReady: true, autoSendAllowed: true, followUpAllowed: true };
  const noEmail: AutomationContext = { ...ready, emailReady: false };
  const team = async (id: number) => (await database.select().from(schema.teams).where(eq(schema.teams.id, id)))[0]!;
  const journal = async (teamId: number) => (await database.select().from(schema.activityLogs)
    .where(eq(schema.activityLogs.teamId, teamId)).orderBy(asc(schema.activityLogs.id))).map((row) => ({ action: row.action, userId: row.userId }));

  await t.test('la première réponse ne s’active qu’avec l’avertissement en vigueur, au nom de la personne', async () => {
    const missing = await setAutomation(owner, ready, { id: 'premiere-reponse', enabled: true });
    assert.match(missing.ok ? '' : missing.error, /relisez/);
    const outdated = await setAutomation(owner, ready, { id: 'premiere-reponse', enabled: true, consent: '2026-01-01' });
    assert.match(outdated.ok ? '' : outdated.error, /relisez/);
    assert.equal((await team(teamA.id)).autoReply, false, 'refusée : rien n’a changé');
    assert.deepEqual(await setAutomation(owner, ready, { id: 'premiere-reponse', enabled: true, consent: '2026-11-14' }), { ok: true, changed: true });
    assert.equal((await team(teamA.id)).autoReply, true);
    assert.deepEqual(await journal(teamA.id), [{ action: 'AUTOMATION_ON:premiere-reponse:2026-11-14', userId: camille.id }]);
  });

  await t.test('réactiver ce qui est actif ne fait rien ; désactiver se fait en un clic, même devenu indisponible', async () => {
    assert.deepEqual(await setAutomation(owner, ready, { id: 'premiere-reponse', enabled: true, consent: '2026-11-14' }), { ok: true, changed: false });
    assert.equal((await journal(teamA.id)).length, 1, 'toujours une seule ligne');
    assert.deepEqual(await setAutomation(owner, noEmail, { id: 'premiere-reponse', enabled: false }), { ok: true, changed: true });
    assert.equal((await team(teamA.id)).autoReply, false);
    assert.equal((await journal(teamA.id)).at(-1)?.action, 'AUTOMATION_OFF:premiere-reponse');
  });

  await t.test('refus : indisponible, membre, réglage inconnu', async () => {
    const unavailable = await setAutomation(owner, noEmail, { id: 'relances', enabled: true, consent: '2026-11-14' });
    assert.equal(unavailable.ok, false);
    assert.match(unavailable.ok ? '' : unavailable.error, /envoi d’e-mails/);
    const prudent = await setAutomation(owner, { ...ready, autoSendAllowed: false }, { id: 'premiere-reponse', enabled: true, consent: '2026-11-14' });
    assert.match(prudent.ok ? '' : prudent.error, /phase de lancement/);
    const refused = await setAutomation(member, ready, { id: 'relances', enabled: true, consent: '2026-11-14' });
    assert.match(refused.ok ? '' : refused.error, /propriétaire/);
    const refusedOff = await setAutomation(member, ready, { id: 'brouillon', enabled: false });
    assert.equal(refusedOff.ok, false, 'un membre ne désactive pas non plus');
    assert.deepEqual(await setAutomation(owner, ready, { id: 'inconnu', enabled: true }), { ok: false, error: 'Réglage inconnu.' });
    assert.deepEqual(await setAutomation(owner, ready, { id: 'relances', enabled: 'oui' }), { ok: false, error: 'Réglage inconnu.' });
    assert.equal((await team(teamA.id)).autoFollowUp, false);
    assert.equal((await journal(teamA.id)).length, 2, 'aucune ligne pour un refus');
  });

  await t.test('deux activations simultanées : une seule passe, une seule ligne', async () => {
    const results = await Promise.all([
      setAutomation(owner, ready, { id: 'relances', enabled: true, consent: '2026-11-14' }),
      setAutomation(owner, ready, { id: 'relances', enabled: true, consent: '2026-11-14' }),
    ]);
    assert.deepEqual(results.map((result) => result.ok && result.changed).sort(), [false, true]);
    assert.equal((await journal(teamA.id)).filter((row) => row.action.startsWith('AUTOMATION_ON:relances')).length, 1);
  });

  await t.test('le brouillon s’active et se désactive sans avertissement', async () => {
    assert.deepEqual(await setAutomation(owner, noEmail, { id: 'brouillon', enabled: false }), { ok: true, changed: true });
    assert.deepEqual(await setAutomation(owner, noEmail, { id: 'brouillon', enabled: true }), { ok: true, changed: true });
    assert.deepEqual((await journal(teamA.id)).slice(-2).map((row) => row.action), ['AUTOMATION_OFF:brouillon', 'AUTOMATION_ON:brouillon']);
  });

  await t.test('historique : la dernière action de chaque automatisation, avec le nom de la personne', async () => {
    const history = await automationHistory(teamA.id);
    assert.equal(history['premiere-reponse']?.enabled, false);
    assert.equal(history['premiere-reponse']?.by, 'Camille Martin');
    assert.equal(history.relances?.enabled, true);
    assert.equal(history.brouillon?.enabled, true);
    assert.ok(history.brouillon!.at instanceof Date);
  });

  await t.test('délais de relance : trois au plus, de 1 à 60 jours, les cases vides ignorées', async () => {
    assert.deepEqual(await saveFollowUpDays(owner, { days: ['3', '7', ''] }), { ok: true, changed: true });
    assert.deepEqual((await team(teamA.id)).followUpDays, [3, 7]);
    for (const days of [['0'], ['90'], ['2.5'], ['abc']]) {
      const refused = await saveFollowUpDays(owner, { days });
      assert.match(refused.ok ? '' : refused.error, /de 1 à 60 jours/, days.join());
    }
    assert.equal((await saveFollowUpDays(member, { days: ['5'] })).ok, false);
    assert.deepEqual((await team(teamA.id)).followUpDays, [3, 7], 'refusé : rien n’a changé');
  });

  await t.test('isolation : l’espace B garde ses réglages et un Journal vide', async () => {
    const other = await team(teamB.id);
    assert.equal(other.autoReply, false);
    assert.equal(other.autoFollowUp, false);
    assert.equal(other.autoDraft, true);
    assert.deepEqual(other.followUpDays, [3, 7]);
    assert.deepEqual(await journal(teamB.id), []);
    assert.deepEqual(await automationHistory(teamB.id), {});
  });
});
