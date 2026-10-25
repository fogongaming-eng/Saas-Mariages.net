// Google côté serveur, avec un faux Google (aucun appel réseau réel) : agenda, tableur, journal,
// relève Gmail, envoi depuis le Gmail du prestataire, suivi des statuts.
// Lancé avec la condition « react-server » (comme Next.js) et une base PGlite temporaire.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { simpleParser } from 'mailparser';

process.env.PGLITE_DIR = mkdtempSync(path.join(tmpdir(), 'aumatly-test-'));
process.env.AUTH_SECRET = 'secret-de-test-'.padEnd(64, 'x');
process.env.GOOGLE_CLIENT_ID = 'id-test';
process.env.GOOGLE_CLIENT_SECRET = 'secret-test';
process.env.BASE_URL = 'https://app.aumatly.test';
delete process.env.POSTGRES_URL;
delete process.env.CONNECTOR_SECRET;

type Call = { url: string; method: string; body: any };
const ok = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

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
    if (url.includes('oauth2.googleapis.com/token')) return ok({ access_token: 'acces-test', expires_in: 3600 });
    if (url.includes('/calendar/v3/') && method === 'GET') return ok({ items: [] });
    if (url.includes('/calendar/v3/') && method === 'POST') return ok({ id: body.id });
    if (url.includes('/calendar/v3/') && method === 'PATCH') return ok({});
    if (url.includes('/calendar/v3/') && method === 'DELETE') return ok(null, 204);
    if (url.includes(':append')) return ok({ updates: { updatedRange: 'Demandes!A7:L7' } });
    if (url.includes('sheets.googleapis.com')) return ok({});
    if (url.includes('docs.googleapis.com')) return ok({});
    if (url.includes('/messages/send')) return ok({ id: 'envoi-1', threadId: 'fil-sortant' });
    return ok({}, 404);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

let mod: any;
before(async () => {
  const { getDb } = await import('../lib/db/drizzle');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  await migrate(getDb() as never, { migrationsFolder: './lib/db/migrations' });
  const drizzle = await import('drizzle-orm');
  mod = {
    schema: await import('../lib/db/schema'),
    db: getDb(),
    sync: await import('../lib/google/sync'),
    gmail: await import('../lib/google/gmail-sync'),
    send: await import('../lib/google/gmail-send'),
    api: await import('../lib/google/api'),
    dest: await import('../lib/google/destination'),
    eq: drizzle.eq,
    and: drizzle.and,
  };
});

async function setup(services: string[], lead: Record<string, unknown> = {}) {
  const { db, schema, dest } = mod;
  const [team] = await db.insert(schema.teams).values({ name: 'Atelier Test' }).returning();
  const [destination] = await db.insert(schema.destinations).values({
    teamId: team.id, kind: 'google', label: 'Google — pro@exemple.fr',
    config: dest.buildGoogleConfig({ email: 'pro@exemple.fr', refreshToken: 'jeton-durable', services, calendarId: 'primary', spreadsheetId: 'feuille1', documentId: 'doc1' }),
  }).returning();
  const [row] = await db.insert(schema.leads).values({
    teamId: team.id, coupleName: 'Léa & Thomas', email: 'lea@exemple.fr', phone: '06 12 34 56 78', phoneE164: '+33612345678',
    weddingDate: '2027-06-14', location: 'Lyon', guests: 120, budget: 2500, message: 'Bonjour !', source: 'mariages_net', ...lead,
  }).returning();
  return { team, destination, lead: row };
}

const reload = async (id: number) => (await mod.db.select().from(mod.schema.leads).where(mod.eq(mod.schema.leads.id, id)))[0];
const raw = (lines: string[]) => Buffer.from(lines.join('\r\n')).toString('base64url');

test('heure de Paris : minuit en été (+02:00) et en hiver (+01:00)', () => {
  assert.equal(mod.api.parisMidnight('2027-06-14'), '2027-06-14T00:00:00+02:00');
  assert.equal(mod.api.parisMidnight('2027-01-10'), '2027-01-10T00:00:00+01:00');
});

