#!/usr/bin/env tsx
/**
 * Agent de connexion — « npm run connexions »
 * Vérifie toutes les connexions avec de vrais appels, répare seul ce qui peut l'être, puis guide pas à pas
 * (page ouverte, saisie masquée, vérification immédiate, enregistrement dans .env) pour ce qui demande un humain.
 *   --auto     : vérifier et réparer sans poser de question (utilisé par « npm run demarrer »)
 *   --discord  : lancer directement l'assistant de configuration Discord
 *   --base-externe : relier une base PostgreSQL hébergée ailleurs (par défaut : le moteur PostgreSQL d'Aumatly)
 */
import { execFile } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  STATE_LABEL, checkDiscord, checkGoogle, checkTelegram, discordRedirect, googleRedirect, runDoctor, type Check, type DoctorContext,
} from '../lib/integrations/doctor';
import { temporalIsRequired } from '../temporal/connection';
import { AUMATLY_GOOGLE_APP, googleClientConsoleUrl } from '../lib/google/app';
import {
  cleanPasted, databaseUrlAdvice, firstWorkingUrl, isDatabaseUrl, maskDatabaseUrl, needsPassword, poolerCandidates,
  supabaseProjectRef, withPassword,
} from '../lib/integrations/database-url';

const ENV_FILE = '.env';
const auto = process.argv.includes('--auto') || !process.stdin.isTTY;
// --essentiel : seulement ce sans quoi le vrai produit ne marche pas (base Supabase, Google, adresse fondateur).
// Lancé par « npm run demarrer » au premier démarrage d'un dossier, dans le Terminal.
const essentiel = process.argv.includes('--essentiel');

