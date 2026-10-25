// Liste des adaptateurs : utilisée par le serveur Aumatly (envoi direct) et par le connecteur autonome.
import * as discord from './discord.mjs';
import * as telegram from './telegram.mjs';
import * as webhook from './webhook.mjs';
import * as google from './google.mjs';
import * as slack from './slack.mjs';
import * as teams from './teams.mjs';
import * as ntfy from './ntfy.mjs';
import * as whatsapp from './whatsapp.mjs';
import * as sms from './sms.mjs';
import * as email from './email.mjs';

export const ADAPTERS = [discord, telegram, webhook, google, slack, teams, ntfy, whatsapp, sms, email].map((adapter) => ({ kind: adapter.kind, send: adapter.send }));
