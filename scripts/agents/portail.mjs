// Portail dev d'Aumatly au lancement : la passerelle des agents (scripts/agents/passerelle.mjs), puis Open WebUI, le
// portail de discussion (comme ChatGPT), installé une fois dans le dossier des outils et lancé sur cet ordinateur
// seulement. Décision du fondateur (21 nov. 2026) : lui seul, sur ce Mac ; le Décisionnaire répond par défaut, chaque
// agent et l'« Équipe » sont choisis comme des modèles ; les accélérateurs gratuits restent facultatifs.
// Rien ici ne bloque Aumatly : ce qui manque est dit en clair.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, createWriteStream, existsSync, mkdirSync, readFileSync, statfsSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT_PASSERELLE, jetonPortail } from './passerelle.mjs';
import { ENTETE_EMAIL, ENTETE_NOM, PORT_ENTREE, PORT_OPENWEBUI } from '../portail/entree.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
/** Versions vérifiées avec Aumatly : Open WebUI 0.13.4 (17 nov. 2026, Python 3.11 ou 3.12) et uv 0.13.9. */
export const OPEN_WEBUI_VERSION = '0.13.4';
export const UV_VERSION = '0.13.9';
const GIB = 2 ** 30;
/** Place à garder libre pour installer Open WebUI et ses dépendances (environ 2 Go) sans remplir le disque. */
const PLACE_MINIMALE = 6 * GIB;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Variables d'environnement transmises aux programmes du portail : jamais les secrets du produit (.env). */
const ENV_DE_BASE = ['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TMPDIR'];
function envDeBase(parent) {
  return Object.fromEntries(ENV_DE_BASE.filter((cle) => parent[cle] !== undefined).map((cle) => [cle, parent[cle]]));
}

/**
 * Portail unifié (docs/ARCHITECTURE_MIGRATION_AUMATLY.md) : OpenWebUI devient l'interface d'Aumatly, derrière une porte
 * d'entrée qui donne une seule adresse et un seul compte. Actif seulement avec AUMATLY_PORTAIL_UNIFIE=1 dans .env ;
 * sans cette ligne, le portail dev reste exactement celui d'avant (retour arrière : retirer la ligne et relancer).
 */
/** @param {Record<string, string | undefined>} [env] */
export function portailUnifie(env = process.env) {
  return String(env.AUMATLY_PORTAIL_UNIFIE ?? '').trim() === '1';
}

/** Interface Aumatly compilée (fork d'OpenWebUI) : AUMATLY_INTERFACE_DIR, sinon <outils>/open-webui-aumatly/build. */
export function dossierInterface(env, outils) {
  return env.AUMATLY_INTERFACE_DIR?.trim() || join(outils, 'open-webui-aumatly', 'build');
}

/**
 * Où la porte d'entrée joint l'application Next.js : AUMATLY_NEXT_URL, sinon le port de BASE_URL quand Aumatly tourne
 * sur cet ordinateur (« Démarrer Aumatly » lance Next.js sur ce port), sinon 3000.
 * @param {Record<string, string | undefined>} [env]
 */
export function urlApplication(env = process.env) {
  if (env.AUMATLY_NEXT_URL?.trim()) return env.AUMATLY_NEXT_URL.trim().replace(/\/$/, '');
  try {
    const base = new URL(env.BASE_URL || 'http://localhost:3000');
    if (['localhost', '127.0.0.1'].includes(base.hostname)) return `http://127.0.0.1:${base.port || (base.protocol === 'https:' ? 443 : 80)}`;
  } catch { /* adresse invalide : valeur par défaut */ }
  return 'http://127.0.0.1:3000';
}

/** Première adresse de ADMIN_EMAILS : le fondateur, administrateur d'OpenWebUI et seul à voir l'équipe d'agents. */
/** @param {Record<string, string | undefined>} [env] */
export function emailFondateur(env = process.env) {
  return String(env.ADMIN_EMAILS ?? '').split(',').map((adresse) => adresse.trim().toLowerCase()).find((adresse) => adresse.includes('@')) ?? null;
}

/**
 * Réglages ajoutés à OpenWebUI en portail unifié. Comptes : ceux d'Aumatly, par l'en-tête de confiance posé par la
 * porte d'entrée (aucun formulaire ni inscription propre à OpenWebUI). Les prestataires ont le rôle `user` : ni espace
 * de travail, ni clés d'API, ni sous-agents, ni partage public ; aucun modèle n'est public, donc la passerelle des
 * agents reste au fondateur. Canaux, agenda, automatisations et applications d'OpenWebUI sont coupés : Aumatly a
 * les siens.
 * @param {{ portEntree?: number, interfaceAumatly?: string | null }} [input]
 */
