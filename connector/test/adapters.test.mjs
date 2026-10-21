import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { buildMessage } from '../format.mjs';
import * as discord from '../adapters/discord.mjs';
import * as webhook from '../adapters/webhook.mjs';

const event = {
  id: 'evt_1', type: 'lead.created', occurredAt: '2026-10-19T09:00:00.000Z', teamName: 'Atelier Lumière',
  lead: { id: 1, coupleName: 'Léa & Thomas', email: null, phone: null, weddingDate: '2027-06-14', location: null, guests: null, budget: 2500, message: 'Bonjour', source: 'mariages_net', dateConflict: true },
  recap: null, links: { lead: 'https://x/dashboard/demandes/1', generateReply: 'https://x/dashboard/demandes/1?ia=1' },
  draft: { subject: 'S', body: 'Bonjour Léa', plan: ['Remercier', 'Proposer un appel'] },
};
const realFetch = globalThis.fetch;
const calls = [];
const fakeFetch = (status = 204) => async (url, options) => { calls.push({ url, options }); return { ok: status >= 200 && status < 300, status }; };

test('buildMessage : titre, valeurs absentes ignorées, plan, brouillon et liens', () => {
  const { title, text } = buildMessage(event);
  assert.equal(title, 'Nouvelle demande — Léa & Thomas');
  assert.match(text, /Date du mariage : 2027-06-14/);
  assert.match(text, /Budget : 2500/);
  assert.doesNotMatch(text, /null|undefined/);
  assert.match(text, /⚠ Date déjà réservée/);
  assert.match(text, /1\. Remercier/);
  assert.match(text, /Brouillon de réponse :\nBonjour Léa/);
  assert.match(text, /Générer une réponse IA : https:\/\/x/);
});

test('buildMessage ne plante pas sur un événement minimal', () => {
  assert.equal(buildMessage({ type: 'reply.sent' }).title, 'Réponse envoyée — couple');
  assert.equal(buildMessage(undefined).title, 'Aumatly — couple');
});

test('discord : refuse une URL qui n’est pas un webhook Discord', async () => {
  assert.deepEqual(await discord.send(event, { webhookUrl: 'https://evil.example/api/webhooks/1/abc' }), { ok: false, error: 'URL de webhook Discord invalide' });
  assert.equal((await discord.send(event, {})).ok, false);
});

test('discord : envoie le message, tronqué à 1900 caractères', async () => {
  globalThis.fetch = fakeFetch(204);
  const big = { ...event, recap: 'x'.repeat(5000) };
  const result = await discord.send(big, { webhookUrl: 'https://discord.com/api/webhooks/123456/AbC-dEf_123' });
  globalThis.fetch = realFetch;
  assert.deepEqual(result, { ok: true });
  const body = JSON.parse(calls.at(-1).options.body);
  assert.equal(body.username, 'Aumatly');
  assert.ok(body.content.startsWith('**Nouvelle demande — Léa & Thomas**'));
  assert.ok(body.content.length <= 1900);
});

test('discord : erreur HTTP ou réseau -> ok:false sans exception', async () => {
  globalThis.fetch = fakeFetch(404);
  assert.equal((await discord.send(event, { webhookUrl: 'https://discord.com/api/webhooks/1/a' })).ok, false);
  globalThis.fetch = async () => { throw new Error('réseau'); };
  assert.deepEqual(await discord.send(event, { webhookUrl: 'https://discord.com/api/webhooks/1/a' }), { ok: false, error: "Échec de l'envoi" });
  globalThis.fetch = realFetch;
});

test('webhook : https ou localhost seulement, signature HMAC dans x-signature', async () => {
  assert.equal((await webhook.send(event, { url: 'http://exemple.fr/hook' })).ok, false);
  globalThis.fetch = fakeFetch(200);
  const result = await webhook.send(event, { url: 'https://exemple.fr/hook', secret: 's3cret' });
  globalThis.fetch = realFetch;
  assert.deepEqual(result, { ok: true });
  const { options } = calls.at(-1);
  assert.equal(options.headers['x-signature'], createHmac('sha256', 's3cret').update(options.body).digest('hex'));
  assert.equal(JSON.parse(options.body).type, 'lead.created');
});

test('rapport : titre au nom de l’entreprise, récapitulatif tel quel, lien vers le rapport', () => {
  const { title, text } = buildMessage({ type: 'report.ready', teamName: 'Atelier Lumière', lead: { coupleName: 'Rapport' }, recap: 'Rapport du 2026-10-12 au 2026-10-19', links: { notifications: 'https://x/dashboard/rapports', lead: 'https://x/nope' } });
  assert.equal(title, 'Rapport — Atelier Lumière');
  assert.match(text, /^Rapport du 2026-10-12/);
  assert.match(text, /Voir le rapport : https:\/\/x\/dashboard\/rapports/);
  assert.doesNotMatch(text, /Ouvrir la demande|nope/);
});

test('discord (robot Aumatly) : poste dans le salon choisi, sans mention, sans fuite du jeton', async () => {
  calls.length = 0;
  globalThis.fetch = fakeFetch(200);
  try {
    assert.deepEqual(await discord.send(event, { botToken: 'secret-bot', channelId: '123456789' }), { ok: true });
    assert.equal(calls[0].url, 'https://discord.com/api/v10/channels/123456789/messages');
    assert.equal(calls[0].options.headers.Authorization, 'Bot secret-bot');
    assert.deepEqual(JSON.parse(calls[0].options.body).allowed_mentions, { parse: [] });
    globalThis.fetch = fakeFetch(403);
    const failed = await discord.send(event, { botToken: 'secret-bot', channelId: '123456789' });
    assert.equal(failed.ok, false);
    assert.doesNotMatch(failed.error, /secret-bot/);
    assert.deepEqual(await discord.send(event, { botToken: 'x', channelId: '../evil' }), { ok: false, error: 'Salon Discord invalide' });
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('telegram (robot Aumatly) : message rangé dans le sujet du groupe', async () => {
  const telegram = await import('../adapters/telegram.mjs');
  calls.length = 0;
  globalThis.fetch = fakeFetch(200);
  try {
    assert.deepEqual(await telegram.send(event, { botToken: '123:abc', chatId: '-1001', threadId: '42' }), { ok: true });
    assert.equal(JSON.parse(calls[0].options.body).message_thread_id, 42);
    await telegram.send(event, { botToken: '123:abc', chatId: '555' });
    assert.equal(JSON.parse(calls[1].options.body).message_thread_id, undefined);
  } finally {
    globalThis.fetch = realFetch;
  }
});
