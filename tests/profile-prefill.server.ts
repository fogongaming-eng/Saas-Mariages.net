import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '@/lib/db/schema';
import { buildGoogleConfig } from '@/lib/google/destination';
import { prefillProfile, profileSuggestionFor } from '@/lib/onboarding-ai/prefill';
import type { ProfileProposalResult } from '@/lib/ai/profile-suggestion';

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64url');

// Fiche pré-remplie à l’arrivée : les vrais e-mails envoyés (Gmail tenu en mémoire) et les tarifs nourrissent la proposition ;
// rien n'est écrit dans le profil, un prix jamais écrit par le prestataire est retiré, et un espace ne lit que ses données.
test('fiche d’activité préparée par l’IA à partir des e-mails envoyés, validée par le prestataire', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  const envNames = ['AUTH_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_TOKEN_URL'] as const;
  const previousEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
  const previousFetch = globalThis.fetch;
  Object.assign(process.env, { AUTH_SECRET: 'profile-prefill-test-secret-0000000000000', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-secret' });
  delete process.env.GOOGLE_TOKEN_URL;
  t.after(async () => {
    globalThis.fetch = previousFetch;
    for (const name of envNames) {
      const value = previousEnv[name];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await client.close();
  });

  const queries: string[] = [];
  // Réglages Gmail du compte : sans signature d'abord, puis avec (dernier cas).
  let signatures: { sendAsEmail: string; displayName?: string; signature?: string; isDefault?: boolean; isPrimary?: boolean }[] = [{ sendAsEmail: 'camille@atelier.fr', isPrimary: true, isDefault: true }];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({ access_token: 'access-token' });
    if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/messages?')) {
      queries.push(new URL(url).searchParams.get('q') ?? '');
      return Response.json({ messages: [{ id: 'sent-1' }, { id: 'sent-2' }] });
    }
    if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/messages/sent-1')) {
      return Response.json({ id: 'sent-1', payload: { mimeType: 'text/plain', headers: [{ name: 'Subject', value: 'Re: Votre mariage' }, { name: 'To', value: 'lea@exemple.fr' }], body: { data: b64('Bonjour Léa,\nMa formule Signature est à 2 400 €.\nCamille — Atelier Lumière\n\nLe 2 mars, Léa a écrit :\n> Votre tarif ?') } } });
    }
    if (url.startsWith('https://gmail.googleapis.com/gmail/v1/users/me/messages/sent-2')) {
      return Response.json({ id: 'sent-2', payload: { mimeType: 'text/html', headers: [{ name: 'Subject', value: 'Disponibilités' }], body: { data: b64('<p>Je photographie les mariages en Rhône-Alpes depuis 10 ans.</p><p>Camille</p>') } } });
    }
    if (url.startsWith('https://www.googleapis.com/drive/v3/about')) return Response.json({ user: { displayName: 'Camille Martin', photoLink: 'https://lh3.googleusercontent.com/a/x=s64' } });
    if (url === 'https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs') return Response.json({ sendAs: signatures });
    throw new Error(`Requête inattendue : ${url}`);
  }) as typeof fetch;

  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Atelier Lumière' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);
  await database.insert(schema.destinations).values({
    teamId: teamA.id, kind: 'google', label: 'Google — camille@atelier.fr',
    config: buildGoogleConfig({ email: 'camille@atelier.fr', refreshToken: 'refresh-a', services: ['gmail', 'calendar', 'sheets', 'docs', 'drive'], fullConsent: true }),
  });
  await database.insert(schema.priceItems).values({ teamId: teamA.id, name: 'Album', priceCents: 15050, unit: 'pièce', vatRate: 20 });

  let seen = '';
  const ai = async (sources: string): Promise<ProfileProposalResult> => {
    seen = sources;
    return {
      ok: true,
      proposal: {
        trade: 'Photographe de mariage', city: null, serviceArea: 'Rhône-Alpes', description: 'Je photographie les mariages depuis 10 ans, avec douceur.',
        offers: 'Formule Signature : 2 400 €\nFormule Prestige : 3 900 €', pricing: 'Album : 150,50 €', tone: 'chaleureux', signature: 'Camille — Atelier Lumière',
      },
      usage: { provider: 'ollama', model: 'qwen-test', inputTokens: 900, outputTokens: 200 },
    };
  };

  await t.test('proposition prête, rien d’écrit dans le profil, prix inventé retiré, adresse lue dans Google', async () => {
    const result = await prefillProfile(teamA.id, teamA.name, 'essai-1', { generate: ai });
    assert.equal(result.ok, true);
    assert.deepEqual(queries, ['in:sent newer_than:2y -in:chats']);
    assert.match(seen, /Ma formule Signature est à 2 400 €/);
    assert.doesNotMatch(seen, /Votre tarif \?/, 'la citation du couple n’est pas reprise');
    assert.match(seen, /Je photographie les mariages en Rhône-Alpes/, 'e-mail HTML lu en texte');
    assert.match(seen, /Nom du compte Google : Camille Martin/);
    const suggestion = await profileSuggestionFor(teamA.id);
    assert.equal(suggestion?.status, 'pret');
    assert.deepEqual(suggestion?.data, {
      trade: 'Photographe de mariage', serviceArea: 'Rhône-Alpes', description: 'Je photographie les mariages depuis 10 ans, avec douceur.',
      offers: 'Formule Signature : 2 400 €', pricing: 'Album : 150,50 €', tone: 'chaleureux', signature: 'Camille — Atelier Lumière', replyEmail: 'camille@atelier.fr',
    });
    assert.match(suggestion!.checks[0]!, /3900 €/);
    assert.deepEqual(suggestion?.sources, ['2 e-mails que vous avez envoyés', '1 tarif du catalogue']);
    assert.equal(suggestion?.origins.replyEmail, 'Adresse Gmail reliée');
    assert.equal(suggestion?.origins.offers, 'IA, d’après vos e-mails et vos tarifs');
    assert.ok(suggestion?.collectedAt instanceof Date);
    assert.equal((await database.select().from(schema.businessProfiles).where(eq(schema.businessProfiles.teamId, teamA.id))).length, 0, 'le profil attend la validation');
    const steps = await database.select().from(schema.agentSteps).where(eq(schema.agentSteps.runId, suggestion!.runId!));
    assert.deepEqual(steps.map((step) => step.type), ['llm_call', 'guardrail_check', 'decision']);
  });

  await t.test('un espace sans Google ni tarif : rien à lire, message clair ; ses données restent les siennes', async () => {
    const result = await prefillProfile(teamB.id, teamB.name, 'essai-b', { generate: ai });
    assert.deepEqual(result, { ok: false, error: 'Rien à reprendre pour l’instant : reliez Google (Gmail) ou ajoutez vos tarifs, puis relancez.' });
    assert.equal((await profileSuggestionFor(teamB.id))?.status, 'echec');
    assert.equal((await profileSuggestionFor(teamA.id))?.status, 'pret', 'la proposition du studio A est intacte');
  });

  await t.test('IA indisponible : ce qui se lit sans elle est gardé, la raison est donnée', async () => {
    const result = await prefillProfile(teamA.id, teamA.name, 'essai-2', { generate: async () => ({ ok: false, reason: 'unavailable' }) });
    assert.equal(result.ok, true);
    const suggestion = await profileSuggestionFor(teamA.id);
    assert.equal(suggestion?.status, 'pret');
    assert.deepEqual(suggestion?.data, { replyEmail: 'camille@atelier.fr' });
    assert.match(suggestion!.checks[0]!, /non préparés \(l’IA ne répond pas pour le moment\)/);
  });

  await t.test('signature Gmail : téléphone, site, ville et métier repris tels quels, avant ce que propose l’IA', async () => {
    signatures = [
      { sendAsEmail: 'contact@atelier.fr', displayName: 'Contact', signature: 'Ancienne' },
      { sendAsEmail: 'camille@atelier.fr', displayName: 'Atelier Lumière', isDefault: true, signature: '<div>Camille Martin<br>Photographe de mariage<br>12 rue des Lilas, 69002 Lyon<br>06 12 34 56 78 · <a href="https://atelier-lumiere.fr">atelier-lumiere.fr</a></div>' },
    ];
    const result = await prefillProfile(teamA.id, teamA.name, 'essai-3', { generate: ai });
    assert.equal(result.ok, true);
    assert.match(seen, /Nom du compte Google : Atelier Lumière/, 'le nom d’expéditeur réglé dans Gmail');
    const suggestion = await profileSuggestionFor(teamA.id);
    assert.equal(suggestion?.data.signature, 'Camille Martin\nPhotographe de mariage\n12 rue des Lilas, 69002 Lyon\n06 12 34 56 78 · atelier-lumiere.fr');
    assert.equal(suggestion?.data.phone, '06 12 34 56 78');
    assert.equal(suggestion?.data.website, 'https://atelier-lumiere.fr');
    assert.equal(suggestion?.data.city, 'Lyon');
    assert.equal(suggestion?.data.trade, 'Photographe de mariage');
    assert.equal(suggestion?.data.serviceArea, 'Rhône-Alpes', 'le reste vient de l’IA');
    assert.equal(suggestion?.origins.signature, 'Signature Gmail');
    assert.equal(suggestion?.origins.trade, 'Signature Gmail');
    assert.equal(suggestion?.origins.serviceArea, 'IA, d’après vos e-mails et vos tarifs');
    assert.equal(suggestion?.sources[0], 'votre signature Gmail');
  });

  await t.test('sans IA configurée : la signature et l’adresse suffisent pour valider, le reste est signalé', async () => {
    const result = await prefillProfile(teamA.id, teamA.name, 'essai-4');
    assert.equal(result.ok, true);
    const suggestion = await profileSuggestionFor(teamA.id);
    assert.deepEqual(Object.keys(suggestion!.data).sort(), ['city', 'phone', 'replyEmail', 'signature', 'trade', 'website']);
    assert.match(suggestion!.checks[0]!, /l’IA n’est pas configurée/);
  });
});