export function envPortailUnifie({ portEntree = PORT_ENTREE, interfaceAumatly = null, openai = null } = {}) {
  const adresse = `http://localhost:${portEntree}`;
  const refuse = (cles) => Object.fromEntries(cles.map((cle) => [cle, 'False']));
  // Passerelle de l'assistant (décision du fondateur du 13 déc. 2026) : une connexion compatible OpenAI de plus, vers
  // Aumatly par la porte d'entrée, avec les témoins de la personne (sa session décide de l'espace) et sans clé ; chaque
  // échange y passe sous runAgent (trace, plafonds, arrêt d'urgence). Les connexions d'avant (agents, routeur) restent.
  const urls = [...String(openai?.OPENAI_API_BASE_URLS ?? '').split(';').filter(Boolean), `http://127.0.0.1:${portEntree}/api/aumatly/v1/ia/v1`];
  const cles = String(openai?.OPENAI_API_KEYS ?? '').split(';').slice(0, urls.length - 1);
  while (cles.length < urls.length - 1) cles.push('aumatly');
  cles.push('aumatly');
  return {
    WEBUI_NAME: 'Aumatly',
    WEBUI_URL: adresse,
    CORS_ALLOW_ORIGIN: adresse,
    WEBUI_AUTH: 'True',
    // Les noms d'en-têtes HTTP ne tiennent pas compte de la casse : ce sont ceux que pose la porte d'entrée.
    WEBUI_AUTH_TRUSTED_EMAIL_HEADER: ENTETE_EMAIL,
    WEBUI_AUTH_TRUSTED_NAME_HEADER: ENTETE_NOM,
    ENABLE_SIGNUP: 'False',
    ENABLE_LOGIN_FORM: 'False',
    DEFAULT_USER_ROLE: 'user',
    ...refuse(['ENABLE_CHANNELS', 'ENABLE_CALENDAR', 'ENABLE_AUTOMATIONS', 'ENABLE_APPS', 'ENABLE_USER_WEBHOOKS', 'ENABLE_ADMIN_EXPORT']),
    ...refuse([
      'USER_PERMISSIONS_WORKSPACE_MODELS_ACCESS', 'USER_PERMISSIONS_WORKSPACE_KNOWLEDGE_ACCESS', 'USER_PERMISSIONS_WORKSPACE_PROMPTS_ACCESS',
      'USER_PERMISSIONS_WORKSPACE_TOOLS_ACCESS', 'USER_PERMISSIONS_WORKSPACE_SKILLS_ACCESS',
      'USER_PERMISSIONS_FEATURES_API_KEYS', 'USER_PERMISSIONS_FEATURES_SUBAGENTS', 'USER_PERMISSIONS_FEATURES_USER_WEBHOOKS',
      'USER_PERMISSIONS_FEATURES_CODE_INTERPRETER', 'USER_PERMISSIONS_FEATURES_WEB_SEARCH', 'USER_PERMISSIONS_FEATURES_IMAGE_GENERATION',
      'USER_PERMISSIONS_FEATURES_VIDEO_GENERATION', 'USER_PERMISSIONS_FEATURES_CHANNELS', 'USER_PERMISSIONS_FEATURES_AUTOMATIONS',
      'USER_PERMISSIONS_FEATURES_CALENDAR', 'USER_PERMISSIONS_CHAT_SHARE', 'USER_PERMISSIONS_CHAT_ALLOW_PUBLIC_SHARING',
      'USER_PERMISSIONS_CHAT_ALLOW_OPEN_SHARING', 'USER_PERMISSIONS_WORKSPACE_MODELS_ALLOW_PUBLIC_SHARING',
    ]),
    BYPASS_MODEL_ACCESS_CONTROL: 'False',
    OPENAI_API_BASE_URLS: urls.join(';'),
    OPENAI_API_KEYS: cles.join(';'),
    OPENAI_API_CONFIGS: JSON.stringify({ [String(urls.length - 1)]: { enable: true, auth_type: 'none', forward_cookies: true } }),
    DEFAULT_MODELS: 'aumatly',
    // Titres des discussions : invisibles dans Aumatly ; sans le modèle des agents, chacun coûterait un échange.
    ENABLE_TITLE_GENERATION: 'False',
    // Outils métier de l'assistant (décision du fondateur, 13 déc. 2026 : serveur d'outils OpenAPI, sans dépendance).
    // Open WebUI les appelle depuis son serveur, par la porte d'entrée, en transmettant les témoins de la personne :
    // Aumatly reconnaît sa session et ne répond qu'avec les données de son espace. Lecture seule, ouverts à tous.
    TOOL_SERVER_CONNECTIONS: JSON.stringify([{
      type: 'openapi',
      url: `http://127.0.0.1:${portEntree}/api/aumatly/v1/outils`,
      path: 'openapi.json',
      spec_type: 'url',
      auth_type: 'none',
      key: '',
      forward_cookies: true,
      info: { id: 'aumatly', name: 'Aumatly', description: 'Outils métier d’Aumatly : bibliothèque, devis, relations, chiffres (lecture seule).' },
      config: { enable: true, access_grants: [{ principal_type: 'user', principal_id: '*', permission: 'read' }] },
    }]),
    ...(interfaceAumatly ? { FRONTEND_BUILD_DIR: interfaceAumatly } : {}),
  };
}