function readEnv(): Record<string, string> {
  if (!existsSync(ENV_FILE)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(ENV_FILE, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]!] = m[2]!.replace(/^['"]|['"]$/g, '');
  }
  return out;
}

/** Met à jour ou ajoute des lignes de .env sans toucher au reste ; droits 600 ; jamais affiché. */
function writeEnv(values: Record<string, string>) {
  let text = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${/[\s#"']/.test(value) ? JSON.stringify(value) : value}`;
    const pattern = new RegExp(`^\\s*${key}\\s*=.*$`, 'm');
    text = pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\n?$/, '\n')}${line}\n`;
  }
  writeFileSync(ENV_FILE, text);
  try { chmodSync(ENV_FILE, 0o600); } catch { /* Windows */ }
}

const open = (url: string) => execFile(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [url], () => {});

function ask(question: string, hidden = false): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (!hidden) {
      rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
      return;
    }
    // Saisie masquée : la question est écrite une fois, puis plus rien n'est réaffiché, même quand le terminal
    // redessine la ligne (collage long ou sur plusieurs lignes). Les lignes collées en trop sont ignorées.
    process.stdout.write(question);
    (rl as any)._writeToOutput = () => {};
    rl.question('', (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

/** Une connexion d'essai à la base, refermée aussitôt. */
async function tryDatabase(url: string) {
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { prepare: false, connect_timeout: 8, max: 1, onnotice: () => {} });
  try { await sql`select 1`; } finally { await sql.end({ timeout: 1 }).catch(() => {}); }
}

async function pingDatabase(env: Record<string, string | undefined>) {
  if (env.POSTGRES_URL) {
    const { default: postgres } = await import('postgres');
    const sql = postgres(env.POSTGRES_URL, { prepare: false, connect_timeout: 10, max: 1 });
    try { await sql`select 1`; } finally { await sql.end({ timeout: 2 }); }
    return;
  }
  // Base locale : si une autre fenêtre « npm run demarrer » l'a déjà ouverte, on ne la rouvre pas.
  if (!existsSync(env.PGLITE_DIR || './.data/pglite')) return;
}

const ICON: Record<Check['state'], string> = { operationnelle: '✓', facultative: '○', requise: '•', en_attente: '…', action_manuelle: '!', erreur: '✗' };

// Premier démarrage : seulement ce qui décide si le vrai produit marche ; le reste se règle plus tard (npm run connexions).
const ESSENTIAL_CHECKS = new Set(['secrets', 'adresse', 'base', 'google']);

function print(results: Check[]) {
  for (const r of results.filter((check) => !essentiel || ESSENTIAL_CHECKS.has(check.id))) {
    console.log(`  ${ICON[r.state]} ${r.label} — ${STATE_LABEL[r.state]}\n      ${r.detail}`);
    for (const fix of r.repaired ?? []) console.log(`      ↺ réparé : ${fix}`);
    if (r.todo && r.state !== 'operationnelle') console.log(`      → ${r.todo}`);
  }
}

// ── Parcours guidés (une seule fois, par le fondateur) ─────────────────────────────────────

/** Message clair pour une connexion Postgres refusée, sans jamais afficher l'adresse (elle contient le mot de passe). */
function databaseHint(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/password|authentication/i.test(message)) return 'mot de passe refusé';
  if (/ENOTFOUND|EAI_AGAIN|timeout|ECONNREFUSED|ETIMEDOUT/i.test(message)) return 'serveur injoignable (projet en pause ou connexion internet coupée)';
  return 'connexion refusée';
}

/** Une adresse ou un code mal collé arrive souvent : on repropose la saisie au lieu de passer à la suite. */
async function withRetry(step: (ctx: DoctorContext) => Promise<boolean>, ctx: DoctorContext) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (await step(ctx)) return;
    if (attempt === 3) return;
    const again = (await ask('  Réessayer ? (o/N) ')).toLowerCase();
    if (!again.startsWith('o')) return;
  }
}

async function setupDatabase(ctx: DoctorContext) {
  console.log(`
Base de données — relier Aumatly à votre base Supabase (comptes, demandes, connexions Google)
  Deux choses suffisent : l’identifiant du projet, puis le mot de passe de la base.
  L’identifiant, ce sont les 20 lettres après « /project/ » dans l’adresse de la page du projet sur supabase.com
  (la page des projets s’ouvre). Vous pouvez aussi coller l’adresse entière de cette page, ou une adresse postgresql://…
  Tout est vérifié, puis enregistré dans .env, sans jamais être affiché.`);
  open('https://supabase.com/dashboard/projects');
  await withRetry(askDatabase, ctx);
}

/** Mot de passe saisi tel quel (seulement les espaces autour : un guillemet peut en faire partie). */
async function askDatabasePassword(): Promise<string> {
  const password = (await ask('  Mot de passe de la base (rien ne s’affiche pendant la saisie, c’est normal) : ', true)).trim();
  if (!password) console.log('  ✗ Mot de passe vide : rien n’a été enregistré.');
  return password;
}

async function askDatabase(ctx: DoctorContext): Promise<boolean> {
  const pasted = cleanPasted(await ask('  Identifiant du projet Supabase (ou adresse de sa page, ou postgresql://…) : ', true));
  if (!pasted) return true; // Entrée seule : on passe
  let url: string;
  const ref = isDatabaseUrl(pasted) ? null : supabaseProjectRef(pasted);
  if (isDatabaseUrl(pasted)) {
    url = pasted;
    if (needsPassword(url)) {
      const password = await askDatabasePassword();
      if (!password) return false;
      url = withPassword(url, password);
    }
  } else if (ref) {
    console.log(`  Projet Supabase reconnu : ${ref}`);
    console.log('  Mot de passe : sur la page qui s’ouvre, « Reset database password » → « Generate a password » → copiez-le,');
    console.log('  validez « Reset password », puis collez-le ici. (Vous le connaissez ? Collez-le directement.)');
    open(`https://supabase.com/dashboard/project/${ref}/database/settings`);
    const password = await askDatabasePassword();
    if (!password) return false;
    console.log('  Recherche du serveur de votre projet…');
    const found = await firstWorkingUrl(poolerCandidates(ref, password), tryDatabase);
    if (!('url' in found)) {
      const reason = {
        mot_de_passe: 'mot de passe refusé',
        injoignable: 'serveurs Supabase injoignables (connexion internet ?)',
        projet_inconnu: 'projet introuvable ou en pause',
        autre: `connexion refusée${found.message ? ` (${found.message.slice(0, 120)})` : ''}`,
      }[found.failure];
      console.log(`  ✗ ${reason} : rien n’a été enregistré.`);
      const advice = found.failure === 'mot_de_passe'
        ? databaseUrlAdvice('', 'mot de passe refusé')
        : found.failure === 'projet_inconnu' ? 'Vérifiez l’identifiant (20 lettres) et que le projet est actif, pas « paused ».' : null;
      if (advice) console.log(`    ${advice}`);
      return false;
    }
    url = found.url;
  } else {
    console.log('  ✗ Ni un identifiant de projet (20 lettres), ni une adresse postgresql:// : rien n’a été enregistré.');
    return false;
  }
  console.log(`  Adresse reçue : ${maskDatabaseUrl(url)}`);
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { prepare: false, connect_timeout: 10, max: 1 });
  try {
    await sql`select 1`;
    const [table] = await sql<{ present: boolean }[]>`select to_regclass('public.users') is not null as present`;
    let summary = 'base vide : les tables seront créées au démarrage.';
    if (table?.present) {
      const [row] = await sql<{ accounts: number }[]>`select count(*)::int as accounts from users where deleted_at is null`;
      summary = `${row?.accounts ?? 0} compte(s) Aumatly retrouvé(s).`;
    }
    writeEnv({ POSTGRES_URL: url });
    ctx.env.POSTGRES_URL = url;
    console.log(`  ✓ Base joignable : ${summary}`);
    return true;
  } catch (error) {
    const hint = databaseHint(error);
    console.log(`  ✗ ${hint} : rien n’a été enregistré.`);
    const advice = databaseUrlAdvice(url, hint);
    if (advice) console.log(`    ${advice}`);
    return false;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}

