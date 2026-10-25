// Identification des appels côté serveur : appairage, annuaire, fiche « Voir plus », appels en direct.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.PGLITE_DIR = mkdtempSync(path.join(tmpdir(), 'aumatly-appels-'));
process.env.AUTH_SECRET = 'secret-de-test-'.padEnd(64, 'x');
process.env.BASE_URL = 'https://app.aumatly.test';
delete process.env.POSTGRES_URL;

let m: any;
before(async () => {
  const { getDb } = await import('../lib/db/drizzle');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(getDb() as never, { migrationsFolder: './lib/db/migrations' });
  m = {
    db: getDb(),
    schema: await import('../lib/db/schema'),
    lookup: await import('../lib/calls/lookup'),
    pairing: await import('../lib/calls/pairing'),
    eq: (await import('drizzle-orm')).eq,
  };
});

async function team(name: string, phone: string) {
  const { db, schema } = m;
  const [t] = await db.insert(schema.teams).values({ name }).returning();
  const [u] = await db.insert(schema.users).values({ email: `${name.toLowerCase().replace(/\W/g, '')}@exemple.fr`, name }).returning();
  await db.insert(schema.teamMembers).values({ teamId: t.id, userId: u.id, role: 'owner' });
  const [lead] = await db.insert(schema.leads).values({ teamId: t.id, coupleName: `Couple de ${name}`, phone, phoneE164: phone, weddingDate: '2027-06-14', location: 'Lyon', source: 'mariages_net', notes: 'Appeler le soir' }).returning();
  await db.insert(schema.leadMessages).values([
    { teamId: t.id, leadId: lead.id, kind: 'received', body: 'Bonjour, êtes-vous disponible ?' },
    { teamId: t.id, leadId: lead.id, kind: 'sent', subject: 'Votre mariage', body: 'Oui, avec plaisir !' },
    { teamId: t.id, leadId: lead.id, kind: 'draft', body: 'Brouillon non envoyé' },
  ]);
  return { team: t, user: u, lead };
}