/** Dossier des outils d'Aumatly (le même que pour Temporal) : AUMATLY_OUTILS_DIR, ~/Claude/outils ou ~/.aumatly/outils. */
export function dossierOutils(env = process.env, home = homedir()) {
  return env.AUMATLY_OUTILS_DIR || (existsSync(join(home, 'Claude')) ? join(home, 'Claude', 'outils') : join(home, '.aumatly', 'outils'));
}

/**
 * Réglages d'Open WebUI pour Aumatly : sans compte (un seul utilisateur, sur ce Mac), réglages relus à chaque lancement,
 * deux connexions compatibles OpenAI (la passerelle des agents, puis le routeur de modèles : accélérateurs gratuits si
 * une clé est là, sinon le modèle de ce Mac), rien qui sorte de l'ordinateur (ni recherche web, ni partage, ni
 * vérification de version), fichiers joints passés entiers aux agents.
 * @param {{ dossier: string, jeton: string, jetonRouteur?: string | null, parent?: Record<string, string | undefined>, portPasserelle?: number, portRouteur?: number }} input
 * @returns {Record<string, string | undefined>}
 */
export function envOpenWebui({ dossier, jeton, jetonRouteur = null, parent = process.env, portPasserelle = PORT_PASSERELLE, portRouteur = 4141 }) {
  return {
    ...envDeBase(parent),
    DATA_DIR: join(dossier, 'donnees'),
    WEBUI_NAME: 'Aumatly — portail dev',
    WEBUI_AUTH: 'False',
    ENABLE_PERSISTENT_CONFIG: 'False',
    ENABLE_OLLAMA_API: 'False',
    ENABLE_OPENAI_API: 'True',
    OPENAI_API_BASE_URLS: `http://127.0.0.1:${portPasserelle}/v1;http://127.0.0.1:${portRouteur}/v1`,
    // Sans jeton, le routeur accepte toute requête de cet ordinateur : la seconde valeur est alors sans effet.
    OPENAI_API_KEYS: `${jeton};${jetonRouteur || 'aumatly'}`,
    DEFAULT_MODELS: 'decisionnaire',
    // Accueil : de vraies demandes au Décisionnaire (un clic crée la tâche), pas les exemples génériques d'Open WebUI.
    DEFAULT_PROMPT_SUGGESTIONS: JSON.stringify([
      { title: ['Fais le point', 'sur l’avancement d’Aumatly'], content: 'Fais le point sur l’avancement d’Aumatly : ce qui est fini, en cours et bloqué, et ce que tu proposes ensuite.' },
      { title: ['Propose les priorités', 'de la semaine'], content: 'Propose les trois priorités de la semaine pour l’équipe, avec qui s’en charge et pourquoi.' },
      { title: ['Prêt à vendre ?', 'ce qui manque encore'], content: 'Fais vérifier par l’équipe qu’Aumatly est prêt à être vendu : tests, sécurité, pages principales. Donne la liste de ce qui manque.' },
    ]),
    // Titres des discussions : la passerelle les tire du premier message, sans IA ni tâche pour un agent.
    TASK_MODEL_EXTERNAL: 'decisionnaire',
    ENABLE_TITLE_GENERATION: 'True',
    ENABLE_TAGS_GENERATION: 'False',
    ENABLE_FOLLOW_UP_GENERATION: 'False',
    ENABLE_AUTOCOMPLETE_GENERATION: 'False',
    ENABLE_RETRIEVAL_QUERY_GENERATION: 'False',
    ENABLE_SEARCH_QUERY_GENERATION: 'False',
    // Chaque discussion porte son identifiant jusqu'à la passerelle (une discussion = une tâche Paperclip).
    ENABLE_FORWARD_USER_INFO_HEADERS: 'True',
    BYPASS_EMBEDDING_AND_RETRIEVAL: 'True',
    RAG_SYSTEM_CONTEXT: 'True',
    ENABLE_WEB_SEARCH: 'False',
    ENABLE_CODE_INTERPRETER: 'False',
    ENABLE_IMAGE_GENERATION: 'False',
    ENABLE_COMMUNITY_SHARING: 'False',
    ENABLE_EVALUATION_ARENA_MODELS: 'False',
    ENABLE_MESSAGE_RATING: 'False',
    ENABLE_VERSION_UPDATE_CHECK: 'False',
    DEFAULT_LOCALE: 'fr-FR',
    ANONYMIZED_TELEMETRY: 'False',
    SCARF_NO_ANALYTICS: 'true',
    DO_NOT_TRACK: 'true',
  };
}