test('nouvelle demande : agenda vérifié, option posée, ligne de tableur, journal — une seule fois', async () => {
  const { team, lead } = await setup(['calendar', 'sheets', 'docs']);
  const google = fakeGoogle();
  const report = await mod.sync.syncLeadToGoogle(team, lead, google.fetchImpl);
  assert.equal(report.calendar, true);
  assert.equal(report.sheets, true);
  assert.equal(report.docs, true);
  assert.equal(report.conflict, false);

  const busy = google.calls.find((c) => c.url.includes('/calendar/v3/') && c.method === 'GET')!;
  assert.match(decodeURIComponent(busy.url), /timeMin=2027-06-14T00:00:00\+02:00&timeMax=2027-06-15T00:00:00\+02:00/);
  const event = google.calls.find((c) => c.url.includes('/calendar/v3/') && c.method === 'POST')!;
  assert.equal(event.body.start.date, '2027-06-14');
  assert.equal(event.body.end.date, '2027-06-15');
  assert.equal(event.body.status, 'tentative');
  assert.equal(event.body.transparency, 'transparent');
  assert.match(event.body.id, /^[a-v0-9]{5,}$/);
  assert.match(event.body.description, /https:\/\/app\.aumatly\.test\/dashboard\/demandes\/\d+/);
  const row = google.calls.find((c) => c.url.includes(':append'))!;
  assert.equal(row.body.values[0].length, 12);
  assert.equal(row.body.values[0][11], 'Nouveau');
  assert.equal(google.calls.some((c) => c.url.includes('people.googleapis.com')), false, 'aucun contact Google créé');

  // Le jeton durable ne part jamais ailleurs qu'à l'adresse officielle de Google.
  for (const c of google.calls.filter((c) => !c.url.includes('oauth2.googleapis.com/token'))) assert.equal(JSON.stringify(c).includes('jeton-durable'), false);

  const saved = await reload(lead.id);
  assert.equal(saved.google.sheetRow, 7);
  assert.equal(saved.google.eventId, event.body.id);
  assert.deepEqual(saved.google.busy, []);

  // Deuxième passage : rien n'est recréé ni revérifié.
  const again = fakeGoogle();
  await mod.sync.syncLeadToGoogle(team, saved, again.fetchImpl, { journal: false });
  assert.equal(again.calls.filter((c) => !c.url.includes('oauth2')).length, 0);
});

test('agenda : un mariage déjà réservé ce jour-là met la demande en conflit ; un anniversaire non', async () => {
  const booked = await setup(['calendar']);
  const google = fakeGoogle({ '/events?': () => ok({ items: [{ id: 'x1', summary: 'Mariage Durand', status: 'confirmed', start: { date: '2027-06-14' }, end: { date: '2027-06-15' } }] }) });
  const report = await mod.sync.syncLeadToGoogle(booked.team, booked.lead, google.fetchImpl);
  assert.equal(report.conflict, true);
  const saved = await reload(booked.lead.id);
  assert.equal(saved.dateConflict, true);
  assert.deepEqual(saved.google.busy, ['Mariage Durand']);

  const birthday = await setup(['calendar']);
  const other = fakeGoogle({ '/events?': () => ok({ items: [
    { id: 'x2', summary: 'Anniversaire maman', start: { date: '2027-06-14' }, end: { date: '2027-06-15' } },
    { id: 'x3', summary: 'Dentiste', start: { dateTime: '2027-06-14T09:00:00+02:00' }, end: { dateTime: '2027-06-14T09:30:00+02:00' } },
    { id: 'aumat9v9', summary: 'Option — autre couple', start: { date: '2027-06-14' }, end: { date: '2027-06-15' } },
  ] }) });
  const second = await mod.sync.syncLeadToGoogle(birthday.team, birthday.lead, other.fetchImpl);
  assert.equal(second.conflict, false);
  assert.deepEqual((await reload(birthday.lead.id)).google.busy, ['Anniversaire maman'], 'courts créneaux et options Aumatly ignorés');
  assert.equal((await reload(birthday.lead.id)).dateConflict, false);
});

