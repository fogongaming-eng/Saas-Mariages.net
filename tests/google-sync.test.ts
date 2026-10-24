// Synchronisation Google côté serveur, avec un faux Google (aucun appel réseau réel).
// Lancé avec la condition « react-server » (comme Next.js) et une base PGlite temporaire.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.PGLITE_DIR = mkdtempSync(path.join(tmpdir(), 'aumatly-test-'));
process.env.AUTH_SECRET = 'secret-de-test-'.padEnd(64, 'x');
process.env.GOOGLE_CLIENT_ID = 'id-test';
process.env.GOOGLE_CLIENT_SECRET = 'secret-test';
process.env.BASE_URL = 'https://app.aumatly.test';
delete process.env.POSTGRES_URL;

type Call = { url: string; method: string; body: any };
function fakeGoogle(overrides: Record<string, (call: Call) => Response | undefined> = {}) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    let body: any = init?.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { /* formulaire */ } }
    const call = { url, method, body };
    calls.push(call);
    for (const [pattern, handler] of Object.entries(overrides)) if (url.includes(pattern)) { const r = handler(call); if (r) return r; }
    const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    if (url.includes('oauth2.googleapis.com/token')) return ok({ access_token: 'acces-test', expires_in: 3600 });
    if (url.includes('/calendar/v3/')) return ok({ id: body.id });
    if (url.includes('sheets.googleapis.com')) return ok({});
    if (url.includes('contactGroups')) return ok({ resourceName: 'contactGroups/abc' });
    if (url.includes('people:createContact')) return ok({ resourceName: 'people/c123' });
    if (url.includes('docs.googleapis.com')) return ok({});
    return ok({}, 404);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

let mod: any;
before(async () => {
  const { getDb } = await import('../lib/db/drizzle');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(getDb() as never, { migrationsFolder: './lib/db/migrations' });
  mod = {
    schema: await import('../lib/db/schema'),
    db: getDb(),
    sync: await import('../lib/google/sync'),
    gmail: await import('../lib/google/gmail-sync'),
    dest: await import('../lib/google/destination'),
    eq: (await import('drizzle-orm')).eq,
  };
});

async function setup(services: string[]) {
  const { db, schema, dest } = mod;
  const [team] = await db.insert(schema.teams).values({ name: 'Atelier Test' }).returning();
  const [destination] = await db.insert(schema.destinations).values({
    teamId: team.id, kind: 'google', label: 'Google — pro@exemple.fr',
    config: dest.buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: 'jeton-durable', services, calendarId: 'primary', spreadsheetId: 'feuille1', documentId: 'doc1' }),
  }).returning();
  const [lead] = await db.insert(schema.leads).values({
    teamId: team.id, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', phone: '06 12 34 56 78', phoneE164: '+33612345678',
    weddingDate: '2027-06-14', location: 'Lyon', guests: 120, budget: 2500, message: 'Bonjour !', source: 'mariages_net',
  }).returning();
  return { team, destination, lead };
}

test('nouvelle demande : option dans l’agenda, ligne Sheets, contact, journal Docs — une seule fois', async () => {
  const { team, lead } = await setup(['calendar', 'sheets', 'contacts', 'docs']);
  const google = fakeGoogle();
  const report = await mod.sync.syncLeadToGoogle(team, lead, google.fetchImpl);
  assert.deepEqual(report, { calendar: true, sheets: true, contacts: true, docs: true });

  const event = google.calls.find((c) => c.url.includes('/calendar/v3/'))!;
  assert.equal(event.body.start.date, '2027-06-14');
  assert.equal(event.body.end.date, '2027-06-15');
  assert.equal(event.body.status, 'tentative');
  assert.match(event.body.description, /https:\/\/app\.aumatly\.test\/dashboard\/demandes\/\d+/);
  assert.match(event.body.id, /^[a-v0-9]{5,}$/);

  const contact = google.calls.find((c) => c.url.includes('people:createContact'))!;
  assert.equal(contact.body.names[0].givenName, 'Léa & Thomas');
  assert.equal(contact.body.names[0].familyName, '(Mariages.net)');
  assert.equal(contact.body.phoneNumbers[0].value, '+33612345678');
  assert.match(contact.body.organizations[0].name, /^Mariages\.net · 14 juin 2027 · Lyon$/);
  assert.equal(contact.body.urls[0].value.startsWith('https://app.aumatly.test/dashboard/demandes/'), true);

  // Le jeton durable n'est jamais envoyé ailleurs qu'à l'adresse officielle de Google.
  for (const c of google.calls.filter((c) => !c.url.includes('oauth2.googleapis.com/token'))) assert.equal(JSON.stringify(c).includes('jeton-durable'), false);

  // Deuxième passage : rien n'est recréé (sauf le journal Docs, volontairement chronologique).
  const [saved] = await mod.db.select().from(mod.schema.leads).where(mod.eq(mod.schema.leads.id, lead.id));
  assert.equal(saved.google.contact, 'people/c123');
  const again = fakeGoogle();
  await mod.sync.syncLeadToGoogle(team, saved, again.fetchImpl);
  assert.equal(again.calls.some((c) => c.url.includes('/calendar/v3/') || c.url.includes('sheets') || c.url.includes('createContact')), false);
});