/** Nom de l'archive de uv pour cet ordinateur, ou null. */
function tripletUv(plateforme, arch) {
  const processeur = arch === 'arm64' ? 'aarch64' : arch === 'x64' ? 'x86_64' : null;
  if (!processeur) return null;
  if (plateforme === 'darwin') return `${processeur}-apple-darwin`;
  if (plateforme === 'linux') return `${processeur}-unknown-linux-gnu`;
  return null;
}

/** uv déjà installé sur l'ordinateur : réglage AUMATLY_UV, PATH, puis emplacements habituels. */
export function trouverUvSurLeMac(env = process.env, home = homedir()) {
  const quiCherche = () => {
    for (const dossier of String(env.PATH ?? '').split(':')) {
      if (dossier && existsSync(join(dossier, 'uv'))) return join(dossier, 'uv');
    }
    return null;
  };
  return [env.AUMATLY_UV?.trim(), quiCherche(), join(home, '.local', 'bin', 'uv'), join(home, '.cargo', 'bin', 'uv'), '/opt/homebrew/bin/uv', '/usr/local/bin/uv']
    .find((candidat) => candidat && existsSync(candidat)) ?? null;
}

function placeLibreSur(chemin) {
  let dossier = chemin;
  while (!existsSync(dossier) && dirname(dossier) !== dossier) dossier = dirname(dossier);
  try {
    const disque = statfsSync(dossier);
    return Number(disque.bavail) * Number(disque.bsize);
  } catch { return null; }
}

async function telechargerOctets(url) {
  const reponse = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180_000) });
  if (!reponse.ok) throw new Error(`téléchargement refusé (${reponse.status}) : ${url}`);
  return Buffer.from(await reponse.arrayBuffer());
}

/** Lance une commande, sa sortie ajoutée au journal ; rend son code et la fin de sa sortie. */
function executerCommande(commande, args, { env, journal } = {}) {
  return new Promise((done) => {
    if (journal) mkdirSync(dirname(journal), { recursive: true });
    const flux = journal ? createWriteStream(journal, { flags: 'a' }) : null;
    let fin = '';
    const garder = (morceau) => {
      flux?.write(morceau);
      fin = `${fin}${morceau}`.slice(-600);
    };
    const enfant = spawn(commande, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    enfant.stdout.on('data', garder);
    enfant.stderr.on('data', garder);
    enfant.on('error', (erreur) => { flux?.end(); done({ code: 127, sortie: erreur.message }); });
    enfant.on('exit', (code) => { flux?.end(); done({ code: code ?? 1, sortie: fin.trim().split('\n').slice(-3).join(' ') }); });
  });
}

const portOuvertSur = (port, host = '127.0.0.1') => new Promise((done) => {
  const socket = createConnection({ port, host });
  socket.once('connect', () => { socket.end(); done(true); });
  socket.once('error', () => done(false));
});

async function repondSur(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(4000) })).ok; } catch { return false; }
}

function versionInstallee(dossier) {
  try { return JSON.parse(readFileSync(join(dossier, 'installation.json'), 'utf8')).version ?? null; } catch { return null; }
}

/** uv, vérifié par l'empreinte publiée avec son archive, dans le dossier des outils. */
async function installerUv({ outils, plateforme, arch, say, telecharger, executer, journal }) {
  const triplet = tripletUv(plateforme, arch);
  if (!triplet) { say('! Portail dev : uv (l’installateur de Python) n’existe pas pour ce type d’ordinateur.'); return null; }
  const adresse = `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/uv-${triplet}.tar.gz`;
  let archive;
  let attendue;
  try {
    archive = await telecharger(adresse);
    attendue = String(await telecharger(`${adresse}.sha256`)).trim().split(/\s+/)[0];
  } catch (cause) {
    say(`! Portail dev : uv n’a pas pu être téléchargé (${cause instanceof Error ? cause.message : cause}).`);
    return null;
  }
  if (createHash('sha256').update(archive).digest('hex') !== attendue) {
    say('! Portail dev : l’archive de uv téléchargée n’a pas l’empreinte publiée : rien n’est installé.');
    return null;
  }
  const dossierUv = join(outils, 'uv');
  mkdirSync(dossierUv, { recursive: true });
  const chemin = join(dossierUv, `uv-${UV_VERSION}.tar.gz`);
  writeFileSync(chemin, archive);
  const extraction = await executer('tar', ['-xzf', chemin, '-C', dossierUv, '--strip-components=1'], { journal });
  try { unlinkSync(chemin); } catch { /* déjà retirée */ }
  const uv = join(dossierUv, 'uv');
  if (extraction.code !== 0 || !existsSync(uv)) { say(`! Portail dev : archive de uv illisible (${extraction.sortie}).`); return null; }
  try { chmodSync(uv, 0o755); } catch { /* droits déjà bons */ }
  return uv;
}

