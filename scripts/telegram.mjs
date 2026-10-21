// Configure le robot Telegram « Aumatly » en une commande : nom, description, commandes, réception des messages.
//   npm run telegram
// En local (BASE_URL en http) : les messages sont lus par « npm run demarrer ».
// En production (BASE_URL en https) : Telegram les envoie à BASE_URL/api/telegram/webhook.
import { existsSync, readFileSync } from 'node:fs';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!/^\d+:[\w-]+$/.test(token ?? '')) {
  console.error('TELEGRAM_BOT_TOKEN absent ou invalide dans .env (voir DEVELOPPEMENT.md, « Telegram en un clic »).');
  process.exit(1);
}

async function call(method, body = {}) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!data.ok) throw new Error(`${method} : ${data.description ?? response.status}`);
  return data.result;
}

const me = await call('getMe');
console.log(`Robot trouvé : @${me.username}`);
if (process.env.TELEGRAM_BOT_USERNAME !== me.username) {
  console.log(`  → mettez TELEGRAM_BOT_USERNAME=${me.username} dans .env`);
}

await call('setMyName', { name: 'Aumatly' }).catch((e) => console.log(`  (nom inchangé : ${e.message})`));
await call('setMyShortDescription', { short_description: 'L’assistant des pros du mariage : vos demandes, réponses prêtes et relances.' });
await call('setMyDescription', { description: 'Aumatly vous prévient à chaque nouvelle demande de couple, vous montre les réponses préparées par l’IA et vos relances. Pour me relier, ouvrez Aumatly → Connexions → Telegram.' });
await call('setMyCommands', { commands: [
  { command: 'consignes', description: 'Voir vos consignes pour l’IA' },
  { command: 'oublier', description: 'Retirer une consigne (ex. /oublier 2)' },
  { command: 'aide', description: 'Aide' },
] });
console.log('Nom, description et commandes : à jour.');

const base = (process.env.BASE_URL || '').replace(/\/$/, '');
if (base.startsWith('https://')) {
  if (!process.env.TELEGRAM_WEBHOOK_SECRET) { console.error('TELEGRAM_WEBHOOK_SECRET manquant dans .env (une chaîne longue au hasard).'); process.exit(1); }
  await call('setWebhook', { url: `${base}/api/telegram/webhook`, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ['message', 'callback_query'] });
  console.log(`Production : Telegram envoie les messages à ${base}/api/telegram/webhook`);
} else {
  await call('deleteWebhook', {});
  console.log('Local : les messages sont lus par « npm run demarrer » (toutes les 3 secondes).');
}
