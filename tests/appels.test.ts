/**
 * Identification des appels (application Android) : appairage à usage unique, jeton par téléphone, annuaire et fiche
 * limités à l'équipe, appel signalé, alerte de l'ordinateur, téléphone retiré, ménage des numéros inconnus.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq, sql } from 'drizzle-orm';
import * as schema from '../lib/db/schema';
import {
  callerDirectory, callerLabel, createCallTransfer, createPairing, expireOldTransfers, findLeadsByPhone, getTransferDetails,
  leadCard, listDevices, listPendingTransfers, markTransferDelivered, purgeUnknownCalls, recentCalls, recordCallEvent,
  redeemPairing, revokeDevice, teamFromDeviceToken, PAIRING_VALIDITY_MS,
} from '../lib/calls/service';
import { formatPhone, toE164 } from '../lib/phone';
import { normalizeCode } from '../lib/calls/pairing-code';

const BASE = 'https://app.aumatly.test';

async function setup() {
  const db = drizzle(new PGlite(), { schema });
  await migrate(db, { migrationsFolder: './lib/db/migrations' });
  await db.execute(sql`set time zone 'UTC'`);
  const [a] = await db.insert(schema.teams).values({ name: 'Studio A' }).returning();
  const [b] = await db.insert(schema.teams).values({ name: 'Studio B' }).returning();
  const [ua] = await db.insert(schema.users).values({ email: 'anne@studio-a.fr', passwordHash: 'x', name: 'Anne' }).returning();
  const [ub] = await db.insert(schema.users).values({ email: 'bruno@studio-b.fr', passwordHash: 'x' }).returning();
  await db.insert(schema.teamMembers).values([{ userId: ua!.id, teamId: a!.id, role: 'owner' }, { userId: ub!.id, teamId: b!.id, role: 'owner' }]);
  const [lea, ancienne] = await db.insert(schema.leads).values([
    { teamId: a!.id, coupleName: 'Léa & Thomas', phone: '06 12 34 56 78', source: 'mariages_net', weddingDate: '2027-06-14', location: 'Lyon' },
    { teamId: a!.id, coupleName: 'Ancienne demande', phone: '+33 6 12 34 56 78', source: 'email', createdAt: new Date(Date.now() - 86_400_000) },
    { teamId: b!.id, coupleName: 'Couple du studio B', phone: '0612345678', source: 'manuel' },
  ]).returning();
  await db.insert(schema.leadMessages).values([
    { teamId: a!.id, leadId: lea!.id, kind: 'received', body: 'Bonjour, êtes-vous disponible ?' },
    { teamId: a!.id, leadId: lea!.id, kind: 'draft', body: 'Brouillon jamais envoyé' },
    { teamId: a!.id, leadId: lea!.id, kind: 'sent', body: 'Oui, avec plaisir.' },
  ]);
  return { db, a: a!.id, b: b!.id, ua: ua!.id, ub: ub!.id, lea: lea!.id, ancienne: ancienne!.id };
}

test('numéros : toutes les écritures françaises se reconnaissent', () => {
  for (const raw of ['06 12 34 56 78', '+33 6 12 34 56 78', '0033612345678', '6.12.34.56.78', '+33 (0)6 12 34 56 78']) {
    assert.equal(toE164(raw), '+33612345678', raw);
  }
  assert.equal(toE164('12'), null);
  assert.equal(toE164(''), null);
  assert.equal(formatPhone('+33612345678'), '+33 6 12 34 56 78');
  assert.equal(normalizeCode('abcd-2345'), 'ABCD2345');
  assert.equal(callerLabel({ source: 'mariages_net', weddingDate: '2027-06-14', location: 'Lyon' }), 'Mariages.net · 14 juin 2027 · Lyon');
});

test('appairage : code à usage unique, valable 10 minutes, échangé contre un jeton dont seule l’empreinte est gardée', async () => {
  const { db, a, ua } = await setup();
  const { code, expiresAt } = await createPairing(db, a, ua);
  assert.match(code, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  assert.ok(expiresAt.getTime() - Date.now() <= PAIRING_VALIDITY_MS);
  assert.equal(await redeemPairing(db, 'AAAA-AAAA', 'Pixel'), null, 'code inconnu');
  const paired = await redeemPairing(db, code.toLowerCase(), 'Pixel de Anne');
  assert.ok(paired);
  assert.match(paired.token, /^aum_[\w-]{40,}$/);
  assert.equal(paired.teamName, 'Studio A');
  assert.equal(await redeemPairing(db, code, 'Autre téléphone'), null, 'un code ne sert qu’une fois');
  const [stored] = await db.select().from(schema.deviceTokens);
  assert.notEqual(stored!.tokenHash, paired.token, 'le jeton lui-même n’est jamais enregistré');
  assert.equal((await listDevices(db, a))[0]!.label, 'Pixel de Anne');

  const late = await createPairing(db, a, ua, new Date(Date.now() - PAIRING_VALIDITY_MS - 1000));
  assert.equal(await redeemPairing(db, late.code, 'Pixel'), null, 'code expiré');
});

test('jeton du téléphone : reconnu, refusé s’il est faux, retiré ou si la personne a quitté l’équipe', async () => {
  const { db, a, b, ua } = await setup();
  const { code } = await createPairing(db, a, ua);
  const { token } = (await redeemPairing(db, code, 'Pixel'))!;
  const device = await teamFromDeviceToken(db, `Bearer ${token}`);
  assert.equal(device?.teamId, a);
  assert.equal(await teamFromDeviceToken(db, `Bearer ${token}x`), null);
  assert.equal(await teamFromDeviceToken(db, token), null, 'préfixe Bearer exigé');
  assert.equal(await teamFromDeviceToken(db, null), null);
  assert.equal(await revokeDevice(db, b, device!.deviceId), false, 'une autre équipe ne peut pas retirer ce téléphone');
  await db.delete(schema.teamMembers).where(eq(schema.teamMembers.userId, ua));
  assert.equal(await teamFromDeviceToken(db, `Bearer ${token}`), null, 'personne partie de l’équipe : accès coupé');
  await db.insert(schema.teamMembers).values({ userId: ua, teamId: a, role: 'owner' });
  assert.ok(await teamFromDeviceToken(db, `Bearer ${token}`));
  assert.equal(await revokeDevice(db, a, device!.deviceId), true);
  assert.equal(await teamFromDeviceToken(db, `Bearer ${token}`), null, 'téléphone retiré : accès coupé');
});

test('annuaire et recherche : un numéro = la demande la plus récente, jamais celles d’une autre équipe', async () => {
  const { db, a, b, lea } = await setup();
  const directory = await callerDirectory(db, a);
  assert.deepEqual(directory, [{ number: '+33612345678', display: '+33 6 12 34 56 78', name: 'Léa & Thomas', label: 'Mariages.net · 14 juin 2027 · Lyon', leadId: lea }]);
  const found = await findLeadsByPhone(db, a, '0033 6 12 34 56 78');
  assert.deepEqual(found.leads.map((row) => row.coupleName), ['Léa & Thomas', 'Ancienne demande']);
  assert.deepEqual((await callerDirectory(db, b)).map((entry) => entry.name), ['Couple du studio B']);
  assert.deepEqual((await findLeadsByPhone(db, a, '07 00 00 00 00')).leads, []);
});

test('fiche « Voir plus » : conversation sans brouillon, appels précédents, rien d’une autre équipe', async () => {
  const { db, a, b, lea } = await setup();
  await recordCallEvent(db, a, null, '06 12 34 56 78', 'sonne', BASE);
  const card = await leadCard(db, a, lea, BASE);
  assert.ok(card);
  assert.equal(card.name, 'Léa & Thomas');
  assert.equal(card.url, `${BASE}/dashboard/demandes/${lea}`);
  assert.equal(card.phone, '+33 6 12 34 56 78');
  assert.deepEqual(card.messages.map((message) => [message.from, message.body]), [['couple', 'Bonjour, êtes-vous disponible ?'], ['vous', 'Oui, avec plaisir.']]);
  assert.equal(card.calls.length, 1);
  assert.equal(await leadCard(db, b, lea, BASE), null, 'fiche d’une autre équipe : introuvable');
});

test('appel signalé : couple reconnu, alerte de l’ordinateur limitée à l’équipe, numéros inconnus effacés après 24 h', async () => {
  const { db, a, b } = await setup();
  const since = new Date(Date.now() - 1000);
  const known = await recordCallEvent(db, a, null, '+33612345678', 'sonne', BASE);
  assert.equal(known?.caller?.name, 'Léa & Thomas');
  const unknown = await recordCallEvent(db, a, null, '07 11 22 33 44', 'sonne', BASE);
  assert.equal(unknown?.caller, null);
  assert.equal(await recordCallEvent(db, a, null, '12', 'sonne', BASE), null, 'numéro inexploitable refusé');
  const calls = await recentCalls(db, a, since, BASE);
  assert.deepEqual(calls.map((call) => call.caller?.name ?? call.display), ['+33 7 11 22 33 44', 'Léa & Thomas']);
  assert.deepEqual(await recentCalls(db, b, since, BASE), [], 'aucun appel du studio A chez le studio B');

  assert.equal(await purgeUnknownCalls(db, new Date(Date.now() + 25 * 3_600_000)), 1, 'seul le numéro inconnu est effacé');
  const left = await db.select().from(schema.callEvents);
  assert.equal(left.length, 1);
  assert.ok(left[0]!.leadId, 'l’appel du couple reste sur sa fiche');
});

test('transferts d’appel : vers un autre appareil de l’équipe, livrés une fois, expirés après 10 minutes, jamais hors de l’équipe', async () => {
  const { db, a, b, ua, ub, lea } = await setup();
  const pair = async (team: number, user: number, label: string) => {
    const { code } = await createPairing(db, team, user);
    const { token } = (await redeemPairing(db, code, label))!;
    return (await teamFromDeviceToken(db, `Bearer ${token}`))!;
  };
  const phone = await pair(a, ua, 'Téléphone de Anne');
  const tablet = await pair(a, ua, 'Tablette du studio');
  const other = await pair(b, ub, 'Téléphone de Bruno');

  const sent = await createCallTransfer(db, phone, { toDeviceId: tablet.deviceId, leadId: lea, numero: '06 12 34 56 78' });
  assert.equal(sent.ok, true);
  const pending = await listPendingTransfers(db, a, tablet.deviceId);
  assert.equal(pending.length, 1);
  assert.equal(pending[0]!.number, '+33612345678', 'numéro enregistré sous une seule écriture');
  const details = await getTransferDetails(db, a, pending[0]!.id, BASE);
  assert.equal(details?.fromDevice, 'Téléphone de Anne');
  assert.equal(details?.toDevice, 'Tablette du studio');
  assert.equal(details?.lead?.name, 'Léa & Thomas');
  assert.deepEqual(await listPendingTransfers(db, a, phone.deviceId), [], 'l’appareil qui envoie ne reçoit rien');
  assert.deepEqual(await listPendingTransfers(db, b, tablet.deviceId), [], 'rien pour une autre équipe');

  assert.deepEqual(await createCallTransfer(db, phone, { toDeviceId: phone.deviceId, leadId: null, numero: '0612345678' }), { ok: false, error: 'same_device' });
  assert.deepEqual(await createCallTransfer(db, phone, { toDeviceId: other.deviceId, leadId: null, numero: '0612345678' }), { ok: false, error: 'device_not_found' }, 'appareil d’une autre équipe');
  const [leadB] = await db.select().from(schema.leads).where(eq(schema.leads.teamId, b));
  assert.deepEqual(await createCallTransfer(db, phone, { toDeviceId: tablet.deviceId, leadId: leadB!.id, numero: '0612345678' }), { ok: false, error: 'lead_not_found' }, 'demande d’une autre équipe');
  assert.deepEqual(await createCallTransfer(db, phone, { toDeviceId: tablet.deviceId, leadId: null, numero: '+33 6 12 34 56 78 90 12 34 56 78' }), { ok: false, error: 'invalid_number' }, 'numéro trop long : refusé, pas d’erreur serveur');
  assert.equal((await listPendingTransfers(db, a, tablet.deviceId)).length, 1, 'aucun refus n’a rien créé');

  assert.equal(await markTransferDelivered(db, b, pending[0]!.id, tablet.deviceId), null, 'une autre équipe ne le marque pas');
  assert.ok(await markTransferDelivered(db, a, pending[0]!.id, tablet.deviceId));
  assert.equal(await markTransferDelivered(db, a, pending[0]!.id, tablet.deviceId), null, 'livré une seule fois');
  assert.deepEqual(await listPendingTransfers(db, a, tablet.deviceId), []);
  assert.equal(await getTransferDetails(db, b, pending[0]!.id, BASE), null, 'détails jamais hors de l’équipe');

  assert.equal((await createCallTransfer(db, phone, { toDeviceId: tablet.deviceId, leadId: null, numero: '0611223344' })).ok, true);
  assert.equal(await expireOldTransfers(db, new Date(Date.now() + 11 * 60_000)), 1);
  assert.deepEqual(await listPendingTransfers(db, a, tablet.deviceId), [], 'non livré en 10 minutes : expiré');

  // Retirer un appareil fonctionne même s'il a des transferts : ils partent avec lui.
  assert.equal(await revokeDevice(db, a, tablet.deviceId), true);
  assert.equal((await db.select().from(schema.callTransfers)).length, 0);
});