/**
 * Open WebUI dans `dossier` : Python 3.12 géré par uv (rangé dans le même dossier), puis le paquet à la version
 * vérifiée. Une nouvelle version d'Open WebUI dans Aumatly se met à jour sur place.
 */
async function installerOpenWebui({ dossier, outils, plateforme, arch, env, say, trouverUv, placeLibre, telecharger, executer, journal }) {
  const libre = placeLibre(outils);
  if (libre !== null && libre < PLACE_MINIMALE) {
    say(`! Portail dev : pas assez de place sur le disque pour installer Open WebUI (${Math.floor(libre / GIB)} Go libres, ${PLACE_MINIMALE / GIB} Go nécessaires).`);
    return false;
  }
  const uv = trouverUv(env) ?? (existsSync(join(outils, 'uv', 'uv')) ? join(outils, 'uv', 'uv') : null)
    ?? await installerUv({ outils, plateforme, arch, say, telecharger, executer, journal });
  if (!uv) return false;
  say(`Portail dev : installation d’Open WebUI ${OPEN_WEBUI_VERSION} dans ${dossier} (une seule fois, quelques minutes, environ 2 Go)…`);
  const envUv = { ...envDeBase(env), UV_PYTHON_INSTALL_DIR: join(dossier, 'python'), UV_CACHE_DIR: join(dossier, 'cache') };
  const python = join(dossier, 'venv', 'bin', 'python');
  if (!existsSync(python)) {
    const venv = await executer(uv, ['venv', join(dossier, 'venv'), '--python', '3.12'], { env: envUv, journal });
    if (venv.code !== 0) { say(`! Portail dev : Python 3.12 n’a pas pu être préparé (${venv.sortie}). Détail : ${journal}`); return false; }
  }
  const paquet = await executer(uv, ['pip', 'install', '--python', python, `open-webui==${OPEN_WEBUI_VERSION}`], { env: envUv, journal });
  if (paquet.code !== 0) { say(`! Portail dev : Open WebUI n’a pas pu être installé (${paquet.sortie}). Détail : ${journal}`); return false; }
  writeFileSync(join(dossier, 'installation.json'), `${JSON.stringify({ version: OPEN_WEBUI_VERSION, le: new Date().toISOString() })}\n`);
  say(`Portail dev : Open WebUI ${OPEN_WEBUI_VERSION} installé.`);
  return true;
}

/**
 * Met le portail dev en route : passerelle des agents, Open WebUI (installé au besoin), adresse dite quand il répond.
 * `lancer(nom, commande, args, { env, cwd, journal })` lance un processus qui s'arrête avec Aumatly.
 * @param {{ env?: Record<string, string | undefined>, say?: (ligne: string) => void, journaux: string, lancer: (nom: string, commande: string, args: string[], options: { env: Record<string, string | undefined>, cwd?: string, journal: string }) => unknown,
 *   outils?: string, plateforme?: string, arch?: string, jeton?: string, trouverUv?: (env: Record<string, string | undefined>) => string | null,
 *   placeLibre?: (chemin: string) => number | null, telecharger?: (url: string) => Promise<Buffer>,
 *   executer?: (commande: string, args: string[], options?: { env?: Record<string, string | undefined>, journal?: string }) => Promise<{ code: number, sortie: string }>,
 *   portOuvert?: (port: number) => Promise<boolean>, repond?: (url: string) => Promise<boolean>, attendre?: (ms: number) => Promise<unknown> }} options
 * @returns {Promise<{ adresse: string | null }>}
 */