test('statut : signé → option confirmée, journée bloquée, tableur à jour ; perdu → option retirée', async () => {
  const { team, lead } = await setup(['calendar', 'sheets']);
  await mod.sync.syncLeadToGoogle(team, lead, fakeGoogle().fetchImpl);
  const synced = await reload(lead.id);

  const won = fakeGoogle();
  await mod.sync.syncStatusToGoogle(team, synced, 'gagne', won.fetchImpl);
  const patch = won.calls.find((c) => c.method === 'PATCH')!;
  assert.match(patch.url, new RegExp(`/events/${synced.google.eventId}$`));
  assert.deepEqual(patch.body, { summary: 'Mariage — Léa & Thomas', status: 'confirmed', transparency: 'opaque' });
  const status = won.calls.find((c) => c.method === 'PUT' && c.url.includes('sheets'))!;
  assert.match(decodeURIComponent(status.url), /Demandes!L7/);
  assert.deepEqual(status.body.values, [['Signé']]);
  const blocked = await mod.db.select().from(mod.schema.blockedDates).where(mod.eq(mod.schema.blockedDates.teamId, team.id));
  assert.equal(blocked[0].day, '2027-06-14');

  const lost = fakeGoogle();
  await mod.sync.syncStatusToGoogle(team, synced, 'perdu', lost.fetchImpl);
  assert.ok(lost.calls.find((c) => c.method === 'DELETE' && c.url.includes(synced.google.eventId)));
  assert.equal((await reload(lead.id)).google.eventId, undefined);
});

test('Google refuse le jeton : la connexion passe « À reconnecter », sans erreur', async () => {
  const { team, lead, destination } = await setup(['calendar']);
  const google = fakeGoogle({ 'oauth2.googleapis.com/token': () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }) });
  const report = await mod.sync.syncLeadToGoogle(team, lead, google.fetchImpl);
  assert.equal(report.reconnect, true);
  const [row] = await mod.db.select().from(mod.schema.destinations).where(mod.eq(mod.schema.destinations.id, destination.id));
  assert.equal(row.config.reconnect, 'true');
});

test('Gmail : demandes Mariages.net transformées en fiches, conversation d’origine gardée, jamais en double', async () => {
  const { destination, team } = await setup(['gmail'], { coupleName: 'Autre couple', email: null, phoneE164: null });
  const demande = raw([
    'From: Mariages.net <notifications@mariages.net>',
    'Reply-To: reponse-8f2a@messages.mariages.net',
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
  ]);
  const handlers = {
    '/gmail/v1/users/me/messages?': () => ok({ messages: [{ id: 'm1', threadId: 'fil-1' }] }),
    '/gmail/v1/users/me/messages/m1': () => ok({ raw: demande, internalDate: '1792800000000', threadId: 'fil-1' }),
  };
  const google = fakeGoogle(handlers);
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
  assert.equal(sarah.google.threadId, 'fil-1');
  assert.equal(sarah.google.messageId, '<demande-42@mariages.net>');
  assert.equal(sarah.google.replyTo, 'reponse-8f2a@messages.mariages.net');

  // Relève suivante : à partir du dernier e-mail traité, et le même e-mail n'est jamais recréé.
  const [row] = await mod.db.select().from(mod.schema.destinations).where(mod.eq(mod.schema.destinations.id, destination.id));
  assert.equal(row.config.gmailCursor, '1792800000');
  const next = fakeGoogle(handlers);
  const second = await mod.gmail.pollGmailDestination(row, next.fetchImpl);
  assert.match(decodeURIComponent(next.calls.find((c) => c.url.includes('/messages?'))!.url), /after:1792799940/);
  assert.equal(second.created, 0);
  assert.equal(second.duplicates, 1);
});

