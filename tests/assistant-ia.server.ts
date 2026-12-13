/**
 * Assistant IA d'Aumatly (décision du fondateur du 13 déc. 2026 : se connecter au modèle de la personne ou installer un
 * modèle local). Fournisseurs préconfigurés, connexion lue dans l'environnement, « relier » vérifié chez le fournisseur
 * et écrit dans .env sans jamais rendre la clé, modèle local (Ollama) détecté et téléchargé, connexion OpenRouter en
 * un clic (PKCE), passerelle compatible OpenAI sous runAgent : trace, plafonds, arrêt d'urgence, flux relayé tel quel.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import * as schema from '@/lib/db/schema';
import { drizzleControlStore } from '@/lib/control/store';
import { costCents } from '@/lib/control/runner';
import { choisirModele, connexionPublique, idsDeModeles, lireConnexion, PRESETS } from '@/lib/assistant-ia/connexion';
import { etatConnexion } from '@/lib/assistant-ia/etat';
import { relier } from '@/lib/assistant-ia/fournisseurs';
import { detecterOllama, modeleConseille, telechargerModele } from '@/lib/assistant-ia/local';
import { adresseAutorisation, echangerCode, lireTemoin, nouveauPkce, valeurTemoin } from '@/lib/assistant-ia/openrouter';
import { completer, listeModeles } from '@/lib/assistant-ia/passerelle';

type Appel = { url: string; init: RequestInit };
const enregistreur = (repondre: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const appels: Appel[] = [];
  const fetchFn = (async (entree: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(entree);
    appels.push({ url, init });
    return repondre(url, init);
  }) as typeof fetch;
  return { appels, fetchFn };
};
const json = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json' } });
const entetes = (init: RequestInit) => new Headers(init.headers);
const fichierEnv = (contenu = '') => {
  const chemin = join(mkdtempSync(join(tmpdir(), 'aumatly-ia-')), '.env');
  writeFileSync(chemin, contenu, { mode: 0o640 });
  return chemin;
};

test('connexion de l’assistant : réglée pour lui, sinon l’IA des tâches, sinon aucune ; jamais la clé à l’interface', () => {
  assert.equal(lireConnexion({}), null, 'rien de réglé : l’assistant propose de relier un modèle');

  const propre = lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'openai', AUMATLY_ASSISTANT_MODELE: 'gpt-5-mini', AUMATLY_ASSISTANT_CLE: 'sk-essai-0123456789', GEMINI_API_KEY: 'AQ.gemini-essai-0123456789' });
  assert.deepEqual(propre && [propre.fournisseur, propre.urlBase, propre.modele, propre.source], ['openai', 'https://api.openai.com/v1', 'gpt-5-mini', 'assistant'], 'la connexion de l’assistant l’emporte');
  assert.equal(lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'openai', AUMATLY_ASSISTANT_MODELE: 'gpt-5-mini' }), null, 'sans clé, pas de connexion payante');
  assert.equal(lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'inconnu', AUMATLY_ASSISTANT_MODELE: 'x' }), null);
  assert.equal(lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'ollama', AUMATLY_ASSISTANT_MODELE: 'mauvais nom' }), null, 'modèle invalide ignoré');

  const local = lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'ollama', AUMATLY_ASSISTANT_MODELE: 'qwen3.5:9b-q4_K_M' });
  assert.deepEqual(local && [local.urlBase, local.cle], ['http://127.0.0.1:11434/v1', null], 'modèle local sans clé, sur cet ordinateur');
  assert.equal(lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'ollama', AUMATLY_ASSISTANT_MODELE: 'qwen3.5:4b', OLLAMA_URL: 'http://192.168.1.20:11434/' })?.urlBase, 'http://192.168.1.20:11434/v1');
  const compatible = lireConnexion({ AUMATLY_ASSISTANT_FOURNISSEUR: 'compatible', AUMATLY_ASSISTANT_MODELE: 'llama-4', AUMATLY_ASSISTANT_URL: 'https://api.groq.com/openai/v1/' });
  assert.deepEqual(compatible && [compatible.urlBase, compatible.cle], ['https://api.groq.com/openai/v1', null]);

  const instance = lireConnexion({ GEMINI_API_KEY: 'AQ.gemini-essai-0123456789' });
  assert.deepEqual(instance && [instance.fournisseur, instance.source, instance.modele], ['gemini', 'instance', 'gemini-3.8-flash'], 'la même IA que les tâches, modèle des longs documents');
  assert.deepEqual(lireConnexion({ OLLAMA_MODEL: 'qwen3:14b' }) && [lireConnexion({ OLLAMA_MODEL: 'qwen3:14b' })!.fournisseur, lireConnexion({ OLLAMA_MODEL: 'qwen3:14b' })!.source], ['ollama', 'instance']);
  assert.equal(lireConnexion({ VLLM_MODEL: 'mistral-small', VLLM_BASE_URL: 'http://localhost:8000/v1' })?.urlBase, 'http://localhost:8000/v1');

  const publique = connexionPublique(propre!);
  assert.equal(publique.cle, true, 'seulement « présente »');
  assert.ok(!JSON.stringify(publique).includes('sk-essai'), 'la clé ne quitte jamais le serveur');
  assert.equal(connexionPublique(local!).local, true);
});

test('choix du modèle : préférés d’abord (version la plus récente), jamais un modèle qui ne converse pas', () => {
  assert.deepEqual(idsDeModeles({ data: [{ id: 'models/gemini-3.8-flash' }, { id: 'gemini-3.8-flash' }, { id: 'pas valide !' }, {}] }), ['gemini-3.8-flash']);
  const gemini = choisirModele('gemini', ['text-embedding-004', 'gemini-3.5-flash', 'gemini-3.8-flash', 'gemini-3.8-pro', 'imagen-4']);
  assert.equal(gemini.conseille, 'gemini-3.8-flash');
  assert.ok(!gemini.modeles.includes('text-embedding-004') && !gemini.modeles.includes('imagen-4'));
  assert.equal(choisirModele('openai', ['gpt-5', 'gpt-5-mini', 'gpt-5.2-mini', 'whisper-1', 'tts-1']).conseille, 'gpt-5.2-mini');
  assert.equal(choisirModele('anthropic', ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']).conseille, 'claude-haiku-5-5');
  assert.equal(choisirModele('ollama', ['llama3.2:3b', 'qwen3.5:4b-q4_K_M', 'qwen3.5:9b-q4_K_M']).conseille, 'qwen3.5:9b-q4_K_M');
  assert.equal(choisirModele('compatible', ['b-model', 'a-model']).conseille, 'a-model', 'sans préférence : ordre alphabétique');
  assert.equal(choisirModele('openai', []).conseille, null);
  for (const preset of Object.values(PRESETS)) {
    assert.ok(preset.etapes.length >= 1, preset.id);
    if (preset.sorte === 'cle') assert.match(preset.lienCle ?? '', /^https:\/\//, `${preset.id} : page officielle pour créer la clé`);
  }
  assert.match(PRESETS.openai.abonnement!, /ChatGPT.*ne donne pas accès à l’API/, 'un abonnement grand public n’est pas présenté comme un accès API');
  assert.match(PRESETS.anthropic.abonnement!, /Claude.*ne peut pas servir à une autre application/);
});

test('relier : vérifié chez le fournisseur, écrit dans .env, mis en service tout de suite ; clé jamais rendue', async (t) => {
  await t.test('clé OpenAI : liste des modèles avec la clé, modèle conseillé, lignes écrites, droits du fichier gardés', async () => {
    const chemin = fichierEnv('# réglages\nDATABASE_URL=postgres://essai\n');
    const env: Record<string, string | undefined> = {};
    const { appels, fetchFn } = enregistreur(() => json({ data: [{ id: 'gpt-5-mini' }, { id: 'gpt-5' }, { id: 'text-embedding-3-small' }] }));
    const resultat = await relier({ fournisseur: 'openai', cle: ' sk-essai-0123456789 ' }, { env, fetchFn, envPath: chemin });
    assert.ok(resultat.ok, JSON.stringify(resultat));
    assert.equal(appels[0]!.url, 'https://api.openai.com/v1/models');
    assert.equal(entetes(appels[0]!.init).get('authorization'), 'Bearer sk-essai-0123456789');
    assert.deepEqual([resultat.connexion.fournisseur, resultat.connexion.modele, resultat.connexion.cle], ['openai', 'gpt-5-mini', true]);
    assert.ok(!JSON.stringify(resultat).includes('sk-essai'), 'la clé n’est jamais renvoyée');
    const contenu = readFileSync(chemin, 'utf8');
    assert.match(contenu, /^# réglages$/m, 'le reste du fichier est gardé');
    assert.match(contenu, /^AUMATLY_ASSISTANT_FOURNISSEUR=openai$/m);
    assert.match(contenu, /^AUMATLY_ASSISTANT_MODELE=gpt-5-mini$/m);
    assert.match(contenu, /^AUMATLY_ASSISTANT_CLE=sk-essai-0123456789$/m);
    assert.equal(statSync(chemin).mode & 0o777, 0o640, 'droits du fichier conservés');
    assert.equal(env.AUMATLY_ASSISTANT_MODELE, 'gpt-5-mini', 'en service sans redémarrage');

    // Changer de modèle sans recoller la clé : la clé enregistrée pour ce fournisseur est reprise.
    const change = await relier({ fournisseur: 'openai', modele: 'gpt-5' }, { env, fetchFn, envPath: chemin });
    assert.ok(change.ok);
    assert.equal(env.AUMATLY_ASSISTANT_MODELE, 'gpt-5');
    assert.equal(entetes(appels[1]!.init).get('authorization'), 'Bearer sk-essai-0123456789');
    const inconnu = await relier({ fournisseur: 'openai', modele: 'gpt-inexistant' }, { env, fetchFn, envPath: chemin });
    assert.equal(inconnu.ok, false);
    assert.equal(!inconnu.ok && inconnu.statut, 400);
  });

  await t.test('refus clairs : clé absente, clé mal copiée, clé refusée, service injoignable, hébergement en ligne', async () => {
    const env: Record<string, string | undefined> = {};
    const chemin = fichierEnv();
    const ok = enregistreur(() => json({ data: [{ id: 'claude-haiku-5-5' }] }));
    const sansCle = await relier({ fournisseur: 'anthropic' }, { env, fetchFn: ok.fetchFn, envPath: chemin });
    assert.equal(!sansCle.ok && sansCle.erreur, 'Collez la clé d’API du fournisseur : Anthropic (Claude).');
    const malCopiee = await relier({ fournisseur: 'anthropic', cle: 'sk ant avec espaces' }, { env, fetchFn: ok.fetchFn, envPath: chemin });
    assert.match(!malCopiee.ok ? malCopiee.erreur : '', /ne ressemble pas à une clé/);
    assert.equal(ok.appels.length, 0, 'aucun appel avec une clé mal formée');
    const refus = enregistreur(() => json({ error: 'invalid' }, 401));
    const refusee = await relier({ fournisseur: 'anthropic', cle: 'sk-ant-essai-0123456789' }, { env, fetchFn: refus.fetchFn, envPath: chemin });
    assert.match(!refusee.ok ? refusee.erreur : '', /Anthropic \(Claude\) refuse cette clé/);
    assert.equal(entetes(refus.appels[0]!.init).get('x-api-key'), 'sk-ant-essai-0123456789', 'Anthropic lit sa clé dans x-api-key');
    const injoignable = enregistreur(() => { throw new Error('ECONNREFUSED'); });
    const local = await relier({ fournisseur: 'ollama' }, { env, fetchFn: injoignable.fetchFn, envPath: chemin });
    assert.match(!local.ok ? local.erreur : '', /Ollama ne répond pas/);
    const enLigne = await relier({ fournisseur: 'anthropic', cle: 'sk-ant-essai-0123456789' }, { env, fetchFn: ok.fetchFn, envPath: null });
    assert.equal(!enLigne.ok && enLigne.statut, 409);
    assert.match(!enLigne.ok ? enLigne.erreur : '', /hébergé en ligne/);
    assert.equal(readFileSync(chemin, 'utf8'), '', 'rien d’écrit après un refus');
    const compatibleSansUrl = await relier({ fournisseur: 'compatible' }, { env, fetchFn: ok.fetchFn, envPath: chemin });
    assert.match(!compatibleSansUrl.ok ? compatibleSansUrl.erreur : '', /adresse de l’API/);
    const urlInvalide = await relier({ fournisseur: 'compatible', url: 'javascript:alert(1)' }, { env, fetchFn: ok.fetchFn, envPath: chemin });
    assert.equal(urlInvalide.ok, false);
  });

  await t.test('OpenRouter : la clé est vérifiée à part (la liste des modèles y est publique)', async () => {
    const env: Record<string, string | undefined> = {};
    const { appels, fetchFn } = enregistreur((url) => url.endsWith('/key') ? json({ data: { label: 'Aumatly' } }) : json({ data: [{ id: 'openai/gpt-5-mini' }, { id: 'google/gemini-3.8-flash' }] }));
    const resultat = await relier({ fournisseur: 'openrouter', cle: 'sk-or-v1-essai0123456789' }, { env, fetchFn, envPath: fichierEnv() });
    assert.ok(resultat.ok);
    assert.deepEqual(appels.map((a) => a.url), ['https://openrouter.ai/api/v1/key', 'https://openrouter.ai/api/v1/models']);
    assert.equal(resultat.ok && resultat.connexion.modele, 'google/gemini-3.8-flash');
    const refus = enregistreur((url) => url.endsWith('/key') ? json({}, 401) : json({ data: [] }));
    const refusee = await relier({ fournisseur: 'openrouter', cle: 'sk-or-v1-revoquee012345' }, { env: {}, fetchFn: refus.fetchFn, envPath: fichierEnv() });
    assert.match(!refusee.ok ? refusee.erreur : '', /OpenRouter refuse cette clé/);
  });
});

test('qui relie le modèle : le responsable d’une installation sur son ordinateur ; les autres savent à qui le demander', () => {
  const fondateur = { user: { email: 'fondateur@aumatly.test' }, role: 'member' };
  const prestataire = { user: { email: 'demo@aumatly.fr' }, role: 'owner' };
  const env = { ADMIN_EMAILS: 'fondateur@aumatly.test' };
  assert.equal(etatConnexion(fondateur, env).peutRegler, true);
  const autre = etatConnexion(prestataire, env);
  assert.equal(autre.peutRegler, false);
  assert.match(autre.raison ?? '', /seul son responsable le relie/);
  assert.equal(etatConnexion(prestataire, {}).peutRegler, true, 'installation pour soi, sans adresse fondateur : le propriétaire');
  assert.match(etatConnexion(fondateur, { ...env, VERCEL: '1' }).raison ?? '', /hébergé en ligne/);
  const etat = etatConnexion(fondateur, { ...env, AUMATLY_ASSISTANT_FOURNISSEUR: 'mistral', AUMATLY_ASSISTANT_MODELE: 'mistral-small-latest', AUMATLY_ASSISTANT_CLE: 'mistral-essai-0123456789' });
  assert.equal(etat.connexion?.libelle, 'Mistral AI');
  assert.ok(!JSON.stringify(etat).includes('mistral-essai'));
  assert.ok(etat.fournisseurs.every((f) => !('preferes' in f) && !('urlBase' in f)));
  assert.deepEqual(etat.fournisseurs.map((f) => f.id), ['ollama', 'openrouter', 'gemini', 'openai', 'anthropic', 'mistral', 'compatible']);
});

test('modèle local : Ollama détecté, modèles installés et leurs outils, conseil selon la mémoire, téléchargement borné', async () => {
  assert.equal(modeleConseille(16 * 1024 ** 3).nom, 'qwen3.5:9b-q4_K_M');
  assert.equal(modeleConseille(8 * 1024 ** 3).nom, 'qwen3.5:4b-q4_K_M');

  const absent = enregistreur(() => { throw new Error('ECONNREFUSED'); });
  const sans = await detecterOllama({ env: {}, fetchFn: absent.fetchFn, memoireOctets: 16 * 1024 ** 3 });
  assert.deepEqual([sans.joignable, sans.modeles.length, sans.conseille.installe, sans.memoireGo], [false, 0, false, 16]);
  assert.equal(absent.appels[0]!.url, 'http://127.0.0.1:11434/api/version');

  const present = enregistreur((url, init) => {
    if (url.endsWith('/api/version')) return json({ version: '0.13.2' });
    if (url.endsWith('/api/tags')) return json({ models: [{ name: 'qwen3.5:9b-q4_K_M', size: 6_600_000_000, details: { parameter_size: '9B' } }, { name: 'gemma:2b', size: 1_700_000_000 }] });
    const nom = JSON.parse(String(init.body)).model;
    return json({ capabilities: nom === 'gemma:2b' ? ['completion'] : ['completion', 'tools'] });
  });
  const avec = await detecterOllama({ env: {}, fetchFn: present.fetchFn, memoireOctets: 16 * 1024 ** 3 });
  assert.deepEqual([avec.joignable, avec.version, avec.conseille.installe], [true, '0.13.2', true]);
  assert.deepEqual(avec.modeles.map((m) => [m.nom, m.outils]), [['qwen3.5:9b-q4_K_M', true], ['gemma:2b', false]], 'un modèle sans outils est signalé');

  const refuse = await telechargerModele('n-importe-quoi:70b', { env: {}, fetchFn: present.fetchFn });
  assert.equal(refuse.ok, false, 'pas de téléchargement arbitraire');
  const tire = enregistreur(() => new Response('{"status":"pulling manifest"}\n{"status":"success"}\n'));
  const lance = await telechargerModele('qwen3.5:4b-q4_K_M', { env: { OLLAMA_URL: 'http://127.0.0.1:11434' }, fetchFn: tire.fetchFn });
  assert.ok(lance.ok);
  assert.equal(tire.appels[0]!.url, 'http://127.0.0.1:11434/api/pull');
  assert.deepEqual(JSON.parse(String(tire.appels[0]!.init.body)), { model: 'qwen3.5:4b-q4_K_M', name: 'qwen3.5:4b-q4_K_M', stream: true });
  assert.equal(lance.ok && await new Response(lance.flux).text(), '{"status":"pulling manifest"}\n{"status":"success"}\n', 'progression relayée telle quelle');
});

test('OpenRouter en un clic : défi PKCE, état vérifié, code échangé contre la clé de la personne', async () => {
  const pkce = nouveauPkce();
  assert.match(pkce.verificateur, /^[A-Za-z0-9_-]{64}$/);
  assert.equal(pkce.defi, createHash('sha256').update(pkce.verificateur).digest('base64url'), 'S256 : base64url du SHA-256 du vérificateur');
  const adresse = new URL(adresseAutorisation('http://localhost:8080/api/aumatly/v1/ia/openrouter/retour', pkce.defi, pkce.etat));
  assert.equal(adresse.origin + adresse.pathname, 'https://openrouter.ai/auth');
  assert.deepEqual(
    ['callback_url', 'code_challenge', 'code_challenge_method', 'state', 'key_label'].map((cle) => adresse.searchParams.get(cle)),
    ['http://localhost:8080/api/aumatly/v1/ia/openrouter/retour', pkce.defi, 'S256', pkce.etat, 'Aumatly'],
  );
  const temoin = valeurTemoin(pkce.etat, pkce.verificateur);
  assert.deepEqual(lireTemoin(temoin, pkce.etat), { verificateur: pkce.verificateur });
  assert.equal(lireTemoin(temoin, 'un-autre-etat-xxxxxxxxx'), null, 'état différent : refusé');
  assert.equal(lireTemoin(undefined, pkce.etat), null);
  assert.equal(lireTemoin(temoin, null), null);

  const { appels, fetchFn } = enregistreur(() => json({ key: 'sk-or-v1-cle-de-la-personne' }));
  assert.deepEqual(await echangerCode('code-essai-123', pkce.verificateur, fetchFn), { ok: true, cle: 'sk-or-v1-cle-de-la-personne' });
  assert.equal(appels[0]!.url, 'https://openrouter.ai/api/v1/auth/keys');
  assert.deepEqual(JSON.parse(String(appels[0]!.init.body)), { code: 'code-essai-123', code_verifier: pkce.verificateur, code_challenge_method: 'S256' });
  const expire = enregistreur(() => json({ error: { message: 'expired' } }, 400));
  assert.equal((await echangerCode('code-essai-123', pkce.verificateur, expire.fetchFn)).ok, false);
  assert.equal((await echangerCode('code avec espace', pkce.verificateur, fetchFn)).ok, false, 'code mal formé : aucun appel');
});

test('passerelle de l’assistant : flux relayé tel quel, trace runAgent, plafonds, arrêt d’urgence, isolation', async (t) => {
  const client = new PGlite();
  const database = drizzle(client, { schema });
  await migrate(database, { migrationsFolder: './lib/db/migrations' });
  (globalThis as typeof globalThis & { __db?: unknown }).__db = database;
  t.after(async () => { await client.close(); });
  const store = drizzleControlStore(database as never);
  const [teamA, teamB] = await database.insert(schema.teams).values([{ name: 'Traiteur A' }, { name: 'Studio B' }]).returning();
  assert.ok(teamA && teamB);

  const envGemini = { GEMINI_API_KEY: 'AQ.gemini-essai-0123456789' };
  const corps = {
    model: 'aumatly', stream: true, metadata: { secret: 'ne part pas' },
    messages: [{ role: 'system', content: 'Tu es l’assistant.' }, { role: 'user', content: 'Quels devis attendent une réponse ?' }],
    tools: [{ type: 'function', function: { name: 'chercher_documents', parameters: { type: 'object', properties: {} } } }],
  };
  const morceaux = [
    'data: {"choices":[{"delta":{"role":"assistant","content":"Deux devis "}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"attendent."}}]}\n\n',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
    'data: {"choices":[],"usage":{"prompt_tokens":1200,"completion_tokens":40}}\n\n',
    'data: [DONE]\n\n',
  ];
  const flux = (lignes: string[], pauseMs = 0) => new Response(new ReadableStream<Uint8Array>({
    async start(controle) {
      for (const ligne of lignes) {
        if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
        try { controle.enqueue(new TextEncoder().encode(ligne)); } catch { return; }
      }
      try { controle.close(); } catch { /* flux déjà annulé */ }
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
  const derniereExecution = async (teamId: number) => {
    for (let i = 0; i < 100; i++) {
      const runs = await database.select().from(schema.agentRuns).where(eq(schema.agentRuns.teamId, teamId)).orderBy(schema.agentRuns.id);
      const derniere = runs.at(-1);
      if (derniere && derniere.status !== 'running') return derniere;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('exécution non terminée');
  };

  await t.test('sans modèle relié : erreur claire, sans appel ni trace', async () => {
    const { appels, fetchFn } = enregistreur(() => json({}));
    const reponse = await completer({ teamId: teamA.id }, corps, { env: {}, fetchFn, store });
    assert.equal(reponse.status, 503);
    assert.match((await reponse.json()).error.message, /Aucun modèle n’est relié/);
    assert.equal(appels.length, 0);
    assert.deepEqual(listeModeles({}).data, [], 'Open WebUI ne voit pas l’assistant');
    assert.deepEqual(listeModeles(envGemini).data.map((m) => m.id), ['aumatly']);
  });

  await t.test('flux : relayé octet pour octet, modèle relié substitué, champs inconnus retirés, trace avec jetons et coût', async () => {
    const { appels, fetchFn } = enregistreur(() => flux(morceaux));
    const reponse = await completer({ teamId: teamA.id }, corps, { env: envGemini, fetchFn, store });
    assert.equal(reponse.status, 200);
    assert.match(reponse.headers.get('content-type') ?? '', /text\/event-stream/);
    assert.equal(await reponse.text(), morceaux.join(''), 'flux relayé tel quel à Open WebUI');
    const envoye = JSON.parse(String(appels[0]!.init.body));
    assert.equal(appels[0]!.url, 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    assert.equal(entetes(appels[0]!.init).get('authorization'), 'Bearer AQ.gemini-essai-0123456789');
    assert.equal(envoye.model, 'gemini-3.8-flash', 'le modèle relié, pas « aumatly »');
    assert.deepEqual(envoye.stream_options, { include_usage: true });
    assert.equal(envoye.tools[0].function.name, 'chercher_documents', 'outils transmis tels quels');
    assert.equal(envoye.metadata, undefined, 'rien d’autre que les champs connus ne part au fournisseur');

    const run = await derniereExecution(teamA.id);
    assert.equal(run.status, 'succeeded');
    assert.equal(run.tokens, 1240);
    assert.equal(run.costCents, costCents({ provider: 'gemini', model: 'gemini-3.8-flash', inputTokens: 1200, outputTokens: 40 }));
    const [agent] = await database.select().from(schema.agents).where(eq(schema.agents.id, run.agentId));
    assert.equal(agent?.name, 'assistant');
    const [etape] = await database.select().from(schema.agentSteps).where(eq(schema.agentSteps.runId, run.id));
    assert.equal(etape?.type, 'llm_call');
    assert.equal(etape?.model, 'gemini:gemini-3.8-flash');
    assert.equal((etape?.input as { demande: string }).demande, 'Quels devis attendent une réponse ?');
    assert.deepEqual((etape?.input as { outilsOfferts: string[] }).outilsOfferts, ['chercher_documents']);
    assert.equal((etape?.output as { texte: string }).texte, 'Deux devis attendent.');
    assert.equal((await database.select().from(schema.agentRuns).where(eq(schema.agentRuns.teamId, teamB.id))).length, 0, 'rien au nom d’un autre espace');
  });

  await t.test('réponse complète (sans flux) et coût annoncé par OpenRouter', async () => {
    const env = { AUMATLY_ASSISTANT_FOURNISSEUR: 'openrouter', AUMATLY_ASSISTANT_MODELE: 'openai/gpt-5-mini', AUMATLY_ASSISTANT_CLE: 'sk-or-v1-essai0123456789' };
    const { appels, fetchFn } = enregistreur(() => json({
      choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: '1', type: 'function', function: { name: 'chiffres_espace', arguments: '{"espace":"devis"}' } }] }, finish_reason: 'tool_calls' }],
      usage: { prompt_tokens: 500, completion_tokens: 20, cost: 0.0123 },
    }));
    const reponse = await completer({ teamId: teamB.id }, { ...corps, stream: false }, { env, fetchFn, store });
    assert.equal((await reponse.json()).choices[0].finish_reason, 'tool_calls');
    const envoye = JSON.parse(String(appels[0]!.init.body));
    assert.deepEqual(envoye.usage, { include: true }, 'OpenRouter dit lui-même le coût');
    assert.equal(envoye.stream_options, undefined);
    const run = await derniereExecution(teamB.id);
    assert.equal(run.costCents, 2, '0,0123 $ arrondis au centime supérieur');
    assert.deepEqual((run.outcome as { outils: string[] }).outils, ['chiffres_espace']);
  });

  await t.test('fournisseur en erreur : message clair à la personne, exécution en échec', async () => {
    const { fetchFn } = enregistreur(() => json({ error: 'bad key' }, 401));
    const reponse = await completer({ teamId: teamA.id }, corps, { env: envGemini, fetchFn, store });
    assert.equal(reponse.status, 502);
    assert.match((await reponse.json()).error.message, /Gemini \(Google\) refuse la clé de l’assistant/);
    assert.equal((await derniereExecution(teamA.id)).status, 'failed');
    const local = enregistreur(() => { throw new Error('ECONNREFUSED'); });
    const horsLigne = await completer({ teamId: teamA.id }, corps, { env: { OLLAMA_MODEL: 'qwen3.5:9b-q4_K_M' }, fetchFn: local.fetchFn, store });
    assert.match((await horsLigne.json()).error.message, /ouvrez l’application Ollama/);
    const invalide = await completer({ teamId: teamA.id }, { messages: [] }, { env: envGemini, fetchFn: local.fetchFn, store });
    assert.equal(invalide.status, 400);
  });

  await t.test('la personne arrête la réponse : l’appel au fournisseur s’arrête aussi', async () => {
    let signalAmont: AbortSignal | undefined;
    const { fetchFn } = enregistreur((_url, init) => {
      signalAmont = init.signal ?? undefined;
      return flux(Array.from({ length: 50 }, (_, i) => `data: {"choices":[{"delta":{"content":"mot ${i} "}}]}\n\n`), 15);
    });
    const reponse = await completer({ teamId: teamA.id }, corps, { env: envGemini, fetchFn, store });
    const lecteur = reponse.body!.getReader();
    await lecteur.read();
    await lecteur.cancel();
    const run = await derniereExecution(teamA.id);
    assert.equal(signalAmont?.aborted, true);
    assert.equal((run.outcome as { interrompu: boolean }).interrompu, true);
  });

  await t.test('arrêt d’urgence et plafond du jour : refus clairs, sans appel au fournisseur', async () => {
    const { appels, fetchFn } = enregistreur(() => flux(morceaux));
    const arret = await completer({ teamId: teamA.id }, corps, { env: { ...envGemini, AGENTS_DISABLED: 'true' }, fetchFn, store });
    assert.equal(arret.status, 503);
    assert.match((await arret.json()).error.message, /arrêt d’urgence/);
    await database.update(schema.runtimeProfiles).set({ dailyCallCap: 0 }).where(eq(schema.runtimeProfiles.name, 'prudent'));
    const plafond = await completer({ teamId: teamA.id }, corps, { env: envGemini, fetchFn, store });
    assert.equal(plafond.status, 429);
    assert.match((await plafond.json()).error.message, /reprendra demain/);
    assert.equal(appels.length, 0);
  });
});
