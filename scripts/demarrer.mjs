// Démarre tout d'un coup : migrations, application, connecteur — et vérifie l'IA locale.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
const ok = (t) => console.log(`  ✓ ${t}`);
const ko = (t, fix) => console.log(`  ✗ ${t}${fix ? `\n      → ${fix}` : ''}`);

console.log('\nAumatly — vérification\n');
if (!process.env.CONNECTOR_SECRET) ko('CONNECTOR_SECRET absent de .env', 'ajoutez une ligne CONNECTOR_SECRET=un-secret-long'); else ok('secret du connecteur présent');

const model = process.env.OLLAMA_MODEL;
const url = process.env.OLLAMA_URL || 'http://localhost:11434';
if (!model) ko('OLLAMA_MODEL absent de .env', 'ajoutez OLLAMA_MODEL=qwen-coder-abliterated (nom exact via « ollama list »)');
else {
  try {
    const tags = await (await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(3000) })).json();
    const names = (tags.models ?? []).map((x) => x.name);
    const found = names.some((n) => n === model || n.startsWith(`${model}:`));
    if (!found) ko(`modèle « ${model} » introuvable (disponibles : ${names.join(', ') || 'aucun'})`, 'corrigez OLLAMA_MODEL dans .env');
    else {
      ok(`Ollama joignable, modèle « ${model} » présent`);
      // Préchauffage : charge le modèle en mémoire pour que la 1re réponse ne soit pas lente.
      fetch(`${url}/api/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, prompt: '', keep_alive: '30m' }) })
        .then(() => ok('modèle préchauffé (réponses rapides)')).catch(() => {});
    }
  } catch { ko('Ollama injoignable', 'lancez Ollama (application ou « ollama serve »)'); }
}

// Bilan des fonctions : ✓ active, ○ facultative et désactivée (l'application marche sans).
const opt = (t, fix) => console.log(`  ○ ${t}${fix ? ` — ${fix}` : ''}`);
console.log('');
if (process.env.POSTGRES_URL) ok('base de données : Supabase (POSTGRES_URL)'); else ok('base de données : locale (./.data), rien à installer');
if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) ok(`boîte du projet : ${process.env.GMAIL_USER} (réception des demandes + envoi)`);
else opt('boîte Gmail du projet non configurée', 'réception par « Coller un e-mail », envoi depuis la messagerie du pro (npm run cles)');
if (process.env.ANTHROPIC_API_KEY) ok('IA : Claude (ANTHROPIC_API_KEY)');
else if (model) ok('IA : locale (Ollama)'); else opt('IA non configurée', 'les modèles de réponse restent disponibles');
if (!process.env.CRON_SECRET) ko('CRON_SECRET absent de .env', 'relève et relances automatiques désactivées');
if (process.env.TELEGRAM_BOT_TOKEN) ok('Telegram en un clic : robot configuré'); else opt('Telegram en un clic non configuré', 'voir DEVELOPPEMENT.md (5 minutes, une seule fois)');
if (process.env.DISCORD_BOT_TOKEN && process.env.DISCORD_CLIENT_ID) ok('Discord en un clic : application configurée'); else opt('Discord en un clic non configuré', 'voir DEVELOPPEMENT.md (5 minutes, une seule fois)');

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
const kids = [run('app', ['dev']), run('connecteur', ['connecteur'])];
console.log('\nOuvrez http://localhost:3000 → « Essayer sans compte ». Ctrl+C pour tout arrêter.\n');

// Tâches de fond en local (en production, un planificateur appelle ces mêmes routes) :
// relève de la boîte Gmail toutes les 2 minutes, relances dues toutes les heures.
const APP = 'http://localhost:3000';
async function job(name, path) {
  try {
    const response = await fetch(APP + path, { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(55_000) });
    const body = await response.json().catch(() => ({}));
    if (response.ok && (body.created || body.attached || body.sent)) console.log(`[${name}] ${JSON.stringify(body)}`);
    else if (!response.ok && response.status !== 503) console.log(`[${name}] erreur ${response.status} ${body.error ?? ''}`);
  } catch { /* application en cours de démarrage */ }
}
if (process.env.CRON_SECRET) {
  const ready = async () => { for (let i = 0; i < 120; i++) { try { await fetch(APP, { signal: AbortSignal.timeout(2000) }); return; } catch { await new Promise((r) => setTimeout(r, 1000)); } } };
  ready().then(() => {
    if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) { job('relève', '/api/cron/boite'); setInterval(() => job('relève', '/api/cron/boite'), 2 * 60_000); }
    job('relances', '/api/cron/relances'); setInterval(() => job('relances', '/api/cron/relances'), 60 * 60_000);
    // Robot Telegram « Aumatly » en local : lit les messages reçus (liaison en un clic, consignes).
    if (process.env.TELEGRAM_BOT_TOKEN && !(process.env.BASE_URL || '').startsWith('https://')) {
      let busy = false;
      setInterval(async () => { if (busy) return; busy = true; await job('telegram', '/api/cron/telegram'); busy = false; }, 3000);
    }
  });
}
process.on('SIGINT', () => { kids.forEach((k) => k.kill()); process.exit(0); });
