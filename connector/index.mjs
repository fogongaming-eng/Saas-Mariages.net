import { createConnectorServer } from './server.mjs';
import { kind as discordKind, send as discordSend } from './adapters/discord.mjs';
import { kind as telegramKind, send as telegramSend } from './adapters/telegram.mjs';
import { kind as webhookKind, send as webhookSend } from './adapters/webhook.mjs';
import { kind as googleKind, send as googleSend } from './adapters/google.mjs';
import { kind as slackKind, send as slackSend } from './adapters/slack.mjs';
import { kind as teamsKind, send as teamsSend } from './adapters/teams.mjs';
import { kind as ntfyKind, send as ntfySend } from './adapters/ntfy.mjs';
import { kind as whatsappKind, send as whatsappSend } from './adapters/whatsapp.mjs';
import { kind as smsKind, send as smsSend } from './adapters/sms.mjs';
import { kind as emailKind, send as emailSend } from './adapters/email.mjs';

const adapters = [
  { kind: discordKind, send: discordSend },
  { kind: telegramKind, send: telegramSend },
  { kind: webhookKind, send: webhookSend },
  { kind: googleKind, send: googleSend },
  { kind: slackKind, send: slackSend },
  { kind: teamsKind, send: teamsSend },
  { kind: ntfyKind, send: ntfySend },
  { kind: whatsappKind, send: whatsappSend },
  { kind: smsKind, send: smsSend },
  { kind: emailKind, send: emailSend },
];

const secret = process.env.CONNECTOR_SECRET;
if (!secret) {
  process.stderr.write('Erreur : CONNECTOR_SECRET n\'est pas défini.\n');
  process.exit(1);
}

const port = Number(process.env.CONNECTOR_PORT) || 4710;

const server = createConnectorServer({ secret, adapters });
server.listen(port, '127.0.0.1', () => {
  console.log(`Connecteur Aumatly prêt sur http://127.0.0.1:${port} (adaptateurs : ${adapters.map(a => a.kind).join(', ')})`);
});
