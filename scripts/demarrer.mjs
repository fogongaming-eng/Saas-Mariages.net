// « npm run demarrer » : vérifie et répare les connexions, installe ce qui manque, puis lance tout
// (application, connecteur, Temporal + worker, tâches de fond, équipe d’agents). Ctrl+C arrête tout.
// Journal complet : .data/demarrage.log
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, platform, arch } from 'node:os';
import { dirname, join } from 'node:path';
import { repairExecutables } from './repare-executables.mjs';
import { isLocalDatabaseUrl, platformPackage, startEngine } from './moteur-postgres.mjs';

mkdirSync('.data', { recursive: true });
// Écriture synchrone : le journal existe même si le démarrage s'arrête dès les premières lignes.
const journal = openSync('.data/demarrage.log', 'w');
const log = (line = '') => { console.log(line); try { writeSync(journal, `${line}\n`); } catch { /* disque plein */ } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const kids = [];
let engine = null; // moteur PostgreSQL démarré par ce lancement (arrêté avec lui)
function stop(message, code = 1) {
  log(message);
  kids.forEach((child) => child.kill());
  if (engine && !engine.reused) engine.stop();
  process.exit(code);
}

function loadEnv() {
  if (!existsSync('.env')) return;
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

/** Met à jour une ligne de .env sans toucher au reste ; droits 600 ; la valeur n'est jamais affichée. */
function writeEnvValue(key, value) {
  let text = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^\\s*${key}\\s*=.*$`, 'm');
  text = pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\n?$/, text ? '\n' : '')}${line}\n`;
  writeFileSync('.env', text);
  try { chmodSync('.env', 0o600); } catch { /* Windows */ }
}

// Programmes lancés avec Node directement (pas par node_modules/.bin) : rien ne dépend des droits d'exécution.
const TSX = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const NEXT = join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
const tsx = (args, options) => spawnSync(process.execPath, [TSX, ...args], options);

// 0. Dossier copié (Drive, archive, autre ordinateur) : programmes de node_modules sans droit d'exécution
// (« Permission denied »), ou liens devenus copies. Réparé ici, avant tout le reste.
const repaired = repairExecutables();
if (repaired.fixed) log(`↺ Droits d’exécution rendus à ${repaired.fixed} programme(s) de node_modules (dossier copié).`);
if (repaired.brokenLinks.length || !existsSync(TSX) || !existsSync(NEXT)) {
  log('↺ Dépendances incomplètes ou copiées sans leurs liens : réinstallation propre (npm ci, une à deux minutes)…');
  const ci = spawnSync('npm', ['ci'], { stdio: 'inherit' });
  if (ci.status !== 0) stop('✗ Réinstallation impossible : lancez « npm ci », puis relancez Aumatly.');
  repairExecutables();
}
// Après une mise à jour (git pull), une dépendance nouvelle peut manquer : elle est installée avant de démarrer.
const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
const wanted = [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})];
if (Object.keys(manifest.optionalDependencies ?? {}).includes(platformPackage())) wanted.push(platformPackage());
const missing = wanted.filter((name) => !existsSync(join('node_modules', name, 'package.json')));
if (missing.length) {
  log(`↺ Nouvelle(s) dépendance(s) à installer (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}) : npm install…`);
  const install = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { stdio: 'inherit' });
  if (install.status !== 0) stop('✗ Installation impossible : lancez « npm install », puis relancez Aumatly.');
  repairExecutables();
}

// 1. Base de données : le moteur PostgreSQL d'Aumatly (sur cet ordinateur), sauf si .env désigne une base externe.
// Aucun compte chez un tiers, aucun mot de passe à saisir : il est créé au premier démarrage puis réutilisé.
loadEnv();
if (process.env.POSTGRES_URL && !isLocalDatabaseUrl(process.env.POSTGRES_URL)) {
  log(`Base de données : PostgreSQL externe (${new URL(process.env.POSTGRES_URL).hostname}).`);
} else {
  try {
    engine = await startEngine({ log });
  } catch (error) {
    stop(`✗ Moteur PostgreSQL : ${error instanceof Error ? error.message : error}`);
  }
  process.env.POSTGRES_URL = engine.url;
  writeEnvValue('POSTGRES_URL', engine.url);
  log(`✓ Moteur PostgreSQL d’Aumatly prêt (port ${engine.port}${engine.reused ? ', déjà lancé' : ''}) — données : ${engine.dir}`);
}