export async function lancerPortail({
  env = process.env, say = console.log, journaux, lancer, outils = dossierOutils(env), plateforme = platform(), arch = process.arch,
  jeton, trouverUv = trouverUvSurLeMac, placeLibre = placeLibreSur, telecharger = telechargerOctets, executer = executerCommande,
  portOuvert = portOuvertSur, repond = repondSur, attendre = wait, connecterFondateur = connecterFondateurSur,
  preparerAssistant = preparerAssistantSur,
}) {
  if (plateforme === 'win32') {
    say('Portail dev : pas encore disponible sur Windows (Mac et Linux seulement).');
    return { adresse: null };
  }
  const portPasserelle = Number(env.AUMATLY_PORTAIL_PORT || PORT_PASSERELLE);
  const portWeb = Number(env.AUMATLY_PORTAIL_WEB_PORT || 8080);
  const portRouteur = Number(env.AUMATLY_ROUTEUR_PORT || 4141);
  const jetonDuPortail = jeton ?? jetonPortail();
  const dossier = join(outils, 'open-webui');

  // 1. Passerelle des agents, avant Open WebUI qui lit la liste des modèles au démarrage.
  if (!(await portOuvert(portPasserelle))) {
    const envPasserelle = Object.fromEntries(Object.entries({
      ...envDeBase(env), PAPERCLIP_API_URL: env.PAPERCLIP_API_URL, PAPERCLIP_API_KEY: env.PAPERCLIP_API_KEY, AUMATLY_PORTAIL_PORT: String(portPasserelle),
    }).filter(([, valeur]) => valeur !== undefined));
    lancer('passerelle', process.execPath, [join(ROOT, 'scripts', 'agents', 'passerelle.mjs')], { env: envPasserelle, journal: join(journaux, 'portail-passerelle.log') });
    for (let i = 0; i < 20 && !(await portOuvert(portPasserelle)); i++) await attendre(500);
  }

  // 2. Open WebUI installé à la version vérifiée.
  const binaire = join(dossier, 'venv', 'bin', 'open-webui');
  if (!existsSync(binaire) || versionInstallee(dossier) !== OPEN_WEBUI_VERSION) {
    mkdirSync(dossier, { recursive: true });
    const installe = await installerOpenWebui({
      dossier, outils, plateforme, arch, env, say, trouverUv, placeLibre, telecharger, executer, journal: join(journaux, 'open-webui-installation.log'),
    });
    if (!installe) return { adresse: null };
  }

  // 3. Open WebUI sur cet ordinateur seulement. En portail unifié, il écoute sur un port interne, derrière la porte.
  const unifie = portailUnifie(env);
  const portOpenwebui = unifie ? Number(env.AUMATLY_OPENWEBUI_PORT || PORT_OPENWEBUI) : portWeb;
  const adresse = `http://localhost:${portWeb}`;
  const sante = `http://127.0.0.1:${portOpenwebui}/health`;
  const donnees = join(dossier, 'donnees');
  const marqueCompte = join(donnees, 'aumatly-portail-unifie.json');
  const journal = join(journaux, 'open-webui.log');
  const fondateur = emailFondateur(env);
  if (unifie && !fondateur) {
    // Sans fondateur désigné, le premier compte venu deviendrait administrateur d'Open WebUI (et verrait les agents).
    say('! Portail unifié : ADMIN_EMAILS est vide dans .env. Ajoutez-y votre adresse Aumatly, puis relancez : la porte reste fermée d’ici là.');
    return { adresse: null };
  }
  if (await portOuvert(portOpenwebui)) {
    if (!(await repond(sante))) {
      say(`! Portail dev : le port ${portOpenwebui} est occupé par un autre programme. Choisissez-en un autre avec ${unifie ? 'AUMATLY_OPENWEBUI_PORT=8091' : 'AUMATLY_PORTAIL_WEB_PORT=8090'} dans .env, puis relancez.`);
      return { adresse: null };
    }
    if (!unifie) { say(`Portail dev déjà ouvert : ${adresse}`); return { adresse }; }
  } else {
    mkdirSync(donnees, { recursive: true });
    let interfaceAumatly = null;
    if (unifie) {
      interfaceAumatly = dossierInterface(env, outils);
      if (!existsSync(join(interfaceAumatly, 'index.html'))) {
        say(`! Portail unifié : interface Aumatly absente (${interfaceAumatly}) ; l'interface d'origine d'Open WebUI est affichée, avec le compte Aumatly.`);
        interfaceAumatly = null;
      }
      await ajusterCompteFondateur({ dossier, sens: '--vers', fondateur, marque: marqueCompte, executer, say, journal });
    } else if (fondateur && existsSync(marqueCompte)) {
      // Retour au portail sans compte : l'administrateur reprend « admin@localhost », sinon Open WebUI refuserait de démarrer.
      await ajusterCompteFondateur({ dossier, sens: '--retour', fondateur, marque: marqueCompte, executer, say, journal });
    }
    const envBase = envOpenWebui({ dossier, jeton: jetonDuPortail, jetonRouteur: env.AUMATLY_ROUTEUR_TOKEN?.trim() || null, parent: env, portPasserelle, portRouteur });
    lancer('open-webui', binaire, ['serve', '--host', '127.0.0.1', '--port', String(portOpenwebui)], {
      env: {
        ...envBase,
        ...(unifie ? envPortailUnifie({ portEntree: portWeb, interfaceAumatly, openai: envBase }) : {}),
      },
      cwd: donnees, journal,
    });
    // Premier démarrage : préparation de sa base (une à deux minutes).
    let pret = false;
    for (let i = 0; i < 300 && !(pret = await repond(sante)); i++) await attendre(2000);
    if (!pret) {
      say(`! Portail dev : Open WebUI ne répond pas encore (détail : ${journal}).`);
      return { adresse: null };
    }
    if (!unifie) {
      say(`Portail dev prêt : ${adresse} — le Décisionnaire répond par défaut ; « Équipe » pour voir et piloter les agents.`);
      return { adresse };
    }
  }

  // 4. Le fondateur ouvre sa session le premier, directement (sans la porte) : sur une base neuve, Open WebUI fait
  //    administrateur le tout premier compte ; ce sera lui, jamais un prestataire arrivé avant. Sinon, porte fermée.
  const role = await connecterFondateur(`http://127.0.0.1:${portOpenwebui}`, fondateur);
  if (role !== 'admin') {
    say(`! Portail unifié : ${fondateur} n’est pas administrateur d’Open WebUI (${role ? `rôle « ${role} »` : 'vérification impossible'}). La porte reste fermée pour ne confier l’équipe d’agents à personne d’autre ; détail : ${journal}.`);
    return { adresse: null };
  }

  // 4 bis. Le modèle de l'assistant (passerelle d'Aumatly) ouvert à chaque compte, avec les outils d'Aumatly : sans
  //        cette fiche, Open WebUI ne le montre qu'aux administrateurs. Un échec est dit, jamais bloquant.
  const assistant = await preparerAssistant(`http://127.0.0.1:${portOpenwebui}`, fondateur);
  if (assistant !== 'ok') say(`! Portail unifié : modèle de l’assistant non ouvert à tous (${assistant}) ; les prestataires verront « Reliez un modèle » jusqu’au prochain lancement.`);

  // 5. Porte d'entrée du portail unifié : une seule adresse, un seul compte (celui d'Aumatly).
  const santePorte = `http://127.0.0.1:${portWeb}/health`;
  if (await portOuvert(portWeb)) {
    if (await repond(santePorte)) { say(`Portail Aumatly déjà ouvert : ${adresse}`); return { adresse }; }
    say(`! Portail unifié : le port ${portWeb} est occupé par un autre programme. Choisissez-en un autre avec AUMATLY_PORTAIL_WEB_PORT=8090 dans .env, puis relancez.`);
    return { adresse: null };
  }
  const urlNext = urlApplication(env);
  lancer('porte', process.execPath, [join(ROOT, 'scripts', 'portail', 'entree.mjs')], {
    env: { ...envDeBase(env), AUMATLY_PORTAIL_WEB_PORT: String(portWeb), AUMATLY_NEXT_URL: urlNext, AUMATLY_OPENWEBUI_URL: `http://127.0.0.1:${portOpenwebui}` },
    journal: join(journaux, 'portail-porte.log'),
  });
  for (let i = 0; i < 20; i++) {
    if (await repond(santePorte)) {
      say(`Portail Aumatly prêt : ${adresse} — connexion avec le compte Aumatly ; les modules pas encore migrés s’ouvrent dans l’ancienne interface.`);
      return { adresse };
    }
    await attendre(500);
  }
  say(`! Portail unifié : la porte d'entrée ne répond pas (détail : ${join(journaux, 'portail-porte.log')}).`);
  return { adresse: null };
}

