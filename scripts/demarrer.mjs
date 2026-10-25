// « npm run demarrer » : vérifie et répare les connexions, installe ce qui manque, puis lance tout
// (application, connecteur, Temporal + worker, tâches de fond). Ctrl+C arrête tout.
// Journal complet : .data/demarrage.log
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { homedir, platform, arch } from 'node:os';
import { join } from 'node:path';

mkdirSync('.data', { recursive: true });
const journal = createWriteStream('.data/demarrage.log', { flags: 'w' });
const log = (line = '') => { console.log(line); journal.write(`${line}\n`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function loadEnv() {
  if (!existsSync('.env')) return;
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

// 0. Premier démarrage d'un dossier (copie, archive, nouvel ordinateur) : sans base Supabase ni identifiants Google,
// l'application tournerait sur une base locale vide, sans les vrais comptes. Dans le Terminal, l'assistant guide
// pas à pas (saisies masquées, jamais affichées), une seule fois : la réponse est retenue dans .data.
loadEnv();
const ESSENTIAL_MARK = '.data/.reglages-essentiels';
const missingEssentials = !process.env.POSTGRES_URL || !process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET;
if (missingEssentials && process.stdin.isTTY && !existsSync(ESSENTIAL_MARK)) {
  log('Réglages essentiels manquants (base Supabase et/ou Google) : l’assistant va vous guider.');
  spawnSync('npx', ['tsx', 'scripts/connexions.ts', '--essentiel'], { stdio: 'inherit' });
  writeFileSync(ESSENTIAL_MARK, new Date().toISOString());
  loadEnv();
}

// 1. Agent de connexion : vérifie chaque service et répare ce qui peut l'être (secrets, robot Telegram…).
const doctor = spawnSync('npx', ['tsx', 'scripts/connexions.ts', '--auto'], { encoding: 'utf8' });
log(doctor.stdout?.trimEnd() || doctor.stderr?.trimEnd());
if (doctor.status !== 0) {
  log('✗ L’agent de connexion a bloqué le démarrage. Corrigez le diagnostic avant de réessayer.');
  journal.end();
  process.exit(1);
}
loadEnv(); // relire .env : des secrets ont pu être créés

// 2. Base de données
log('\nMigrations…');
const mig = spawnSync('npm', ['run', 'db:migrate'], { encoding: 'utf8' });
log((mig.stdout + mig.stderr).trim().split('\n').slice(-3).join('\n'));
if (mig.status !== 0) { log('Migrations en échec : arrêt. Détail ci-dessus.'); process.exit(1); }
spawnSync('npm', ['run', 'db:seed'], { stdio: 'ignore' });

// 3. Prérequis : Temporal (moteur de workflows) et le navigateur du robot Mariages.net
const outils = process.env.AUMATLY_OUTILS_DIR || (existsSync(join(homedir(), 'Claude')) ? join(homedir(), 'Claude', 'outils') : join(homedir(), '.aumatly', 'outils'));
const temporalAddress = process.env.TEMPORAL_ADDRESS || 'localhost:7233';
const temporalUrl = new URL(`tcp://${temporalAddress}`);
const temporalHost = temporalUrl.hostname.replace(/^\[|\]$/g, '') === 'localhost'
  ? '127.0.0.1'
  : temporalUrl.hostname.replace(/^\[|\]$/g, '');
const temporalPort = Number(temporalUrl.port || 7233);
const localTemporal = ['127.0.0.1', '::1'].includes(temporalHost);
const portOpen = (port, host = '127.0.0.1') => new Promise((resolve) => {
  const socket = createConnection({ port, host });
  socket.once('connect', () => { socket.end(); resolve(true); });
  socket.once('error', () => resolve(false));
});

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
    const { writeFileSync } = await import('node:fs');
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

const kids = [];
let failedStart = false;
function failStart(message) {
  if (failedStart) return;
  failedStart = true;
  log(message);
  kids.forEach((child) => child.kill());
  journal.end();
  process.exit(1);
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

log('\nPrérequis…');
let temporalOn = false;
if (process.env.TEMPORAL_REQUIRED === 'true' && process.env.TEMPORAL_DISABLED === 'true') {
  failStart('✗ Temporal est obligatoire mais TEMPORAL_DISABLED=true.');
} else if (process.env.TEMPORAL_REQUIRED === 'true' && !process.env.POSTGRES_URL) {
  failStart('✗ Temporal obligatoire : configurez POSTGRES_URL ; PGlite ne peut pas être partagé avec le worker.');
} else if (!process.env.POSTGRES_URL) {
  // La base locale (PGlite) ne s'ouvre que dans un seul programme : pas de worker séparé.
  log('  ○ Temporal en pause : base locale. Avec Supabase (POSTGRES_URL), les workflows durables s’activent. Tout marche quand même en mode direct.');
} else if (process.env.TEMPORAL_DISABLED === 'true') {
  log('  ○ Temporal désactivé (TEMPORAL_DISABLED=true).');
} else {
  if (!(await portOpen(temporalPort, temporalHost)) && localTemporal) {
    const bin = await temporalBinary();
    if (bin) {
      run('temporal', bin, ['server', 'start-dev', '--db-filename', '.data/temporal.db', '--ui-port', '8233', '--log-level', 'error']);
      for (let i = 0; i < 30 && !(await portOpen(temporalPort, temporalHost)); i++) await wait(1000);
    }
  }
  temporalOn = await portOpen(temporalPort, temporalHost);
  if (temporalOn) {
    log(`  ✓ Port Temporal joignable (${temporalAddress})`);
    run('worker', 'npx', ['tsx', '--conditions=react-server', 'temporal/worker.ts']);
  } else if (process.env.TEMPORAL_REQUIRED === 'true') {
    failStart(`✗ Temporal obligatoire mais serveur injoignable (${temporalAddress}) ; vérifiez le CLI et TEMPORAL_ADDRESS.`);
  }
}

// Navigateur du robot Mariages.net (Chromium de Playwright), installé une seule fois.
try {
  const { chromium } = await import('playwright');
  if (existsSync(chromium.executablePath())) log('  ✓ Navigateur du robot Mariages.net prêt');
  else {
    log('  … Installation du navigateur du robot (une seule fois, environ 150 Mo)…');
    const install = spawnSync('npx', ['playwright', 'install', 'chromium'], { encoding: 'utf8' });
    log(install.status === 0 ? '  ✓ Navigateur installé' : `  ✗ Installation du navigateur impossible : ${(install.stderr || '').split('\n').slice(-2).join(' ')}`);
  }
} catch { log('  ✗ Playwright introuvable : lancez « npm install ».'); }

// 4. Application et connecteur
run('app', 'npm', ['run', 'dev']);
run('connecteur', 'npm', ['run', 'connecteur']);
const APP = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
log(`\nOuvrez ${APP} (cette adresse exacte). Ctrl+C pour tout arrêter.\n`);
if (!process.env.POSTGRES_URL) {
  log('! Base locale : vos vrais comptes, demandes et connexions Google ne sont pas ici.');
  log('  Pour les retrouver : npm run connexions, puis répondre « o » à « Base de données ».\n');
}

// 5. Tâches de fond (en production, un planificateur appelle ces mêmes routes)
async function job(name, path) {
  try {
    const response = await fetch(APP + path, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(110_000) });
    const body = await response.json().catch(() => ({}));
    if (response.ok && (body.created || body.attached || body.sent)) log(`[${name}] ${JSON.stringify(body).slice(0, 300)}`);
    else if (!response.ok && response.status !== 503) log(`[${name}] erreur ${response.status} ${body.error ?? ''}`);
  } catch { /* application en cours de démarrage */ }
}
if (process.env.CRON_SECRET) {
  const ready = async () => { for (let i = 0; i < 120; i++) { try { await fetch(APP, { signal: AbortSignal.timeout(2000) }); return; } catch { await wait(1000); } } };
  ready().then(() => {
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
}
process.on('SIGINT', () => { kids.forEach((k) => k.kill()); journal.end(); process.exit(0); });
