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
  portOuvert = portOuvertSur, repond = repondSur, attendre = wait,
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

  // 3. Open WebUI sur cet ordinateur seulement.
  const adresse = `http://localhost:${portWeb}`;
  const sante = `http://127.0.0.1:${portWeb}/health`;
  if (await portOuvert(portWeb)) {
    if (await repond(sante)) { say(`Portail dev déjà ouvert : ${adresse}`); return { adresse }; }
    say(`! Portail dev : le port ${portWeb} est occupé par un autre programme. Choisissez-en un autre avec AUMATLY_PORTAIL_WEB_PORT=8090 dans .env, puis relancez.`);
    return { adresse: null };
  }
  mkdirSync(join(dossier, 'donnees'), { recursive: true });
  const journal = join(journaux, 'open-webui.log');
  lancer('open-webui', binaire, ['serve', '--host', '127.0.0.1', '--port', String(portWeb)], {
    env: envOpenWebui({ dossier, jeton: jetonDuPortail, jetonRouteur: env.AUMATLY_ROUTEUR_TOKEN?.trim() || null, parent: env, portPasserelle, portRouteur }),
    cwd: join(dossier, 'donnees'), journal,
  });
  // Premier démarrage : préparation de sa base (une à deux minutes).
  for (let i = 0; i < 300; i++) {
    if (await repond(sante)) {
      say(`Portail dev prêt : ${adresse} — le Décisionnaire répond par défaut ; « Équipe » pour voir et piloter les agents.`);
      return { adresse };
    }
    await attendre(2000);
  }
  say(`! Portail dev : Open WebUI ne répond pas encore (détail : ${journal}).`);
  return { adresse: null };
}