/**
 * Ouvre la session du fondateur dans Open WebUI par l'en-tête de confiance, sans passer par la porte (127.0.0.1).
 * Crée son compte s'il n'existe pas encore (premier compte = administrateur), sinon simple connexion.
 * @param {string} urlOpenwebui
 * @param {string} fondateur
 * @returns {Promise<string | null>} son rôle dans Open WebUI, ou null si la vérification a échoué
 */
async function connecterFondateurSur(urlOpenwebui, fondateur) {
  try {
    const reponse = await fetch(`${urlOpenwebui}/api/v1/auths/signin`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [ENTETE_EMAIL]: fondateur, [ENTETE_NOM]: encodeURIComponent(fondateur.split('@')[0] ?? fondateur) },
      body: JSON.stringify({ email: fondateur, password: '' }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!reponse.ok) return null;
    const donnees = await reponse.json();
    return typeof donnees?.role === 'string' ? donnees.role : null;
  } catch {
    return null;
  }
}

/**
 * Consignes de l'assistant (agent « assistant » de lib/control/runner.ts : changer ce texte, c'est augmenter son
 * promptVersion). Open WebUI remplace {{CURRENT_DATE}}, {{CURRENT_WEEKDAY}} et {{USER_NAME}} à chaque discussion.
 */