test('Gmail : la réponse directe d’un couple suivi est rattachée (signature citée du pro ignorée) et arrête la relance', async () => {
  const { destination, team, lead } = await setup(['gmail'], { status: 'repondu', nextFollowUpAt: new Date(Date.now() + 86_400_000) });
  const reponse = raw([
    'From: Léa <lea@exemple.fr>',
    'To: pro@exemple.fr',
    'Subject: Re: Votre mariage du 14 juin',
    'Message-ID: <rep-1@exemple.fr>',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'Merci beaucoup ! Pouvons-nous nous appeler jeudi ?',
    '',
    'Le lun. 3 mai 2027 à 10:00, Atelier Test <pro@exemple.fr> a écrit :',
    '> Bonjour Léa,',
    '> E-mail : pro@exemple.fr',
  ]);
  const google = fakeGoogle({
    'q=from%3A(lea%40exemple.fr)': () => ok({ messages: [{ id: 'r1' }] }),
    '/gmail/v1/users/me/messages?': () => ok({ messages: [] }),
    '/gmail/v1/users/me/messages/r1': () => ok({ raw: reponse, internalDate: '1792900000000' }),
  });
  const stats = await mod.gmail.pollGmailDestination(destination, google.fetchImpl);
  assert.equal(stats.attached, 1);
  assert.equal(stats.created, 0, 'aucune fausse demande créée');
  const messages = await mod.db.select().from(mod.schema.leadMessages).where(mod.eq(mod.schema.leadMessages.leadId, lead.id));
  assert.equal(messages.find((m: any) => m.kind === 'received' && m.externalId === '<rep-1@exemple.fr>').body, 'Merci beaucoup ! Pouvons-nous nous appeler jeudi ?');
  assert.equal((await reload(lead.id)).nextFollowUpAt, null);
});

test('envoi depuis le Gmail du pro : première réponse puis relance dans la même conversation', async () => {
  const { team, lead } = await setup(['gmailSend']);
  const first = fakeGoogle();
  const result = await mod.send.sendFromProGmail(team, lead, { subject: 'Votre mariage du 14 juin', body: 'Bonjour Léa & Thomas,\nMerci !' }, first.fetchImpl);
  assert.equal(result.ok, true);
  const sent = first.calls.find((c) => c.url.includes('/messages/send'))!;
  assert.equal(sent.body.threadId, undefined);
  const mail = Buffer.from(sent.body.raw, 'base64url').toString('utf8');
  assert.match(mail, /^To: lea@exemple\.fr$/m);
  assert.match(mail, /^From: Atelier Test <pro@exemple\.fr>$/m);
  assert.match(mail, /Merci !/);

  const saved = await reload(lead.id);
  assert.equal(saved.google.outThreadId, 'fil-sortant');
  assert.ok(saved.google.outMessageId?.startsWith('<'));

  const second = fakeGoogle();
  await mod.send.sendFromProGmail(team, saved, { subject: 'Petite relance', body: 'Je reviens vers vous.' }, second.fetchImpl);
  const followUp = second.calls.find((c) => c.url.includes('/messages/send'))!;
  assert.equal(followUp.body.threadId, 'fil-sortant');
  const followMail = Buffer.from(followUp.body.raw, 'base64url').toString('utf8');
  assert.match(followMail, /^Subject: Re: Votre mariage du 14 juin$/m);
  assert.ok(followMail.includes(`In-Reply-To: ${saved.google.outMessageId}`));
});

test('envoi sans adresse du couple : réponse au relais de la plateforme, dans le fil d’origine', async () => {
  const { team, lead } = await setup(['gmailSend'], {
    email: null,
    google: { threadId: 'fil-1', messageId: '<demande-42@mariages.net>', replyTo: 'reponse-8f2a@messages.mariages.net', subject: 'Nouvelle demande de Léa' },
  });
  const google = fakeGoogle();
  const result = await mod.send.sendFromProGmail(team, lead, { subject: 'Votre mariage', body: 'Bonjour !' }, google.fetchImpl);
  assert.equal(result.ok, true);
  const sent = google.calls.find((c) => c.url.includes('/messages/send'))!;
  assert.equal(sent.body.threadId, 'fil-1');
  const mail = await simpleParser(Buffer.from(sent.body.raw, 'base64url'));
  assert.equal(mail.to && !Array.isArray(mail.to) ? mail.to.text : '', 'reponse-8f2a@messages.mariages.net');
  assert.equal(mail.subject, 'Re: Nouvelle demande de Léa');
  assert.equal(mail.inReplyTo, '<demande-42@mariages.net>');
});

test('sans Gmail relié pour l’envoi : rien ne part par Google', async () => {
  const { team, lead } = await setup(['calendar']);
  const google = fakeGoogle();
  const result = await mod.send.sendFromProGmail(team, lead, { subject: 'x', body: 'y' }, google.fetchImpl);
  assert.deepEqual(result, { ok: false, reason: 'not_linked' });
  assert.equal(google.calls.length, 0);
});