test('appairage : code à usage unique, expirant, jamais stocké en clair', async () => {
  const a = await team('Atelier Alpha', '+33611111111');
  const { code, expiresAt } = await m.pairing.createPairing(a.team.id, a.user.id);
  assert.match(code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  assert.ok(expiresAt.getTime() - Date.now() <= 10 * 60 * 1000 + 1000);
  const stored = await m.db.select().from(m.schema.devicePairings);
  assert.equal(JSON.stringify(stored).includes(code.replace('-', '')), false, 'seule une empreinte est enregistrée');

  assert.equal(await m.pairing.redeemPairing('ZZZZ-ZZZZ', 'Pixel'), null, 'code faux refusé');
  const first = await m.pairing.redeemPairing(code.toLowerCase().replace('-', ' '), 'Pixel 8');
  assert.ok(first?.token.startsWith('aum_'));
  assert.equal(first.teamName, 'Atelier Alpha');
  assert.equal(await m.pairing.redeemPairing(code, 'Autre'), null, 'un code ne sert qu’une fois');

  const late = await m.pairing.createPairing(a.team.id, a.user.id);
  await m.db.update(m.schema.devicePairings).set({ expiresAt: new Date(Date.now() - 1000) });
  assert.equal(await m.pairing.redeemPairing(late.code, 'Pixel'), null, 'code expiré refusé');
});

test('jeton du téléphone : reconnu, révocable, inutilisable si l’utilisateur quitte l’équipe', async () => {
  const a = await team('Atelier Beta', '+33622222222');
  const { token } = await m.lookup.createDeviceToken(a.team.id, a.user.id, 'Pixel');
  const ok = await m.lookup.teamFromDeviceToken(`Bearer ${token}`);
  assert.equal(ok?.teamId, a.team.id);
  assert.equal(await m.lookup.teamFromDeviceToken(`Bearer ${token}x`), null);
  assert.equal(await m.lookup.teamFromDeviceToken(token), null, 'format Bearer exigé');
  assert.equal(await m.lookup.teamFromDeviceToken(null), null);
  await m.db.delete(m.schema.teamMembers).where(m.eq(m.schema.teamMembers.userId, a.user.id));
  assert.equal(await m.lookup.teamFromDeviceToken(`Bearer ${token}`), null, 'membre retiré = accès retiré');
});

test('fiche « Voir plus » : toute la conversation, sans brouillon, jamais celle d’une autre équipe', async () => {
  const a = await team('Atelier Gamma', '+33633333333');
  const b = await team('Atelier Delta', '+33644444444');
  const card = await m.lookup.leadCard(a.team.id, a.lead.id);
  assert.equal(card.name, 'Couple de Atelier Gamma');
  assert.equal(card.label, 'Mariages.net · 14 juin 2027 · Lyon');
  assert.equal(card.notes, 'Appeler le soir');
  assert.deepEqual(card.messages.map((x: any) => x.from), ['couple', 'vous']);
  assert.equal(JSON.stringify(card).includes('Brouillon non envoyé'), false);
  assert.equal(await m.lookup.leadCard(b.team.id, a.lead.id), null, 'aucune fuite entre équipes');
});

test('annuaire et appels : numéros normalisés, alerte en direct pour la bonne équipe seulement', async () => {
  const a = await team('Atelier Epsilon', '+33655555555');
  const b = await team('Atelier Zeta', '+33666666666');
  const directory = await m.lookup.callerDirectory(a.team.id);
  assert.deepEqual(directory.map((entry: any) => entry.number), ['+33655555555']);

  const known = await m.lookup.recordCallEvent(a.team.id, null, '06 55 55 55 55', 'sonne');
  assert.equal(known.caller.leadId, a.lead.id);
  const unknown = await m.lookup.recordCallEvent(a.team.id, null, '0666666666', 'sonne');
  assert.equal(unknown.caller, null, 'le couple d’une autre équipe n’est jamais reconnu');
  assert.equal(await m.lookup.recordCallEvent(a.team.id, null, 'pas un numéro', 'sonne'), null);

  const recent = await m.lookup.recentCalls(a.team.id, new Date(Date.now() - 60_000));
  assert.equal(recent.length, 2);
  assert.equal((await m.lookup.recentCalls(b.team.id, new Date(Date.now() - 60_000))).length, 0);
  assert.equal(recent.find((call: any) => call.caller)?.display, '+33 6 55 55 55 55');
});

test('ménage : numéros inconnus effacés après 24 h, historique des couples conservé', async () => {
  const { db, schema } = m;
  const { cleanUp } = await import('../lib/housekeeping');
  const a = await team('Atelier Eta', '+33677777777');
  const old = new Date(Date.now() - 2 * 86_400_000);
  const [unknownOld] = await db.insert(schema.callEvents).values({ teamId: a.team.id, number: '+33600000001', state: 'sonne', createdAt: old }).returning();
  const [unknownNew] = await db.insert(schema.callEvents).values({ teamId: a.team.id, number: '+33600000002', state: 'sonne' }).returning();
  const [knownOld] = await db.insert(schema.callEvents).values({ teamId: a.team.id, number: '+33677777777', state: 'sonne', leadId: a.lead.id, createdAt: old }).returning();
  await db.insert(schema.rateLimits).values({ key: 'test:ancien', count: 3, lastRequest: Date.now() - 2 * 86_400_000 });
  await db.insert(schema.rateLimits).values({ key: 'test:recent', count: 1, lastRequest: Date.now() });

  const result = await cleanUp();
  assert.ok(result.unknownCalls >= 1);
  const ids = (await db.select({ id: schema.callEvents.id }).from(schema.callEvents)).map((row: any) => row.id);
  assert.equal(ids.includes(unknownOld.id), false, 'numéro inconnu ancien effacé');
  assert.ok(ids.includes(unknownNew.id), 'appel récent gardé pour l’alerte en direct');
  assert.ok(ids.includes(knownOld.id), 'appel d’un couple suivi gardé dans sa fiche');
  const keys = (await db.select({ key: schema.rateLimits.key }).from(schema.rateLimits)).map((row: any) => row.key);
  assert.equal(keys.includes('test:ancien'), false);
  assert.ok(keys.includes('test:recent'));
});
