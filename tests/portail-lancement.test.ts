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
import { FICHE_ASSISTANT, OPEN_WEBUI_VERSION, UV_VERSION, envOpenWebui, lancerPortail, urlApplication } from '../scripts/agents/portail.mjs';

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

// Portail unifié (docs/ARCHITECTURE_MIGRATION_AUMATLY.md) : actif seulement avec AUMATLY_PORTAIL_UNIFIE=1.
function mondeUnifie({ interfacePresente = true, baseExistante = true, unifie = true, marque = false, role = 'admin' as string | null, admins = 'Fondateur@Aumatly.fr, autre@aumatly.fr', assistantPret = 'ok' } = {}) {
  const m = monde({ uvSurLeMac: '/opt/homebrew/bin/uv' });
  mkdirSync(join(m.dossier, 'venv', 'bin'), { recursive: true });
  writeFileSync(join(m.dossier, 'venv', 'bin', 'open-webui'), '#!/bin/sh\n');
  writeFileSync(join(m.dossier, 'installation.json'), JSON.stringify({ version: OPEN_WEBUI_VERSION }));
  mkdirSync(join(m.dossier, 'donnees'), { recursive: true });
  if (baseExistante) writeFileSync(join(m.dossier, 'donnees', 'webui.db'), '');
  if (marque) writeFileSync(join(m.dossier, 'donnees', 'aumatly-portail-unifie.json'), '{}');
  const interfaceAumatly = join(m.outils, 'open-webui-aumatly', 'build');
  if (interfacePresente) { mkdirSync(interfaceAumatly, { recursive: true }); writeFileSync(join(interfaceAumatly, 'index.html'), '<!doctype html>'); }
  m.options.env = { ...m.options.env, ADMIN_EMAILS: admins, ...(unifie ? { AUMATLY_PORTAIL_UNIFIE: '1' } : {}) };
  const ouverts = new Set<number>([4320]);
  m.options.lancer = (nom: string, commande: string, args: string[], opts: { env: Record<string, string | undefined>; cwd?: string }) => {
    m.lances.push({ nom, commande, args, env: opts.env, cwd: opts.cwd });
    if (nom === 'open-webui') ouverts.add(Number(args.at(-1)));
    if (nom === 'porte') ouverts.add(Number(opts.env.AUMATLY_PORTAIL_WEB_PORT));
    return { on: () => {} };
  };
  m.options.portOuvert = async (port: number) => ouverts.has(port);
  m.options.repond = async (url: string) => [...ouverts].some((port) => url.endsWith(`:${port}/health`));
  const executes: string[][] = [];
  m.options.executer = async (commande: string, args: string[]) => {
    executes.push([commande, ...args]);
    return { code: 0, sortie: 'fait /o/webui.db.avant-portail-20261128' };
  };
  const connexions: { url: string; email: string; porteDejaLancee: boolean }[] = [];
  const assistants: { url: string; email: string; porteDejaLancee: boolean }[] = [];
  Object.assign(m.options, {
    connecterFondateur: async (url: string, email: string) => {
      connexions.push({ url, email, porteDejaLancee: m.lances.some((l) => l.nom === 'porte') });
      return role;
    },
    preparerAssistant: async (url: string, email: string) => {
      assistants.push({ url, email, porteDejaLancee: m.lances.some((l) => l.nom === 'porte') });
      return assistantPret;
    },
  });
  return { ...m, interfaceAumatly, executes, connexions, assistants };
}