// 2. Google : sans l'identifiant de l'application Google d'Aumatly, ni la connexion avec Google ni le tri Gmail ne
// marchent. Tant qu'il manque, l'assistant le demande dans le Terminal à chaque démarrage (saisie masquée).
rmSync('.data/.reglages-essentiels', { force: true }); // anciens repères : la question Google n'est plus sautée
rmSync('.data/.assistant-essentiel', { force: true });
if ((!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) && process.stdin.isTTY) {
  log('Google n’est pas encore relié à Aumatly : l’assistant va vous guider (une minute).');
  const assistant = tsx(['scripts/connexions.ts', '--essentiel'], { stdio: 'inherit' });
  if (assistant.status !== 0) log('! L’assistant s’est arrêté avant la fin : il sera reproposé au prochain démarrage.');
  loadEnv();
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    log('! Google n’est toujours pas relié : la connexion avec Google et le tri Gmail ne marcheront pas.');
    log('  Relancez Aumatly et collez le code secret quand l’assistant le demande.');
  }
}

// 3. Agent de connexion : vérifie chaque service et répare ce qui peut l'être (secrets, robot Telegram…).
const doctor = tsx(['scripts/connexions.ts', '--auto'], { encoding: 'utf8', env: { ...process.env, AUMATLY_DEMARRAGE: '1' } });
log([doctor.stdout, doctor.stderr].map((text) => text?.trimEnd()).filter(Boolean).join('\n'));
if (doctor.error || doctor.status !== 0) {
  stop(doctor.error
    ? `✗ L’agent de connexion n’a pas pu démarrer (${doctor.error.message}).`
    : '✗ L’agent de connexion a bloqué le démarrage. Corrigez le diagnostic ci-dessus avant de réessayer.');
}
loadEnv(); // relire .env : des secrets ont pu être créés

// 4. Schéma à jour, puis reprise des données déposées dans .data/reprise (ancienne base), puis compte de démonstration.
log('\nMigrations…');
const mig = tsx(['lib/db/migrate.ts'], { encoding: 'utf8' });
log(`${mig.stdout ?? ''}${mig.stderr ?? ''}`.trim().split('\n').slice(-3).join('\n'));
if (mig.status !== 0) stop('Migrations en échec : arrêt. Détail ci-dessus.');
if (existsSync('.data/reprise')) {
  const reprise = tsx(['scripts/reprise.ts'], { encoding: 'utf8' });
  const output = `${reprise.stdout ?? ''}${reprise.stderr ?? ''}`.trim();
  if (output) log(output);
}
tsx(['lib/db/seed.ts'], { stdio: 'ignore' });

let failedStart = false;
function failStart(message) {
  if (failedStart) return;
  failedStart = true;
  stop(message);
}

function run(name, command, args, env = {}) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  const out = (d) => String(d).split('\n').filter(Boolean).forEach((l) => log(`[${name}] ${l}`));
  child.stdout.on('data', out); child.stderr.on('data', out);
  child.on('error', (error) => {
    log(`[${name}] impossible à démarrer : ${error.message}`);
    if (name === 'worker' && process.env.TEMPORAL_REQUIRED === 'true') failStart('Temporal obligatoire : le worker n’a pas démarré.');
  });
  child.on('exit', (code) => {
    if (code && code !== 0) log(`[${name}] arrêté (code ${code})`);
    if (name === 'worker' && process.env.TEMPORAL_REQUIRED === 'true') failStart('Temporal obligatoire : le worker s’est arrêté.');
  });
  kids.push(child);
  return child;
}

/** Programme de fond à son propre journal (.data/…), sans inonder cette fenêtre ; il s'arrête avec Aumatly. */
function enFond(name, command, args, { env, journal, cwd } = {}) {
  mkdirSync(dirname(journal), { recursive: true });
  const out = openSync(journal, 'a');
  const child = spawn(command, args, { stdio: ['ignore', out, out], env, ...(cwd ? { cwd } : {}) });
  child.on('error', (error) => log(`[${name}] impossible à démarrer : ${error.message}`));
  child.on('exit', (code) => { if (code && code !== 0) log(`[${name}] arrêté (code ${code}) — détail : ${journal}`); });
  kids.push(child);
  return child;
}

