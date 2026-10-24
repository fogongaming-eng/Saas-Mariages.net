// Démarre tout d'un coup : secrets locaux, migrations, application et tâches de fond.
// Rien à configurer pour essayer : les secrets manquants sont créés dans .env automatiquement.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const ENV = '.env';
if (!existsSync(ENV)) writeFileSync(ENV, readFileSync('.env.example', 'utf8'), { mode: 0o600 });
const readEnv = () => Object.fromEntries(readFileSync(ENV, 'utf8').split('\n')
  .map((line) => line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean).map((m) => [m[1], m[2].replace(/^['"]|['"]$/g, '')]));

// Secrets indispensables : créés une fois, gardés ensuite (ne jamais les changer en production).
let file = readEnv();
const created = [];
for (const name of ['AUTH_SECRET', 'CRON_SECRET']) {
  if (!file[name]) {
    const value = randomBytes(32).toString('hex');
    const content = readFileSync(ENV, 'utf8');
    if (new RegExp(`^${name}=.*$`, 'm').test(content)) writeFileSync(ENV, content.replace(new RegExp(`^${name}=.*$`, 'm'), `${name}=${value}`));
    else appendFileSync(ENV, `\n${name}=${value}\n`);
    created.push(name);
  }
}
try { chmodSync(ENV, 0o600); } catch { /* Windows */ }
file = readEnv();
for (const [key, value] of Object.entries(file)) if (process.env[key] === undefined) process.env[key] = value;

const ok = (t) => console.log(`  ✓ ${t}`);
const opt = (t, fix) => console.log(`  ○ ${t}${fix ? ` — ${fix}` : ''}`);
const env = process.env;

console.log('\nAumatly — vérification\n');
if (created.length) ok(`secrets créés dans .env : ${created.join(', ')}`); else ok('secrets présents');
ok(env.POSTGRES_URL ? 'base de données : Supabase (POSTGRES_URL)' : 'base de données : locale (./.data), rien à installer');
if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) ok('Google : connexion et liaison en un clic actives');
else opt('Google non configuré', 'GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET (voir DEVELOPPEMENT.md, « Google en un clic »)');

const model = env.OLLAMA_MODEL;
if (model) {
  const url = env.OLLAMA_URL || 'http://localhost:11434';
  try {
    const tags = await (await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(3000) })).json();
    const names = (tags.models ?? []).map((x) => x.name);
    if (names.some((n) => n === model || n.startsWith(`${model}:`))) {
      ok(`IA : locale (Ollama, ${model})`);
      fetch(`${url}/api/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, prompt: '', keep_alive: '30m' }) }).catch(() => {});
    } else opt(`modèle « ${model} » introuvable dans Ollama`, `disponibles : ${names.join(', ') || 'aucun'}`);
  } catch { opt('Ollama injoignable', 'lancez l’application Ollama'); }
} else if (env.GROQ_API_KEY) ok('IA : Groq (hébergée, gratuite)');
else if (env.OPENROUTER_API_KEY) ok('IA : OpenRouter');
else if (env.ANTHROPIC_API_KEY) ok('IA : Claude');
else opt('IA non configurée', 'les modèles de réponse restent disponibles (gratuit : GROQ_API_KEY, ou OLLAMA_MODEL en local)');

if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_USERNAME) ok('Telegram en un clic'); else opt('Telegram en un clic désactivé', 'TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME');
if (env.DISCORD_CLIENT_ID && env.DISCORD_BOT_TOKEN) ok('Discord en un clic'); else opt('Discord en un clic désactivé', 'DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_BOT_TOKEN');
if (env.GMAIL_USER && env.GMAIL_APP_PASSWORD || env.BREVO_API_KEY || env.RESEND_API_KEY) ok('e-mails du service (confirmation d’adresse, mot de passe oublié)');
else opt('e-mails du service non configurés', 'en local, les liens de confirmation s’affichent dans ce terminal');

console.log('\nMigrations…');
const mig = spawnSync('npm', ['run', 'db:migrate'], { stdio: 'inherit' });
if (mig.status !== 0) { console.log('Migrations en échec : arrêt.'); process.exit(1); }
spawnSync('npm', ['run', 'db:seed'], { stdio: 'inherit' });

const run = (name, args) => {
  const child = spawn('npm', ['run', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
  const out = (d) => String(d).split('\n').filter(Boolean).forEach((l) => console.log(`[${name}] ${l}`));
  child.stdout.on('data', out); child.stderr.on('data', out);
  return child;
};
const kids = [run('app', ['dev'])];
// Connecteur autonome seulement s'il est demandé explicitement (sinon les envois partent du serveur).
if (env.CONNECTOR_MODE === 'externe') kids.push(run('connecteur', ['connecteur']));
console.log('\nOuvrez http://localhost:3000 → « Essayer sans compte ». Ctrl+C pour tout arrêter.\n');

// Tâches de fond en local (en production, un planificateur appelle ces mêmes routes) :
// relève des demandes (Gmail) toutes les 2 minutes, relances dues toutes les heures.
const APP = 'http://localhost:3000';
async function job(name, path) {
  try {
    const response = await fetch(APP + path, { headers: { authorization: `Bearer ${env.CRON_SECRET}` }, signal: AbortSignal.timeout(55_000) });
    const body = await response.json().catch(() => ({}));
    if (response.ok && (body.created || body.attached || body.sent)) console.log(`[${name}] ${JSON.stringify(body)}`);
    else if (!response.ok && response.status !== 503) console.log(`[${name}] erreur ${response.status} ${body.error ?? ''}`);
  } catch { /* application en cours de démarrage */ }
}
const ready = async () => { for (let i = 0; i < 120; i++) { try { await fetch(APP, { signal: AbortSignal.timeout(2000) }); return; } catch { await new Promise((r) => setTimeout(r, 1000)); } } };
ready().then(() => {
  job('relève', '/api/cron/boite'); setInterval(() => job('relève', '/api/cron/boite'), 2 * 60_000);
  job('relances', '/api/cron/relances'); setInterval(() => job('relances', '/api/cron/relances'), 60 * 60_000);
});
process.on('SIGINT', () => { kids.forEach((k) => k.kill()); process.exit(0); });
