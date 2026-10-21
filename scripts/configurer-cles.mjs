#!/usr/bin/env node
// Assistant de configuration des clés : ouvre la bonne page, demande la clé (saisie masquée),
// la vérifie auprès du service, puis l'enregistre dans .env (droits 600, jamais affichée).
// Usage : npm run cles

import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import readline from 'node:readline';

const ENV = '.env';
const env = existsSync(ENV) ? readFileSync(ENV, 'utf8') : '';
const values = Object.fromEntries(env.split('\n').filter((line) => /^[A-Z_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));

function open(url) {
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], () => {});
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(text); };
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

async function check(url, headers) {
  try { return (await fetch(url, { headers, signal: AbortSignal.timeout(10000) })).ok; } catch { return false; }
}

// Lancement gratuit : une seule boîte Gmail du projet reçoit les demandes et envoie les réponses.
async function gmailLoginWorks(user, pass) {
  const { ImapFlow } = await import('imapflow');
  const client = new ImapFlow({ host: 'imap.gmail.com', port: 993, secure: true, logger: false, auth: { user, pass: pass.replace(/\s/g, '') } });
  try { await client.connect(); await client.logout(); return true; } catch { return false; }
}

const steps = [
  {
    key: 'GMAIL_USER', title: 'Boîte Gmail du projet (contact, réception des demandes, envoi des réponses)', url: 'https://accounts.google.com/signup',
    help: 'Créez l’adresse du projet (ex. aumatly.contact@gmail.com), puis activez la validation en deux étapes.',
    secret: false,
    verify: async (value) => /^[a-z0-9.]+@gmail\.com$/i.test(value),
    then: async () => {
      values.SUPPORT_EMAIL ??= values.GMAIL_USER;
      console.log('  Créez maintenant un mot de passe d’application : https://myaccount.google.com/apppasswords');
      open('https://myaccount.google.com/apppasswords');
      const pass = await ask('  Mot de passe d’application (16 lettres) : ', { hidden: true });
      if (pass && await gmailLoginWorks(values.GMAIL_USER, pass)) { values.GMAIL_APP_PASSWORD = pass.replace(/\s/g, ''); console.log('  ✓ Connexion à la boîte réussie.'); }
      else console.log('  ✗ Connexion refusée : vérifiez la validation en deux étapes et le mot de passe d’application.');
    },
  },
  {
    key: 'ANTHROPIC_API_KEY', title: 'Anthropic — réponses rédigées par l’IA (facultatif, payant à l’usage)', url: 'https://console.anthropic.com/settings/keys',
    help: 'Quelques centimes par brouillon. Sans clé : modèles de réponse, ou IA locale Ollama sur votre Mac.',
    verify: (value) => check('https://api.anthropic.com/v1/models', { 'x-api-key': value, 'anthropic-version': '2023-06-01' }),
  },
];

console.log('\nConfiguration des clés Aumatly — Entrée pour passer une étape.\n');

// Base Supabase : URL de connexion construite à partir du mot de passe déjà généré.
// L'identifiant et l'hôte du pooler viennent de .env (SUPABASE_DB_USER, SUPABASE_DB_HOST) : rien de propre à un projet n'est écrit dans le code.
if (values.SUPABASE_APP_DB_PASSWORD && !values.POSTGRES_URL) {
  if (values.SUPABASE_DB_USER && values.SUPABASE_DB_HOST) {
    values.POSTGRES_URL = `postgresql://${values.SUPABASE_DB_USER}:${values.SUPABASE_APP_DB_PASSWORD}@${values.SUPABASE_DB_HOST}:6543/postgres`;
    delete values.SUPABASE_APP_DB_PASSWORD;
    console.log('✓ Base Supabase enregistrée dans POSTGRES_URL.\n');
  } else {
    console.log('○ Base Supabase : ajoutez SUPABASE_DB_USER et SUPABASE_DB_HOST dans .env (voir .env.example), puis relancez.\n');
  }
}

for (const step of steps) {
  console.log(`— ${step.title}${values[step.key] ? ' (déjà configurée)' : ''}`);
  if (values[step.key] && (await ask('Remplacer ? (o/N) ')).toLowerCase() !== 'o') { console.log(''); continue; }
  console.log(`  ${step.help}\n  Page ouverte : ${step.url}`);
  open(step.url);
  const value = await ask(step.secret === false ? '  Collez la valeur : ' : '  Collez la clé : ', { hidden: step.secret !== false });
  if (!value) { console.log('  Étape passée.\n'); continue; }
  if (await step.verify(value)) {
    values[step.key] = value;
    console.log('  ✓ Valeur acceptée.');
    await step.then?.();
  } else {
    console.log('  ✗ Valeur refusée (format ou vérification auprès du service) : rien n’a été enregistré.');
  }
  console.log('');
}

const output = Object.entries(values).map(([key, value]) => `${key}=${value}`).join('\n') + '\n';
writeFileSync(ENV, output, { mode: 0o600 });
console.log(`Terminé. Clés présentes dans ${ENV} : ${Object.keys(values).join(', ')}`);