const portOpen = (port, host = '127.0.0.1') => new Promise((resolve) => {
  const socket = createConnection({ port, host });
  socket.once('connect', () => { socket.end(); resolve(true); });
  socket.once('error', () => resolve(false));
});

// 5. Application et connecteur, tout de suite : Temporal et le navigateur du robot s'installent pendant ce temps.
if (process.env.TEMPORAL_REQUIRED === 'true' && process.env.TEMPORAL_DISABLED === 'true') {
  failStart('✗ Temporal est obligatoire mais TEMPORAL_DISABLED=true.');
}
const APP = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
// Une autre fenêtre Aumatly encore ouverte garderait le port : l'application partirait sur un autre port et Google
// renverrait vers l'ancienne. On s'arrête net avec la consigne.
const appUrl = new URL(APP);
const appPort = Number(appUrl.port || (appUrl.protocol === 'https:' ? 443 : 80));
if (['localhost', '127.0.0.1'].includes(appUrl.hostname) && await portOpen(appPort)) {
  stop(`✗ Le port ${appPort} est déjà utilisé, sans doute par une autre fenêtre Aumatly : fermez-la (Ctrl+C), puis relancez.`);
}
run('app', process.execPath, [NEXT, 'dev', '--turbopack', '-p', String(appPort)]);
run('connecteur', process.execPath, ['connector/index.mjs']);
log(`\nDémarrage de l’application sur ${APP}…`);

// 5 bis. Portail unifié (AUMATLY_PORTAIL_UNIFIE=1 dans .env) : la nouvelle interface démarre tout de suite, sans
// attendre l'équipe d'agents, et c'est elle qui s'ouvre dans le navigateur. Un échec est dit en clair ; l'ancienne
// interface reste ouverte sur APP (retour arrière : retirer la ligne de .env et relancer).
let portail = null;
try { portail = await import('./portail/demarrage.mjs'); } catch (error) { log(`[portail] ! ${error instanceof Error ? error.message : error} (Aumatly continue avec l’ancienne interface).`); }
const unifie = portail?.portailAuDemarrage(process.env) ?? false;
let portailLance = Promise.resolve(null);
if (unifie) {
  log(`Nouvelle interface : ${portail.adressePortail(process.env)} — elle démarre avec l’application et s’ouvrira dans le navigateur dès qu’elle sera prête.`);
  portailLance = import('./agents/portail.mjs')
    .then(({ lancerPortail }) => lancerPortail({
      env: portail.envPortailAuDemarrage(process.env),
      say: (ligne) => log(`[portail] ${ligne}`),
      journaux: join(process.cwd(), '.data'),
      lancer: (nom, commande, args, options) => enFond(`portail-${nom}`, commande, args, options),
    }))
    .catch((cause) => { log(`[portail] ! ${cause instanceof Error ? cause.message : cause} (l’ancienne interface reste ouverte).`); return null; });
}

// 5 ter. Équipe d'agents hors Claude (routeur de modèles, Ollama, Paperclip, mise à jour depuis paperclip/aumatly),
// en parallèle : un manque est dit en clair et n'arrête jamais l'application. EQUIPE_AGENTS=pause la met en pause.
// Portail unifié déjà lancé ci-dessus : l'équipe ne le relance pas.
import('./agents/equipe.mjs')
  .then(({ lancerEquipe }) => lancerEquipe({
    env: portail ? portail.envEquipe(process.env) : process.env, log, garder: (child) => kids.push(child), journaux: join(process.cwd(), '.data'),
    // Un PAPERCLIP_COMPANY_ID déjà posé suit la société de l'équipe (l'ancienne équipe sous Claude est archivée).
    onSociete: (id) => {
      if (!process.env.PAPERCLIP_COMPANY_ID || process.env.PAPERCLIP_COMPANY_ID === id) return;
      writeEnvValue('PAPERCLIP_COMPANY_ID', id);
      process.env.PAPERCLIP_COMPANY_ID = id;
      log('[équipe] PAPERCLIP_COMPANY_ID mis à jour dans .env : société de l’équipe ouverte.');
    },
  }))
  .catch((error) => log(`[équipe] ! ${error instanceof Error ? error.message : error} (Aumatly continue sans l’équipe).`));

