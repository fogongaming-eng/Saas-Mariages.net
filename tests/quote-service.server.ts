import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { eq } from 'drizzle-orm';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { googleAccessForTeam } from '@/lib/google/connection';
import { createQuote, QuoteError } from '@/lib/quotes/service';
import { renderQuoteDocument } from '@/lib/quotes/document';
import { calendarMonth, createCalendarEvent, createLeadCalendarEvent, deleteCalendarEvent, getAgendaData, updateCalendarEvent } from '@/lib/calendar/google';
import { appendQuoteToSheet, PRICE_HEADERS, readPriceSheet } from '@/lib/google/spreadsheets';

test('crée un devis contrôlé, refuse les données hors équipe et produit un DOCX lisible', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });

  const [teamA, teamB] = await database.insert(schema.teams)
    .values([{ name: 'Studio A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  const [leadA] = await database.insert(schema.leads).values({
    teamId: teamA.id, coupleName: 'Camille et Julien', weddingDate: '2027-06-12', source: 'manuel',
  }).returning();
  const [leadB] = await database.insert(schema.leads).values({
    teamId: teamB.id, coupleName: 'Autre équipe', source: 'manuel',
  }).returning();
  const [priceA] = await database.insert(schema.priceItems).values({
    teamId: teamA.id, name: 'Reportage photo', priceCents: 120000, unit: 'forfait', vatRate: 20,
  }).returning();
  const [priceB] = await database.insert(schema.priceItems).values({
    teamId: teamB.id, name: 'Tarif privé', priceCents: 99900, unit: 'forfait', vatRate: 20,
  }).returning();
  assert.ok(leadA && leadB && priceA && priceB);

  await t.test('crée un devis depuis les prix de l’équipe et le document reprend la demande', async () => {
    const result = await createQuote({
      teamId: teamA.id, leadId: leadA.id, userId: 1,
      items: [{ priceItemId: priceA.id, quantity: 1 }], discountPercent: 0, validityDays: 30,
    });
    assert.equal(result.quote.totalCents, 144000);
    assert.match(result.sheetWarning ?? '', /Google|tableur/i);
    const updatedLead = await database.select().from(schema.leads).where(eq(schema.leads.id, leadA.id)).limit(1);
    assert.equal(updatedLead[0]?.status, 'devis');

    const document = await renderQuoteDocument({ quote: result.quote, lead: result.lead, team: result.team, profile: null });
    const xml = readZipEntry(document, 'word/document.xml').toString('utf8');
    assert.match(xml, /Camille et Julien/);
    assert.match(xml, /DEV-/);
    assert.match(xml, /Total TTC/);
  });

  await t.test('refuse les tarifs d’une autre équipe ou les demandes d’une autre équipe', async () => {
    await assert.rejects(createQuote({
      teamId: teamA.id, leadId: leadA.id, userId: 1,
      items: [{ priceItemId: priceB.id, quantity: 1 }], discountPercent: 0, validityDays: 30,
    }), QuoteError);
    await assert.rejects(createQuote({
      teamId: teamA.id, leadId: leadB.id, userId: 1,
      items: [{ priceItemId: priceA.id, quantity: 1 }], discountPercent: 0, validityDays: 30,
    }), QuoteError);
  });

  await t.test('refuse un devis vide et une remise hors limite', async () => {
    await assert.rejects(createQuote({
      teamId: teamA.id, leadId: leadA.id, userId: 1,
      items: [], discountPercent: 0, validityDays: 30,
    }), QuoteError);
    await assert.rejects(createQuote({
      teamId: teamA.id, leadId: leadA.id, userId: 1,
      items: [{ priceItemId: priceA.id, quantity: 1 }], discountPercent: 16, validityDays: 30,
    }), RangeError);
  });

  await t.test('lit le calendrier et crée un événement all-day idempotent, sans fuite entre équipes', async (sub) => {
    const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const;
    const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
    const previousFetch = globalThis.fetch;
    const googleEvents = new Map<string, Record<string, unknown>>();
    const methods: string[] = [];
    for (const [name, value] of Object.entries({
      AUTH_SECRET: 'quote-service-test-secret-000000000000',
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_CLIENT_SECRET: 'test-secret',
    })) process.env[name] = value;
    sub.after(() => {
      globalThis.fetch = previousFetch;
      for (const name of envNames) {
        const value = previousEnv[name];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    });
    const [calendarDestination] = await database.insert(schema.destinations).values({
      teamId: teamA.id,
      kind: 'google',
      label: 'Google Agenda',
      enabled: true,
      config: buildGoogleConfig({ email: 'studio@example.fr', refreshToken: 'refresh-token', services: ['calendar'] }),
    }).returning();
    assert.ok(calendarDestination);
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';
      methods.push(method);
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(JSON.stringify({ access_token: 'access-token' }), { status: 200 });
      }
      if (url.includes('/events?')) {
        return new Response(JSON.stringify({ items: [{ id: 'remote1', summary: 'Rendez-vous', start: { date: '2027-06-13' }, htmlLink: 'https://calendar.google.test/event' }] }), { status: 200 });
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      const eventId = String(body.id ?? '');
      if (method === 'POST' && url.endsWith('/events')) {
        if (googleEvents.has(eventId)) return new Response('{}', { status: 409 });
        googleEvents.set(eventId, body);
        return new Response(JSON.stringify({ ...body, htmlLink: 'https://calendar.google.test/created' }), { status: 200 });
      }
      if (method === 'PUT' && url.endsWith(`/events/${eventId}`)) {
        googleEvents.set(eventId, body);
        return new Response(JSON.stringify({ ...body, htmlLink: 'https://calendar.google.test/created' }), { status: 200 });
      }
      const pathEventId = new URL(url).pathname.split('/').at(-1);
      if (method === 'PATCH' && pathEventId) {
        const existing = googleEvents.get(pathEventId) ?? { id: pathEventId };
        googleEvents.set(pathEventId, { ...existing, ...body });
        return new Response(JSON.stringify(googleEvents.get(pathEventId)), { status: 200 });
      }
      if (method === 'DELETE' && pathEventId) {
        googleEvents.delete(pathEventId);
        return new Response(null, { status: 204 });
      }
      throw new Error(`Requête Google inattendue : ${method} ${url}`);
    };
    globalThis.fetch = mockFetch;

    await database.update(schema.leads).set({ weddingDate: '2027-06-12' }).where(eq(schema.leads.id, leadB.id));
    const teamAAgenda = await getAgendaData(teamA.id, '2027-06-01', '2027-06-30');
    assert.deepEqual(teamAAgenda.bookings.map((lead) => lead.id), [leadA.id]);
    const events = await calendarMonth(teamA.id, new Date('2027-06-01T00:00:00Z'), new Date('2027-07-01T00:00:00Z'));
    assert.equal(events[0]?.summary, 'Rendez-vous');

    const created = await createLeadCalendarEvent(teamA.id, leadA, 'https://aumatly.test');
    assert.match(created.id, /^[0-9a-v]{5,1024}$/);
    const body = googleEvents.get(created.id);
    assert.deepEqual(body?.start, { date: '2027-06-12' });
    assert.deepEqual(body?.end, { date: '2027-06-13' });
    assert.equal('attendees' in (body ?? {}), false);
    await createLeadCalendarEvent(teamA.id, leadA, 'https://aumatly.test');
    assert.equal(methods.filter((method) => method === 'PUT').length, 1);
    const appEvent = await createCalendarEvent(teamA.id, calendarDestination.id, 'stable-request-key', {
      summary: 'Rendez-vous client', day: '2027-06-15', location: 'Annecy',
    });
    const appEventId = String((appEvent as { id: string }).id);
    assert.equal((googleEvents.get(appEventId)?.summary), 'Rendez-vous client');
    const repeated = await createCalendarEvent(teamA.id, calendarDestination.id, 'stable-request-key', {
      summary: 'Rendez-vous client', day: '2027-06-15', location: 'Annecy',
    });
    assert.equal((repeated as { id: string }).id, appEventId);
    googleEvents.set('remote1', { id: 'remote1', summary: 'Ancien titre', description: 'Détails à garder', attendees: [{ email: 'client@example.fr' }] });
    await updateCalendarEvent(teamA.id, calendarDestination.id, 'remote1', {
      summary: 'Rendez-vous déplacé', day: '2027-06-16', location: 'Lyon',
    });
    assert.equal(googleEvents.get('remote1')?.description, 'Détails à garder');
    assert.deepEqual(googleEvents.get('remote1')?.attendees, [{ email: 'client@example.fr' }]);
    await updateCalendarEvent(teamA.id, calendarDestination.id, appEventId, {
      summary: 'Rendez-vous déplacé', day: '2027-06-16', location: 'Lyon',
    });
    assert.equal(googleEvents.get(appEventId)?.summary, 'Rendez-vous déplacé');
    assert.deepEqual(googleEvents.get(appEventId)?.start, { date: '2027-06-16' });
    await deleteCalendarEvent(teamA.id, calendarDestination.id, appEventId);
    assert.equal(googleEvents.has(appEventId), false);
    await assert.rejects(calendarMonth(teamB.id, new Date('2027-06-01T00:00:00Z'), new Date('2027-07-01T00:00:00Z'), calendarDestination.id));
    assert.equal((await getAgendaData(teamB.id, '2027-06-01', '2027-06-30')).bookings[0]?.id, leadB.id);
  });

  await t.test('écrit le récapitulatif Sheets comme texte brut', async (sub) => {
    const previousFetch = globalThis.fetch;
    let appendUrl = '';
    let appendedValues: unknown[][] = [];
    sub.after(() => { globalThis.fetch = previousFetch; });
    globalThis.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if ((init?.method ?? 'GET') === 'GET') {
        if (url.includes('/values/')) {
          return new Response(JSON.stringify({ values: [PRICE_HEADERS, ['Consultation gratuite', '', '0', 'forfait', '20']] }), { status: 200 });
        }
        return new Response(JSON.stringify({ sheets: [{ properties: { title: 'Tarifs' } }, { properties: { title: 'Devis' } }] }), { status: 200 });
      }
      appendUrl = url;
      const body = JSON.parse(String(init?.body ?? '{}')) as { values?: unknown[][] };
      appendedValues = body.values ?? [];
      return new Response(JSON.stringify({ updates: {} }), { status: 200 });
    };
    const imported = await readPriceSheet('access-token', 'sheet-id');
    assert.equal(imported[0]?.priceCents, 0);
    await appendQuoteToSheet('access-token', 'sheet-id', ['DEV-1-2', '2026-10-23', '=HYPERLINK("https://example.test")', '', '', '2026-11-22']);
    assert.match(appendUrl, /valueInputOption=RAW/);
    assert.doesNotMatch(appendUrl, /USER_ENTERED/);
    assert.equal(appendedValues[0]?.[2], '=HYPERLINK("https://example.test")');
  });

  await t.test('Devis : l’ancien en-tête « Couple » devient « Client », un en-tête modifié est laissé tel quel', async (sub) => {
    const previousFetch = globalThis.fetch;
    sub.after(() => { globalThis.fetch = previousFetch; });
    for (const [header, expected] of [['Couple', ['Client']], ['Mariés', null]] as const) {
      const writes: { url: string; body: { values?: unknown[][] } }[] = [];
      globalThis.fetch = async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
        if ((init?.method ?? 'GET') === 'GET') {
          if (url.includes(encodeURIComponent('Devis!C1'))) return new Response(JSON.stringify({ values: [[header]] }), { status: 200 });
          return new Response(JSON.stringify({ sheets: [{ properties: { title: 'Tarifs' } }, { properties: { title: 'Devis' } }] }), { status: 200 });
        }
        writes.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
        return new Response(JSON.stringify({}), { status: 200 });
      };
      await appendQuoteToSheet('access-token', 'sheet-id', ['DEV-1-3', '2026-11-07', 'Léa & Thomas', '', '', '2026-12-07']);
      const renamed = writes.find((write) => write.url.includes(encodeURIComponent('Devis!C1')));
      assert.deepEqual(renamed?.body.values?.[0] ?? null, expected);
      assert.ok(writes.some((write) => write.url.includes(':append')), 'le devis est ajouté dans tous les cas');
    }
  });

  await t.test('Google Sheets choisit le compte avec un tableur provisionné', async (sub) => {
    const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] as const;
    const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
    const previousFetch = globalThis.fetch;
    sub.after(() => {
      globalThis.fetch = previousFetch;
      for (const name of envNames) {
        const value = previousEnv[name];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    });
    Object.assign(process.env, {
      AUTH_SECRET: 'sheets-selection-test-secret-000000000000',
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_CLIENT_SECRET: 'test-secret',
    });
    await database.insert(schema.destinations).values([
      { teamId: teamA.id, kind: 'google', label: 'Sheets incomplet', config: buildGoogleConfig({ email: 'incomplete@example.fr', refreshToken: 'token-a', services: ['sheets'] }) },
      { teamId: teamA.id, kind: 'google', label: 'Sheets prêt', config: buildGoogleConfig({ email: 'ready@example.fr', refreshToken: 'token-b', services: ['sheets'], spreadsheetId: 'sheet-ready' }) },
    ]);
    globalThis.fetch = async (input) => String(input) === 'https://oauth2.googleapis.com/token'
      ? new Response(JSON.stringify({ access_token: 'access-token' }), { status: 200 })
      : new Response('{}', { status: 404 });
    const access = await googleAccessForTeam(teamA.id, 'sheets');
    assert.equal(access.config.spreadsheetId, 'sheet-ready');
  });
});

function readZipEntry(archive: Buffer, entryName: string): Buffer {
  const end = archive.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.notEqual(end, -1, 'DOCX doit être une archive ZIP');
  const entryCount = archive.readUInt16LE(end + 10);
  let cursor = archive.readUInt32LE(end + 16);
  for (let index = 0; index < entryCount; index++) {
    assert.equal(archive.readUInt32LE(cursor), 0x02014b50);
    const method = archive.readUInt16LE(cursor + 10);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const name = archive.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    const localHeader = archive.readUInt32LE(cursor + 42);
    if (name === entryName) {
      assert.equal(archive.readUInt32LE(localHeader), 0x04034b50);
      const localNameLength = archive.readUInt16LE(localHeader + 26);
      const localExtraLength = archive.readUInt16LE(localHeader + 28);
      const dataStart = localHeader + 30 + localNameLength + localExtraLength;
      const compressed = archive.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return compressed;
      if (method === 8) return inflateRawSync(compressed);
      throw new Error(`Compression ZIP non prise en charge : ${method}`);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`Entrée DOCX absente : ${entryName}`);
}