test('portail unifié : Open WebUI derrière la porte, comptes d’Aumatly, interface Aumatly, fondateur administrateur', async () => {
  const m = mondeUnifie();
  const resultat = await lancerPortail(m.options);
  assert.equal(resultat.adresse, 'http://localhost:8080', 'même adresse qu’avant : le raccourci « Aumatly AI » ne change pas');
  assert.deepEqual(m.lances.map((l) => l.nom), ['open-webui', 'porte']);
  const owui = m.lances.find((l) => l.nom === 'open-webui')!;
  assert.deepEqual(owui.args, ['serve', '--host', '127.0.0.1', '--port', '8081'], 'port interne, cet ordinateur seulement');
  assert.equal(owui.env.WEBUI_AUTH, 'True');
  assert.equal(owui.env.WEBUI_AUTH_TRUSTED_EMAIL_HEADER, 'x-aumatly-email');
  assert.equal(owui.env.ENABLE_LOGIN_FORM, 'False', 'pas de second mot de passe');
  assert.equal(owui.env.ENABLE_SIGNUP, 'False');
  assert.equal(owui.env.DEFAULT_USER_ROLE, 'user', 'un prestataire n’est jamais administrateur');
  assert.equal(owui.env.FRONTEND_BUILD_DIR, m.interfaceAumatly);
  assert.equal(owui.env.WEBUI_NAME, 'Aumatly');
  assert.equal(owui.env.USER_PERMISSIONS_WORKSPACE_MODELS_ACCESS, 'False');
  assert.equal(owui.env.USER_PERMISSIONS_FEATURES_API_KEYS, 'False');
  assert.equal(owui.env.ENABLE_CHANNELS, 'False');
  assert.equal(
    owui.env.OPENAI_API_BASE_URLS,
    'http://127.0.0.1:4320/v1;http://127.0.0.1:4141/v1;http://127.0.0.1:8080/api/aumatly/v1/ia/v1',
    'agents et routeur inchangés, puis la passerelle de l’assistant par la porte d’entrée',
  );
  const cles = owui.env.OPENAI_API_KEYS!.split(';');
  assert.equal(cles.length, 3);
  assert.equal(cles[2], 'aumatly', 'aucun secret pour la passerelle : la session de la personne suffit');
  const configs = JSON.parse(owui.env.OPENAI_API_CONFIGS!) as Record<string, { enable: boolean; auth_type: string; forward_cookies: boolean }>;
  assert.deepEqual(configs, { 2: { enable: true, auth_type: 'none', forward_cookies: true } }, 'témoins de la personne transmis, sans clé');
  assert.equal(owui.env.DEFAULT_MODELS, 'aumatly', 'l’assistant converse par sa passerelle');
  assert.equal(owui.env.ENABLE_TITLE_GENERATION, 'False', 'pas d’échange payé pour des titres invisibles');
  assert.deepEqual(m.assistants, [{ url: 'http://127.0.0.1:8081', email: 'fondateur@aumatly.fr', porteDejaLancee: false }], 'modèle de l’assistant ouvert à tous avant d’ouvrir la porte');
  const outils = JSON.parse(owui.env.TOOL_SERVER_CONNECTIONS!) as { type: string; url: string; path: string; auth_type: string; key: string; forward_cookies: boolean; info: { id: string }; config: { enable: boolean; access_grants: unknown[] } }[];
  assert.equal(outils.length, 1, 'un seul serveur d’outils : celui d’Aumatly');
  assert.deepEqual(
    [outils[0]!.type, outils[0]!.url, outils[0]!.path, outils[0]!.auth_type, outils[0]!.key, outils[0]!.forward_cookies, outils[0]!.info.id, outils[0]!.config.enable],
    ['openapi', 'http://127.0.0.1:8080/api/aumatly/v1/outils', 'openapi.json', 'none', '', true, 'aumatly', true],
    'par la porte d’entrée, avec les témoins de la personne, sans clé ni secret',
  );
  assert.deepEqual(outils[0]!.config.access_grants, [{ principal_type: 'user', principal_id: '*', permission: 'read' }], 'ouverts à chaque compte');
  assert.equal(owui.env.GOOGLE_CLIENT_SECRET, undefined, 'toujours aucun secret du produit');
  const porte = m.lances.find((l) => l.nom === 'porte')!;
  assert.match(porte.args[0]!, /scripts\/portail\/entree\.mjs$/);
  assert.equal(porte.env.AUMATLY_OPENWEBUI_URL, 'http://127.0.0.1:8081');
  assert.equal(porte.env.AUMATLY_NEXT_URL, 'http://127.0.0.1:3000');
  assert.equal(porte.env.GOOGLE_CLIENT_SECRET, undefined);
  assert.equal(m.executes.length, 1);
  assert.deepEqual(m.executes[0]!.slice(-2), ['--vers', 'fondateur@aumatly.fr'], 'l’administrateur d’Open WebUI prend l’adresse du fondateur');
  assert.ok(existsSync(join(m.dossier, 'donnees', 'aumatly-portail-unifie.json')), 'retour arrière possible : marque posée');
  assert.deepEqual(m.connexions, [{ url: 'http://127.0.0.1:8081', email: 'fondateur@aumatly.fr', porteDejaLancee: false }], 'le fondateur ouvre sa session avant que la porte n’accepte qui que ce soit');
  assert.ok(m.lignes.some((ligne) => /Portail Aumatly prêt : http:\/\/localhost:8080/.test(ligne)), m.lignes.join('\n'));
});

test('portail unifié : si le modèle de l’assistant ne peut être ouvert à tous, c’est dit, et la porte s’ouvre quand même', async () => {
  const m = mondeUnifie({ assistantPret: 'réponse 500' });
  assert.equal((await lancerPortail(m.options)).adresse, 'http://localhost:8080');
  assert.ok(m.lignes.some((ligne) => /modèle de l’assistant non ouvert à tous \(réponse 500\)/.test(ligne)), m.lignes.join('\n'));
});