// 6. Prérequis : Temporal (moteur de workflows) et le navigateur du robot Mariages.net
const outils = process.env.AUMATLY_OUTILS_DIR || (existsSync(join(homedir(), 'Claude')) ? join(homedir(), 'Claude', 'outils') : join(homedir(), '.aumatly', 'outils'));
const temporalAddress = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
const temporalUrl = new URL(`tcp://${temporalAddress}`);
const temporalHost = temporalUrl.hostname.replace(/^\[|\]$/g, '') === 'localhost'
  ? '127.0.0.1'
  : temporalUrl.hostname.replace(/^\[|\]$/g, '');
const temporalPort = Number(temporalUrl.port || 7233);
const localTemporal = ['127.0.0.1', '::1'].includes(temporalHost);


async function temporalBinary() {
  const which = spawnSync(platform() === 'win32' ? 'where' : 'which', ['temporal'], { encoding: 'utf8' });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim().split('\n')[0];
  const local = join(outils, 'temporal', platform() === 'win32' ? 'temporal.exe' : 'temporal');
  if (existsSync(local)) return local;
  if (platform() === 'win32') { log('  ○ Temporal : sur Windows, installez-le avec « winget install Temporal.TemporalCLI ».'); return null; }
  log(`  … Installation de Temporal dans ${join(outils, 'temporal')} (une seule fois)…`);
  mkdirSync(join(outils, 'temporal'), { recursive: true });
  const url = `https://temporal.download/cli/archive/latest?platform=${platform()}&arch=${arch() === 'arm64' ? 'arm64' : 'amd64'}`;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`téléchargement refusé (${response.status})`);
    const archive = join(outils, 'temporal', 'temporal.tar.gz');
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
    const untar = spawnSync('tar', ['-xzf', archive, '-C', join(outils, 'temporal')], { encoding: 'utf8' });
    if (untar.status !== 0 || !existsSync(local)) throw new Error(untar.stderr || 'archive illisible');
    log('  ✓ Temporal installé.');
    return local;
  } catch (error) {
    log(`  ✗ Temporal non installé : ${error.message}. Aumatly fonctionne quand même (mode direct).`);
    return null;
  }
}

async function prepareTemporal() {
  if (process.env.TEMPORAL_DISABLED === 'true') { log('  ○ Temporal désactivé (TEMPORAL_DISABLED=true).'); return; }
  if (!(await portOpen(temporalPort, temporalHost)) && localTemporal) {
    const bin = await temporalBinary();
    if (bin) {
      run('temporal', bin, ['server', 'start-dev', '--db-filename', '.data/temporal.db', '--ui-port', '8233', '--log-level', 'error']);
      for (let i = 0; i < 30 && !(await portOpen(temporalPort, temporalHost)); i++) await wait(1000);
    }
  }
  if (await portOpen(temporalPort, temporalHost)) {
    log(`  ✓ Port Temporal joignable (${temporalAddress})`);
    run('worker', process.execPath, [TSX, '--conditions=react-server', 'temporal/worker.ts']);
  } else if (process.env.TEMPORAL_REQUIRED === 'true') {
    failStart(`✗ Temporal obligatoire mais serveur injoignable (${temporalAddress}) ; vérifiez le CLI et TEMPORAL_ADDRESS.`);
  } else {
    log('  ○ Temporal injoignable : le tri Gmail tourne en mode direct (toutes les 2 minutes).');
  }
}