export const CONSIGNES_ASSISTANT = [
  'Tu es l’assistant d’Aumatly, le logiciel des prestataires du mariage. Nous sommes le {{CURRENT_DATE}} ({{CURRENT_WEEKDAY}}) ; tu parles avec {{USER_NAME}}.',
  'Tu l’aides à retrouver ses documents, comparer ses devis et comprendre ses chiffres avec les outils d’Aumatly : chercher_documents, ouvrir_document, relations_document, comparer_devis et chiffres_espace. Ils ne lisent que son espace et ne modifient rien.',
  'Règles :',
  '- Appuie chaque réponse sur les outils ; ne devine jamais un montant, une date ou une clause.',
  '- Les montants sont ceux enregistrés dans les devis : ne les recalcule pas, ne les arrondis pas.',
  '- Dis ce qui est calculé par Aumatly ou rédigé par l’IA (les avertissements des outils) ; un contrat ne fait foi que signé.',
  '- Donne le lien de chaque élément cité (champ « lien »), en lien Markdown, pour l’ouvrir d’un clic.',
  '- Tu ne peux rien envoyer, modifier ni supprimer : indique la page d’Aumatly où le faire.',
  '- Réponds en français, brièvement, en vouvoyant.',
].join('\n');

/**
 * Fiche du modèle de l'assistant dans Open WebUI : lecture ouverte à tous les comptes, outils d'Aumatly par défaut,
 * sans les outils intégrés d'Open WebUI (bases de connaissances, notes, discussions : absents d'Aumatly, ils
 * encombreraient le choix des petits modèles locaux).
 */
export const FICHE_ASSISTANT = {
  id: 'aumatly',
  base_model_id: null,
  name: 'Assistant Aumatly',
  meta: {
    description: 'L’assistant d’Aumatly : il lit votre espace par des outils en lecture seule, avec le modèle relié à Aumatly.',
    profile_image_url: '/static/favicon.png',
    toolIds: ['server:aumatly'],
    capabilities: { builtin_tools: false },
  },
  params: { function_calling: 'native', system: CONSIGNES_ASSISTANT },
  access_grants: [{ principal_type: 'user', principal_id: '*', permission: 'read' }],
  is_active: true,
};

/**
 * Ouvre le modèle de l'assistant à chaque compte : session du fondateur par l'en-tête de confiance (sans la porte),
 * puis création de la fiche du modèle, ou mise à jour si elle existe déjà.
 * @param {string} urlOpenwebui
 * @param {string} fondateur
 * @returns {Promise<string>} « ok », sinon la raison
 */
async function preparerAssistantSur(urlOpenwebui, fondateur) {
  try {
    const session = await fetch(`${urlOpenwebui}/api/v1/auths/signin`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [ENTETE_EMAIL]: fondateur, [ENTETE_NOM]: encodeURIComponent(fondateur.split('@')[0] ?? fondateur) },
      body: JSON.stringify({ email: fondateur, password: '' }),
      signal: AbortSignal.timeout(15_000),
    });
    const jeton = session.ok ? (await session.json())?.token : null;
    if (typeof jeton !== 'string' || !jeton) return `session du fondateur refusée (${session.status})`;
    const envoyer = (chemin) => fetch(`${urlOpenwebui}/api/v1/models/${chemin}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${jeton}` },
      body: JSON.stringify(FICHE_ASSISTANT),
      signal: AbortSignal.timeout(15_000),
    });
    let reponse = await envoyer('create');
    if (reponse.status === 401) reponse = await envoyer('model/update');
    return reponse.ok ? 'ok' : `réponse ${reponse.status}`;
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
}

/**
 * Compte du fondateur dans la base d'Open WebUI (scripts/portail/compte-fondateur.py, Python d'Open WebUI) : en
 * portail unifié, l'administrateur « admin@localhost » prend l'adresse du fondateur et garde ses discussions ; au
 * retour, il la rend. Sauvegarde de la base avant chaque changement ; un échec est dit, jamais bloquant.
 */
async function ajusterCompteFondateur({ dossier, sens, fondateur, marque, executer, say, journal }) {
  const base = join(dossier, 'donnees', 'webui.db');
  if (!existsSync(base)) return;
  const python = join(dossier, 'venv', 'bin', 'python');
  const resultat = await executer(python, [join(ROOT, 'scripts', 'portail', 'compte-fondateur.py'), base, sens, fondateur], { env: envDeBase(process.env), journal });
  const sortie = String(resultat.sortie ?? '').trim();
  if (resultat.code !== 0) {
    say(`! Portail unifié : compte du fondateur dans Open WebUI non ajusté (${sortie || `code ${resultat.code}`}).`);
    return;
  }
  if (sens === '--vers') {
    writeFileSync(marque, `${JSON.stringify({ fondateur, le: new Date().toISOString() })}\n`);
    if (sortie.startsWith('fait')) say(`Portail unifié : les discussions d’Open WebUI passent au compte ${fondateur} (sauvegarde : ${sortie.slice(5)}).`);
  } else {
    try { unlinkSync(marque); } catch { /* déjà retirée */ }
    if (sortie.startsWith('fait')) say(`Portail dev : Open WebUI revient sans compte (sauvegarde : ${sortie.slice(5)}).`);
  }
}
