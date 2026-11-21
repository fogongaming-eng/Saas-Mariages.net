/**
 * Portail dev au lancement d'Aumatly : la passerelle des agents, puis Open WebUI installé une fois dans le dossier des
 * outils (uv vérifié par son empreinte, Python 3.12 géré par uv) et lancé sur cet ordinateur seulement. Ici, les
 * commandes, téléchargements et processus sont simulés ; les fichiers sont réels, dans un dossier temporaire.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OPEN_WEBUI_VERSION, UV_VERSION, envOpenWebui, lancerPortail } from '../scripts/agents/portail.mjs';

const GIB = 2 ** 30;

function monde({ plateforme = 'darwin', arch = 'arm64', uvSurLeMac = null as string | null, placeLibre = 40 * GIB, empreinteFausse = false, portsOccupes = [] as number[] } = {}) {
  const outils = mkdtempSync(join(tmpdir(), 'outils-'));
  const dossier = join(outils, 'open-webui');
  const commandes: { commande: string; args: string[]; env?: Record<string, string | undefined> }[] = [];
  const lances: { nom: string; commande: string; args: string[]; env: Record<string, string | undefined>; cwd?: string }[] = [];
  const telechargements: string[] = [];
  const lignes: string[] = [];
  const archive = Buffer.from('archive uv');
  const empreinte = createHash('sha256').update(empreinteFausse ? 'autre chose' : archive).digest('hex');
  const ouverts = new Set<number>(portsOccupes);
  const options = {
    env: { HOME: '/Users/axel', PATH: '/usr/bin:/bin', GOOGLE_CLIENT_SECRET: 'secret-du-produit', AUMATLY_ROUTEUR_TOKEN: 'jeton-routeur' } as Record<string, string | undefined>,
    say: (ligne: string) => lignes.push(ligne),
    journaux: join(outils, 'journaux'),
    outils, plateforme, arch,
    jeton: 'jeton-du-portail-0123456789abcdef0123456789abcdef',
    trouverUv: () => uvSurLeMac,
    placeLibre: () => placeLibre,
    telecharger: async (url: string) => {
      telechargements.push(url);
      return url.endsWith('.sha256') ? Buffer.from(`${empreinte}  uv-aarch64-apple-darwin.tar.gz\n`) : archive;
    },
    executer: async (commande: string, args: string[], opts: { env?: Record<string, string | undefined> } = {}) => {
      commandes.push({ commande, args, env: opts.env });
      if (commande === 'tar') { mkdirSync(join(outils, 'uv'), { recursive: true }); writeFileSync(join(outils, 'uv', 'uv'), '#!/bin/sh\n'); }
      if (args[0] === 'pip' && args[1] === 'install') { mkdirSync(join(dossier, 'venv', 'bin'), { recursive: true }); writeFileSync(join(dossier, 'venv', 'bin', 'open-webui'), '#!/bin/sh\n'); }
      return { code: 0, sortie: '' };
    },
    lancer: (nom: string, commande: string, args: string[], opts: { env: Record<string, string | undefined>; cwd?: string }) => {
      lances.push({ nom, commande, args, env: opts.env, cwd: opts.cwd });
      if (nom === 'passerelle') ouverts.add(4320);
      if (nom === 'open-webui') ouverts.add(8080);
      return { on: () => {} };
    },
    portOuvert: async (port: number) => ouverts.has(port),
    repond: async (url: string) => url.endsWith(':8080/health') && lances.some((l) => l.nom === 'open-webui'),
    attendre: async () => {},
  };
  return { options, outils, dossier, commandes, lances, telechargements, lignes };
}

test('première fois : uv vérifié par son empreinte, Python 3.12 et Open WebUI dans le dossier des outils, puis portail et passerelle sur cet ordinateur', async () => {
  const m = monde();
  const resultat = await lancerPortail(m.options);
  assert.deepEqual(m.telechargements, [
    `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-aarch64-apple-darwin.tar.gz`,
    `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-aarch64-apple-darwin.tar.gz.sha256`,
  ]);
  const uv = join(m.outils, 'uv', 'uv');
  const venv = m.commandes.find((c) => c.args[0] === 'venv')!;
  assert.equal(venv.commande, uv);
  assert.deepEqual(venv.args, ['venv', join(m.dossier, 'venv'), '--python', '3.12']);
  assert.equal(venv.env!.UV_PYTHON_INSTALL_DIR, join(m.dossier, 'python'), 'Python géré par uv, rangé avec le portail');
  const installation = m.commandes.find((c) => c.args[0] === 'pip')!;
  assert.deepEqual(installation.args, ['pip', 'install', '--python', join(m.dossier, 'venv', 'bin', 'python'), `open-webui==${OPEN_WEBUI_VERSION}`]);
  assert.equal(installation.env!.UV_CACHE_DIR, join(m.dossier, 'cache'));
  assert.ok(existsSync(join(m.dossier, 'installation.json')), 'version installée notée');

  assert.deepEqual(m.lances.map((l) => l.nom), ['passerelle', 'open-webui'], 'la passerelle d’abord : Open WebUI lit ses modèles au démarrage');
  const portail = m.lances.find((l) => l.nom === 'open-webui')!;
  assert.equal(portail.commande, join(m.dossier, 'venv', 'bin', 'open-webui'));
  assert.deepEqual(portail.args, ['serve', '--host', '127.0.0.1', '--port', '8080']);
  assert.equal(portail.cwd, join(m.dossier, 'donnees'), 'clé de session d’Open WebUI rangée avec ses données');
  assert.equal(portail.env.OPENAI_API_BASE_URLS, 'http://127.0.0.1:4320/v1;http://127.0.0.1:4141/v1');
  assert.equal(portail.env.OPENAI_API_KEYS, `${m.options.jeton};jeton-routeur`);
  assert.equal(portail.env.GOOGLE_CLIENT_SECRET, undefined, 'aucun secret du produit transmis au portail');
  const passerelle = m.lances.find((l) => l.nom === 'passerelle')!;
  assert.equal(passerelle.env.GOOGLE_CLIENT_SECRET, undefined);
  assert.equal(resultat.adresse, 'http://localhost:8080');
  assert.ok(m.lignes.some((ligne) => /Portail dev prêt : http:\/\/localhost:8080/.test(ligne)), m.lignes.join('\n'));
});

test('empreinte de uv fausse : rien n’est installé, et la raison est dite', async () => {
  const m = monde({ empreinteFausse: true });
  const resultat = await lancerPortail(m.options);
  assert.equal(resultat.adresse, null);
  assert.deepEqual(m.commandes, [], 'archive ni décompressée ni utilisée');
  assert.ok(m.lignes.some((ligne) => /empreinte/i.test(ligne)), m.lignes.join('\n'));
});

test('uv déjà sur le Mac et Open WebUI à jour : rien à télécharger ni à installer', async () => {
  const m = monde({ uvSurLeMac: '/opt/homebrew/bin/uv' });
  mkdirSync(join(m.dossier, 'venv', 'bin'), { recursive: true });
  writeFileSync(join(m.dossier, 'venv', 'bin', 'open-webui'), '#!/bin/sh\n');
  writeFileSync(join(m.dossier, 'installation.json'), JSON.stringify({ version: OPEN_WEBUI_VERSION }));
  await lancerPortail(m.options);
  assert.deepEqual(m.telechargements, []);
  assert.deepEqual(m.commandes, []);
  assert.deepEqual(m.lances.map((l) => l.nom), ['passerelle', 'open-webui']);
});

test('nouvelle version d’Open WebUI dans Aumatly : mise à jour sur place, sans refaire Python', async () => {
  const m = monde({ uvSurLeMac: '/opt/homebrew/bin/uv' });
  mkdirSync(join(m.dossier, 'venv', 'bin'), { recursive: true });
  writeFileSync(join(m.dossier, 'venv', 'bin', 'open-webui'), '#!/bin/sh\n');
  writeFileSync(join(m.dossier, 'venv', 'bin', 'python'), '#!/bin/sh\n');
  writeFileSync(join(m.dossier, 'installation.json'), JSON.stringify({ version: '0.12.5' }));
  await lancerPortail(m.options);
  assert.deepEqual(m.commandes.map((c) => [c.commande, c.args[0]]), [['/opt/homebrew/bin/uv', 'pip']]);
});

test('le port du portail est pris par autre chose : dit clairement, Open WebUI n’est pas lancé', async () => {
  const m = monde({ uvSurLeMac: '/opt/homebrew/bin/uv', portsOccupes: [8080] });
  mkdirSync(join(m.dossier, 'venv', 'bin'), { recursive: true });
  writeFileSync(join(m.dossier, 'venv', 'bin', 'open-webui'), '#!/bin/sh\n');
  writeFileSync(join(m.dossier, 'installation.json'), JSON.stringify({ version: OPEN_WEBUI_VERSION }));
  const resultat = await lancerPortail(m.options);
  assert.equal(resultat.adresse, null);
  assert.ok(!m.lances.some((l) => l.nom === 'open-webui'));
  assert.ok(m.lignes.some((ligne) => /8080.*occupé.*AUMATLY_PORTAIL_WEB_PORT/.test(ligne)), m.lignes.join('\n'));
});

test('place disque insuffisante ou Windows : pas d’installation, la raison est dite', async () => {
  const petit = monde({ placeLibre: 2 * GIB });
  assert.equal((await lancerPortail(petit.options)).adresse, null);
  assert.deepEqual(petit.commandes, []);
  assert.ok(petit.lignes.some((ligne) => /place/i.test(ligne)), petit.lignes.join('\n'));
  const windows = monde({ plateforme: 'win32' });
  assert.equal((await lancerPortail(windows.options)).adresse, null);
  assert.deepEqual(windows.lances, []);
  assert.ok(windows.lignes.some((ligne) => /Windows/.test(ligne)));
});

test('réglages d’Open WebUI : sans compte, agents et modèles directs, rien qui sorte de l’ordinateur', () => {
  const env = envOpenWebui({ dossier: '/o/open-webui', jeton: 'j', jetonRouteur: null, parent: { HOME: '/Users/axel', PATH: '/bin', OPENAI_API_KEY: 'sk-du-fondateur' } });
  assert.equal(env.DATA_DIR, '/o/open-webui/donnees');
  assert.equal(env.WEBUI_AUTH, 'False', 'un seul utilisateur, sur ce Mac : pas de compte à créer');
  assert.equal(env.ENABLE_PERSISTENT_CONFIG, 'False', 'les réglages viennent du lanceur à chaque démarrage');
  assert.equal(env.ENABLE_OLLAMA_API, 'False', 'le modèle de ce Mac passe par le routeur, un à la fois avec les agents');
  assert.equal(env.OPENAI_API_KEYS, 'j;aumatly', 'routeur sans jeton : valeur sans effet');
  assert.equal(env.DEFAULT_MODELS, 'decisionnaire');
  assert.equal(env.TASK_MODEL_EXTERNAL, 'decisionnaire', 'titres des discussions faits par la passerelle, sans IA');
  assert.equal(env.ENABLE_FORWARD_USER_INFO_HEADERS, 'True', 'la passerelle reconnaît chaque discussion');
  assert.equal(env.BYPASS_EMBEDDING_AND_RETRIEVAL, 'True', 'fichiers joints passés entiers aux agents');
  assert.equal(env.RAG_SYSTEM_CONTEXT, 'True');
  for (const cle of ['ENABLE_WEB_SEARCH', 'ENABLE_COMMUNITY_SHARING', 'ENABLE_VERSION_UPDATE_CHECK', 'ENABLE_FOLLOW_UP_GENERATION', 'ENABLE_TAGS_GENERATION', 'ENABLE_EVALUATION_ARENA_MODELS']) {
    assert.equal(env[cle], 'False', cle);
  }
  assert.equal(env.OPENAI_API_KEY, undefined, 'la clé OpenAI de l’ordinateur n’est jamais reprise');
  // Suggestions de l'accueil : des demandes réelles au Décisionnaire, pas les exemples génériques d'Open WebUI.
  const suggestions = JSON.parse(env.DEFAULT_PROMPT_SUGGESTIONS!);
  assert.equal(suggestions.length, 3);
  for (const suggestion of suggestions) {
    assert.equal(suggestion.title.length, 2);
    assert.match(suggestion.content, /équipe|Aumatly/);
  }
  assert.equal(env.HOME, '/Users/axel');
});