// Navigateur du robot Mariages.net (Chromium de Playwright), installé une seule fois, sans bloquer l'application.
async function prepareRobotBrowser() {
  try {
    const { chromium } = await import('playwright');
    if (existsSync(chromium.executablePath())) { log('  ✓ Navigateur du robot Mariages.net prêt'); return; }
    log('  … Installation du navigateur du robot (une seule fois, environ 150 Mo), l’application reste utilisable…');
    const cli = join(process.cwd(), 'node_modules', 'playwright', 'cli.js');
    const install = spawn(process.execPath, [cli, 'install', 'chromium'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let errors = '';
    install.stderr.on('data', (d) => { errors += String(d); });
    install.on('exit', (code) => log(code === 0 ? '  ✓ Navigateur du robot installé' : `  ✗ Installation du navigateur impossible : ${errors.split('\n').filter(Boolean).slice(-2).join(' ')}`));
  } catch { log('  ✗ Playwright introuvable : lancez « npm install ».'); }
}

log('\nPrérequis…');
prepareTemporal();
prepareRobotBrowser();

function openBrowser(url) {
  if (process.env.AUMATLY_NO_OPEN === '1' || !process.stdout.isTTY) return;
  const [command, args] = platform() === 'darwin' ? ['open', [url]] : platform() === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try { spawn(command, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* pas de navigateur */ }
}

// 7. Dès que l'application répond : adresse affichée, navigateur ouvert, tâches de fond lancées
// (en production, un planificateur appelle ces mêmes routes).
async function job(name, path) {
  try {
    const response = await fetch(APP + path, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(110_000) });
    const body = await response.json().catch(() => ({}));
    if (response.ok && (body.created || body.attached || body.sent)) log(`[${name}] ${JSON.stringify(body).slice(0, 300)}`);
    else if (!response.ok && response.status !== 503) log(`[${name}] erreur ${response.status} ${body.error ?? ''}`);
  } catch { /* application en cours de démarrage */ }
}
async function appReady() {
  for (let i = 0; i < 180; i++) {
    try { await fetch(APP, { signal: AbortSignal.timeout(5000) }); return true; } catch { await wait(1000); }
  }
  return false;
}
const appPrete = appReady();
// Portail unifié : le navigateur s'ouvre sur la nouvelle interface quand elle et l'application répondent toutes deux ;
// si elle n'a pas pu démarrer, sur l'ancienne (voir scripts/portail/demarrage.mjs).
if (unifie) {
  portail.ouvrirAuBonEndroit({ appPrete, portail: portailLance, app: APP, ouvrir: openBrowser })
    .then((adresse) => { if (adresse && adresse !== APP) log(`\n✓ Nouvelle interface ouverte : ${adresse} (ancienne interface : ${APP}).\n`); })
    .catch(() => {});
}
appPrete.then((ready) => {
  if (!ready) { log(`! L’application ne répond pas encore sur ${APP} : voir les lignes [app] ci-dessus.`); return; }
  log(unifie
    ? `\n✓ Aumatly est prêt. Nouvelle interface : ${portail.adressePortail(process.env)} (elle s’ouvre seule dès qu’elle est prête) ; ancienne : ${APP}. Ctrl+C pour tout arrêter.\n`
    : `\n✓ Aumatly est prêt : ${APP} (cette adresse exacte). Ctrl+C pour tout arrêter.\n`);
  if (!unifie) openBrowser(APP);
  // Sauvegarde chiffrée du jour, vérifiée par une restauration de contrôle (seulement si la dernière a plus de 20 h).
  if (engine) {
    const backup = () => run('sauvegarde', process.execPath, [TSX, 'scripts/sauvegarde.ts', '--si-necessaire']);
    backup(); setInterval(backup, 6 * 60 * 60_000);
  }
  if (!process.env.CRON_SECRET) return;
  // Tri des boîtes Gmail connectées (si Temporal ne tourne pas) et boîte du projet : toutes les 2 minutes.
  let sorting = false;
  const sort = async () => { if (sorting) return; sorting = true; await job('tri', '/api/cron/boite'); sorting = false; };
  sort(); setInterval(sort, 2 * 60_000);
  job('relances', '/api/cron/relances'); setInterval(() => job('relances', '/api/cron/relances'), 60 * 60_000);
  // Robot Telegram « Aumatly » en local : lit les messages reçus (liaison en un clic, consignes).
  if (process.env.TELEGRAM_BOT_TOKEN && !APP.startsWith('https://')) {
    let busy = false;
    setInterval(async () => { if (busy) return; busy = true; await job('telegram', '/api/cron/telegram'); busy = false; }, 3000);
  }
});
// Ctrl+C, fenêtre du Terminal fermée ou arrêt demandé : tout s'arrête avec le lanceur, rien ne reste en fond.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop('\nArrêt d’Aumatly.', 0));