test('fiche du modèle de l’assistant : lecture ouverte à tous, outils d’Aumatly, sans modèle de base', () => {
  assert.equal(FICHE_ASSISTANT.id, 'aumatly');
  assert.equal(FICHE_ASSISTANT.base_model_id, null, 'la fiche habille le modèle de la passerelle, sans en créer un autre');
  assert.deepEqual(FICHE_ASSISTANT.meta.toolIds, ['server:aumatly']);
  assert.deepEqual(FICHE_ASSISTANT.access_grants, [{ principal_type: 'user', principal_id: '*', permission: 'read' }]);
  assert.deepEqual(FICHE_ASSISTANT.meta.capabilities, { builtin_tools: false }, 'sans les outils intégrés d’Open WebUI');
  assert.equal(FICHE_ASSISTANT.params.function_calling, 'native');
  for (const consigne of ['{{CURRENT_DATE}}', 'ne devine jamais un montant', 'ne les recalcule pas', 'ne fait foi que signé', 'rien envoyer, modifier ni supprimer']) {
    assert.ok(FICHE_ASSISTANT.params.system.includes(consigne), consigne);
  }
});

test('portail unifié sans interface compilée : interface d’origine, avec le compte Aumatly, et c’est dit', async () => {
  const m = mondeUnifie({ interfacePresente: false });
  assert.equal((await lancerPortail(m.options)).adresse, 'http://localhost:8080');
  assert.equal(m.lances.find((l) => l.nom === 'open-webui')!.env.FRONTEND_BUILD_DIR, undefined);
  assert.ok(m.lignes.some((ligne) => /interface Aumatly absente/.test(ligne)), m.lignes.join('\n'));
});

test('retour au portail sans compte : l’administrateur reprend admin@localhost, rien d’autre ne change', async () => {
  const m = mondeUnifie({ unifie: false, marque: true });
  assert.equal((await lancerPortail(m.options)).adresse, 'http://localhost:8080');
  assert.deepEqual(m.executes.map((commande) => commande.slice(-2)), [['--retour', 'fondateur@aumatly.fr']]);
  const owui = m.lances.find((l) => l.nom === 'open-webui')!;
  assert.deepEqual(owui.args.slice(-1), ['8080']);
  assert.equal(owui.env.WEBUI_AUTH, 'False');
  assert.ok(!m.lances.some((l) => l.nom === 'porte'));
  assert.ok(!existsSync(join(m.dossier, 'donnees', 'aumatly-portail-unifie.json')), 'marque retirée');
});

test('portail dev d’avant, jamais passé en unifié : aucune écriture dans la base d’Open WebUI', async () => {
  const m = mondeUnifie({ unifie: false, marque: false });
  await lancerPortail(m.options);
  assert.deepEqual(m.executes, []);
});

test('portail unifié sans ADMIN_EMAILS : rien ne démarre, pour qu’aucun prestataire ne devienne administrateur', async () => {
  const m = mondeUnifie({ admins: '' });
  assert.equal((await lancerPortail(m.options)).adresse, null);
  assert.deepEqual(m.lances.map((l) => l.nom), []);
  assert.ok(m.lignes.some((ligne) => /ADMIN_EMAILS est vide/.test(ligne)), m.lignes.join('\n'));
});

test('portail unifié : si le fondateur n’est pas administrateur d’Open WebUI, la porte reste fermée', async () => {
  for (const role of ['user', null]) {
    const m = mondeUnifie({ role });
    assert.equal((await lancerPortail(m.options)).adresse, null);
    assert.ok(!m.lances.some((l) => l.nom === 'porte'), `rôle ${role} : pas de porte`);
    assert.ok(m.lignes.some((ligne) => /La porte reste fermée/.test(ligne)), m.lignes.join('\n'));
  }
});

test('portail unifié : la porte joint Next.js sur le port de BASE_URL quand Aumatly tourne sur ce Mac', () => {
  assert.equal(urlApplication({}), 'http://127.0.0.1:3000');
  assert.equal(urlApplication({ BASE_URL: 'http://localhost:3005' }), 'http://127.0.0.1:3005');
  assert.equal(urlApplication({ BASE_URL: 'https://app.aumatly.fr' }), 'http://127.0.0.1:3000', 'adresse publique : Next.js reste sur ce Mac, port par défaut');
  assert.equal(urlApplication({ BASE_URL: 'http://localhost:3005', AUMATLY_NEXT_URL: 'http://10.0.0.2:4000/' }), 'http://10.0.0.2:4000');
});