test('Google refuse le jeton : la connexion passe « À reconnecter », sans erreur', async () => {
  const { team, lead, destination } = await setup(['calendar']);
  const google = fakeGoogle({ 'oauth2.googleapis.com/token': () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }) });
  const report = await mod.sync.syncLeadToGoogle(team, lead, google.fetchImpl);
  assert.equal(report.reconnect, true);
  const [row] = await mod.db.select().from(mod.schema.destinations).where(mod.eq(mod.schema.destinations.id, destination.id));
  assert.equal(row.config.reconnect, 'true');
});

test('Gmail : seules les demandes Mariages.net sont demandées, puis transformées en fiches', async () => {
  const { destination, team } = await setup(['gmail']);
  const raw = Buffer.from([
    'From: Mariages.net <notifications@mariages.net>',
    'To: pro@exemple.fr',
    'Subject: Nouvelle demande de Sarah & Nicolas',
    'Message-ID: <demande-42@mariages.net>',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Nom : Sarah & Nicolas',
    'E-mail : sarah.n@exemple.fr',
    'Téléphone : 07 98 76 54 32',
    'Date du mariage : 19/06/2027',
    'Nombre d’invités : 80',
    'Message : Bonjour, êtes-vous disponible ?',
  ].join('\r\n')).toString('base64url');
  const google = fakeGoogle({
    '/gmail/v1/users/me/messages?': () => new Response(JSON.stringify({ messages: [{ id: 'm1' }] }), { status: 200 }),
    '/gmail/v1/users/me/messages/m1': () => new Response(JSON.stringify({ raw, internalDate: '1792800000000' }), { status: 200 }),
  });
  const stats = await mod.gmail.pollGmailDestination(destination, google.fetchImpl);
  assert.equal(stats.created, 1);
  const list = google.calls.find((c) => c.url.includes('/messages?'))!;
  assert.match(decodeURIComponent(list.url), /q=from:\(mariages\.net\) newer_than:14d/);

  const leads = await mod.db.select().from(mod.schema.leads).where(mod.eq(mod.schema.leads.teamId, team.id));
  const sarah = leads.find((l: any) => l.email === 'sarah.n@exemple.fr');
  assert.ok(sarah, 'fiche créée');
  assert.equal(sarah.phoneE164, '+33798765432');
  assert.equal(sarah.weddingDate, '2027-06-19');
  assert.equal(sarah.source, 'mariages_net');

  // Relève suivante : à partir du dernier e-mail traité, et le même e-mail n'est jamais recréé.
  const [row] = await mod.db.select().from(mod.schema.destinations).where(mod.eq(mod.schema.destinations.id, destination.id));
  assert.equal(row.config.gmailCursor, '1792800000');
  const next = fakeGoogle({
    '/gmail/v1/users/me/messages?': () => new Response(JSON.stringify({ messages: [{ id: 'm1' }] }), { status: 200 }),
    '/gmail/v1/users/me/messages/m1': () => new Response(JSON.stringify({ raw, internalDate: '1792800000000' }), { status: 200 }),
  });
  const second = await mod.gmail.pollGmailDestination(row, next.fetchImpl);
  assert.match(decodeURIComponent(next.calls.find((c) => c.url.includes('/messages?'))!.url), /after:1792799940/);
  assert.equal(second.created, 0);
  assert.equal(second.duplicates, 1);
});