test('texte cité retiré des réponses', () => {
  assert.equal(mod.gmail.stripQuoted('Oui, parfait.\n\nOn Mon, May 3, 2027 at 10:00 AM Pro <pro@x.fr> wrote:\n> Bonjour'), 'Oui, parfait.');
  assert.equal(mod.gmail.stripQuoted('Merci !\n> citation'), 'Merci !');
});

test('relève planifiée : chaque compte Google relié est relevé séparément, à tour de rôle', async () => {
  const { db, schema, dest, eq } = mod;
  // Deux prestataires, chacun avec SON compte Google (jetons différents).
  const accounts = [];
  for (const [name, email, token, attemptAt] of [['Studio A', 'a@exemple.fr', 'jeton-A', new Date().toISOString()], ['Studio B', 'b@exemple.fr', 'jeton-B', '2020-01-01T00:00:00.000Z']]) {
    const [team] = await db.insert(schema.teams).values({ name }).returning();
    const [destination] = await db.insert(schema.destinations).values({
      teamId: team.id, kind: 'google', label: `Google — ${email}`,
      config: { ...dest.buildGoogleConfig({ email, refreshToken: token, services: ['gmail'], calendarId: 'primary' }), gmailAttemptAt: attemptAt },
    }).returning();
    accounts.push({ team, destination, token });
  }
  const mail = (couple: string, address: string, id: string) => raw([
    'From: Mariages.net <notifications@mariages.net>', `Subject: Nouvelle demande de ${couple}`, `Message-ID: <${id}@mariages.net>`,
    'Content-Type: text/plain; charset=utf-8', '', `Nom : ${couple}`, `E-mail : ${address}`, 'Date du mariage : 12/09/2027', 'Message : Bonjour !',
  ]);
  const order: string[] = [];
  const google = fakeGoogle({
    // L'accès de chaque compte vient de SON jeton durable.
    'oauth2.googleapis.com/token': (call) => ok({ access_token: String(call.body).includes('jeton-A') ? 'acces-A' : 'acces-B', expires_in: 3600 }),
  });
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization') ?? '';
    if (url.includes('/gmail/v1/users/me/messages?')) {
      order.push(auth);
      return ok({ messages: [{ id: auth.endsWith('acces-A') ? 'mA' : 'mB' }] });
    }
    if (url.includes('/gmail/v1/users/me/messages/mA')) return auth.endsWith('acces-A') ? ok({ raw: mail('Julie & Marc', 'julie@exemple.fr', 'a1'), internalDate: '1792800000000' }) : ok({}, 404);
    if (url.includes('/gmail/v1/users/me/messages/mB')) return auth.endsWith('acces-B') ? ok({ raw: mail('Inès & Karim', 'ines@exemple.fr', 'b1'), internalDate: '1792800000000' }) : ok({}, 404);
    return google.fetchImpl(input, init);
  }) as typeof fetch;

  // Sans temps disponible : rien n'est relevé, tout reste en attente pour le tour suivant.
  const none = await mod.gmail.pollAllGmail(fetchImpl, { budgetMs: 0 });
  assert.equal(none.accounts, 0);
  assert.ok(none.pending >= 2);

  const stats = await mod.gmail.pollAllGmail(fetchImpl, { concurrency: 1 });
  assert.ok(stats.created >= 2);
  // Le compte B (relevé il y a le plus longtemps) passe avant A.
  const mine = order.filter((header) => /acces-[AB]$/.test(header));
  assert.deepEqual(mine.slice(0, 2), ['Bearer acces-B', 'Bearer acces-A']);
  // Chaque demande arrive dans l'espace du compte qui l'a reçue, jamais dans celui d'un autre.
  for (const [account, email] of [[accounts[0], 'julie@exemple.fr'], [accounts[1], 'ines@exemple.fr']] as const) {
    const leads = await db.select().from(schema.leads).where(eq(schema.leads.teamId, account.team.id));
    assert.deepEqual(leads.map((lead: any) => lead.email), [email]);
  }
});