async function setupGoogle(ctx: DoctorContext) {
  const known = AUMATLY_GOOGLE_APP.clientId;
  console.log(`
Google — l’application Google d’Aumatly (projet « ${AUMATLY_GOOGLE_APP.project} », « ${AUMATLY_GOOGLE_APP.clientName} »)
  Son ID client est déjà connu : il ne manque que son code secret, à créer une fois.
  1. La page de « ${AUMATLY_GOOGLE_APP.clientName} » s’ouvre dans votre navigateur (connectez-vous à Google si besoin).
  2. Dans « Codes secrets du client », cliquez sur « Ajouter un code secret », puis copiez le code affiché
     (il commence par GOCSPX-). Google ne le montre qu’une fois ; les anciens codes restent valables.
  3. Collez-le ci-dessous. Il est vérifié auprès de Google, puis enregistré dans .env sans jamais être affiché.
  Adresse de retour qui doit figurer dans le client : ${googleRedirect(ctx.env)}`);
  open(googleClientConsoleUrl(known));
  await withRetry((context) => askGoogle(context, known), ctx);
}

async function askGoogle(ctx: DoctorContext, knownId?: string): Promise<boolean> {
  let id = knownId ?? '';
  if (!id) {
    id = cleanPasted(await ask('  ID client (…apps.googleusercontent.com) : '));
    if (!id) return true; // Entrée seule : on passe
    if (!/\.apps\.googleusercontent\.com$/.test(id)) {
      console.log('  ✗ Un ID client se termine par « .apps.googleusercontent.com » : rien n’a été enregistré.');
      return false;
    }
  }
  const secret = cleanPasted(await ask('  Code secret du client (GOCSPX-…, rien ne s’affiche pendant la saisie, c’est normal) : ', true));
  if (!secret) {
    console.log('  ✗ Code secret vide : rien n’a été enregistré.');
    return false;
  }
  const env = { ...ctx.env, GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret };
  const verdict = await checkGoogle({ ...ctx, env });
  if (verdict.state === 'operationnelle' || verdict.state === 'action_manuelle') {
    writeEnv({ GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
    Object.assign(ctx.env, { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
    console.log(`  ✓ Google reconnaît le code secret : enregistré. ${verdict.state === 'action_manuelle' ? verdict.todo : ''}`);
    return true;
  }
  console.log(`  ✗ ${verdict.detail} Rien n’a été enregistré.`);
  if (/invalid_client|client/i.test(verdict.detail)) console.log('    Vérifiez que le code vient bien de « ' + AUMATLY_GOOGLE_APP.clientName + ' » (projet ' + AUMATLY_GOOGLE_APP.project + ').');
  return false;
}

async function setupTelegram(ctx: DoctorContext) {
  console.log(`
Telegram — créer le robot Aumatly (une seule fois, 2 minutes)
  1. Dans Telegram (la page s’ouvre), écrivez à @BotFather : /newbot
  2. Nom : Aumatly   —   identifiant : par exemple AumatlyPiloteBot (doit finir par « bot »)
  3. @BotFather répond avec un jeton (123456:ABC…) : copiez-le ci-dessous.`);
  open('https://t.me/BotFather');
  const token = await ask('  Jeton du robot : ', true);
  if (!token) return;
  const verdict = await checkTelegram({ ...ctx, env: { ...ctx.env, TELEGRAM_BOT_TOKEN: token } });
  if (verdict.state === 'operationnelle') {
    writeEnv({ TELEGRAM_BOT_TOKEN: token });
    ctx.env.TELEGRAM_BOT_TOKEN = token;
    console.log(`  ✓ ${verdict.detail}`);
    for (const fix of verdict.repaired ?? []) console.log(`  ↺ ${fix}`);
  } else console.log(`  ✗ ${verdict.detail} Rien n’a été enregistré.`);
}

async function setupDiscord(ctx: DoctorContext) {
  console.log(`
Discord — configuration d’Aumatly (une seule fois)
  1. Connectez-vous au Developer Portal qui s’ouvre et créez l’application « Aumatly » si nécessaire.
     Cette connexion au portail ne revient pas automatiquement sur le site Aumatly.
  2. L’agent vous demande les valeurs affichées par Discord ; les secrets sont saisis sans être affichés.
  3. L’agent les vérifie, les enregistre dans .env avec des droits privés et configure l’adresse de retour : ${discordRedirect(ctx.env)}
  4. Après l’enregistrement, redémarrez Aumatly pour charger les identifiants, puis le bouton « Connecter » lancera l’autorisation utilisateur.`);
  open('https://discord.com/developers/applications');
  const id = await ask('  APPLICATION ID : ');
  if (!id) return;
  const secret = await ask('  CLIENT SECRET : ', true);
  const token = await ask('  Jeton du robot : ', true);
  const values = { DISCORD_CLIENT_ID: id, DISCORD_CLIENT_SECRET: secret, DISCORD_BOT_TOKEN: token };
  const verdict = await checkDiscord({ ...ctx, env: { ...ctx.env, ...values } });
  if (verdict.state === 'operationnelle' || verdict.state === 'action_manuelle') {
    writeEnv(values);
    Object.assign(ctx.env, values);
    console.log(`  ✓ ${verdict.detail}${verdict.state === 'action_manuelle' ? `\n  ! ${verdict.todo}` : ''}`);
    console.log('  ↻ Redémarrez le serveur Aumatly pour charger les identifiants enregistrés ; la connexion du prestataire se fera ensuite depuis Connexions.');
  } else console.log(`  ✗ ${verdict.detail} Rien n’a été enregistré.`);
}

async function setupMariagesSession(env: Record<string, string | undefined>) {
  const profileDir = env.MARIAGES_PROFILE_DIR || join(homedir(), '.aumatly', 'mariages-net');
  mkdirSync(profileDir, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') chmodSync(profileDir, 0o700);
  const { chromium } = await import('playwright');
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    viewport: { width: 1280, height: 860 },
    locale: 'fr-FR',
    args: ['--disable-save-password-bubble'],
  });
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto('https://www.mariages.net/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
    console.log('\nMariages.net est ouvert dans Chromium. Connectez-vous vous-même dans cette fenêtre.');
    console.log('Aumatly ne lit ni ne saisit vos identifiants. Si une vérification humaine apparaît, terminez-la vous-même.');
    console.log('Quand vous êtes prêt, revenez ici et appuyez sur Entrée pour fermer Chromium et conserver la session locale.');
    await ask('Appuyez sur Entrée après votre connexion (ou Ctrl+C pour annuler) : ');
  } finally {
    await context.close();
  }
  console.log('Fenêtre fermée. Le robot réutilisera ce profil local lors d’un envoi validé ; aucun envoi n’a été effectué.');
}

// ── Programme ───────────────────────────────────────────────────────────────────────────────

async function main() {
  const env: Record<string, string | undefined> = { ...readEnv() };
  if (process.env.AUMATLY_DEMARRAGE) env.AUMATLY_DEMARRAGE = process.env.AUMATLY_DEMARRAGE;
  const ctx: DoctorContext = { env, writeEnv, repair: true, pingDatabase: () => pingDatabase(env) };

  console.log('\nAumatly — agent de connexion\n');
  let results = await runDoctor(ctx);
  print(results);

  if (!auto) {
    const startingDatabase = env.POSTGRES_URL;
    const todo = results.filter((r) => ['requise', 'erreur'].includes(r.state));
    const guided: Record<string, (ctx: DoctorContext) => Promise<void>> = essentiel
      ? { google: setupGoogle }
      : { google: setupGoogle, telegram: setupTelegram, discord: setupDiscord };
    const discordOnly = process.argv.includes('--discord');
    if (discordOnly) await guided.discord!(ctx);
    // La base est le moteur PostgreSQL d'Aumatly (« npm run demarrer » le crée et le démarre). Une base hébergée
    // ailleurs reste possible, en option avancée : jamais proposée au premier démarrage.
    if (!essentiel && !discordOnly && process.argv.includes('--base-externe')) await setupDatabase(ctx);
    for (const item of todo.filter((r) => guided[r.id] && !(discordOnly && r.id === 'discord'))) {
      // Au démarrage, l'assistant n'est lancé que parce que Google manque : on y va directement, sans question
      // oui/non (où un code collé par erreur s'afficherait en clair).
      if (essentiel && item.id === 'google') { await setupGoogle(ctx); continue; }
      const answer = (await ask(`\n${item.label} : on le configure maintenant ? (o/N) `)).toLowerCase();
      if (answer.startsWith('o')) await guided[item.id]!(ctx);
    }
    const robot = results.find((result) => result.id === 'robot');
    if (!essentiel && robot?.state !== 'erreur') {
      const answer = (await ask('\nMariages.net : ouvrir Chromium pour préparer votre session locale ? (o/N) ')).toLowerCase();
      if (answer.startsWith('o')) await setupMariagesSession(env);
    }
    if (!env.ADMIN_EMAILS) {
      const email = await ask('\nVotre adresse de connexion à Aumatly (pour l’Espace fondateur, Entrée pour passer) : ');
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { writeEnv({ ADMIN_EMAILS: email.toLowerCase() }); env.ADMIN_EMAILS = email.toLowerCase(); console.log('  ✓ Espace fondateur activé pour cette adresse.'); }
    }
    if (todo.length || env.POSTGRES_URL !== startingDatabase) {
      console.log('\nNouveau bilan :\n');
      results = await runDoctor({ ...ctx, repair: false });
      print(results);
    }
  }

  const blocking = results.filter((r) => r.state === 'erreur');
  console.log(blocking.length ? `\n${blocking.length} point(s) à corriger ci-dessus.` : '\nTout ce qui est configuré fonctionne.');
  if (auto && results.some((r) => r.state === 'requise')) console.log('Pour configurer le reste en quelques minutes : npm run connexions');
  console.log('');
  if (auto && temporalIsRequired(env) && results.some((r) => r.id === 'temporal' && r.state !== 'operationnelle')) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((error) => { console.error('Agent de connexion :', error instanceof Error ? error.message : error); process.exit(1); });
