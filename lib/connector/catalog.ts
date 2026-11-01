// Catalogue des connexions proposées dans l'interface : une seule source pour les cartes, les champs et la validation.

export type Field = { name: string; label: string; secret?: boolean; placeholder?: string; optional?: boolean; pattern?: RegExp; error?: string };
export type Connection = {
  kind: string;
  label: string;
  group: 'messagerie' | 'google' | 'automatisation';
  tagline: string;
  cost: 'Gratuit' | 'Gratuit (quota)' | 'Payant à l’usage';
  steps: string[];
  fields: Field[];
  setupUrl?: string;
  /** Liaison par bouton : aucun champ à remplir à la main (les champs restent pour la méthode manuelle). */
  oneClick?: 'google' | 'telegram' | 'discord';
  hint: (config: Record<string, string>) => string;
};

export const CATALOG: Connection[] = [
  {
    kind: 'ntfy', label: 'Notification téléphone (ntfy)', group: 'messagerie', cost: 'Gratuit',
    tagline: 'Une notification push sur votre téléphone, sans compte à créer.',
    steps: ['Installez l’application gratuite « ntfy » (iPhone ou Android).', 'Inventez un nom de canal secret (ex. aumatly-camille-7391) et abonnez-vous-y dans l’application.', 'Collez ce même nom ci-dessous.'],
    fields: [{ name: 'topic', label: 'Nom du canal', placeholder: 'aumatly-camille-7391', pattern: /^[\w-]{6,64}$/, error: 'Nom de canal invalide : 6 à 64 caractères (lettres, chiffres, tirets).' }],
    hint: (c) => `Canal ${c.topic}`,
  },
  {
    kind: 'discord', label: 'Discord', group: 'messagerie', cost: 'Gratuit', oneClick: 'discord',
    tagline: 'Choisissez les salons où recevoir vos notifications après avoir autorisé votre serveur Discord.',
    steps: ['Cliquez sur « Connecter Discord » et choisissez votre serveur.', 'Aumatly recense vos salons ; choisissez ensuite où envoyer chaque type d’information.'],
    fields: [{ name: 'webhookUrl', label: 'Adresse du webhook (méthode manuelle)', secret: true, placeholder: 'https://discord.com/api/webhooks/…', pattern: /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/, error: 'Adresse de webhook Discord invalide (https://discord.com/api/webhooks/…).' }],
    hint: () => 'Salon Discord',
  },
  {
    kind: 'telegram', label: 'Telegram', group: 'messagerie', cost: 'Gratuit', oneClick: 'telegram',
    tagline: 'Un message à chaque demande, et vos consignes pour l’IA en une phrase.',
    steps: ['Dans Telegram, écrivez à @BotFather : /newbot, puis copiez le jeton.', 'Envoyez un message à votre bot, puis relevez votre identifiant via @userinfobot.'],
    fields: [
      { name: 'botToken', label: 'Jeton du bot', secret: true, placeholder: '123456:ABC…', pattern: /^\d+:[\w-]+$/, error: 'Jeton de bot Telegram invalide (format 123456:ABC…).' },
      { name: 'chatId', label: 'Identifiant de discussion', placeholder: '123456789', pattern: /^-?\d+$|^@\w{4,}$/, error: 'Identifiant de discussion Telegram invalide (nombre ou @canal).' },
    ],
    hint: (c) => `Discussion ${c.chatId}`,
  },
  {
    kind: 'slack', label: 'Slack', group: 'messagerie', cost: 'Gratuit',
    tagline: 'Un message dans le canal Slack de votre équipe.',
    steps: ['Sur api.slack.com/apps : créez une application → Incoming Webhooks → activez-les.', 'Ajoutez un webhook à votre canal et copiez l’URL.'],
    fields: [{ name: 'webhookUrl', label: 'Adresse du webhook', placeholder: 'https://hooks.slack.com/services/…', pattern: /^https:\/\/hooks\.slack\.com\/services\/[\w/]+$/, error: 'Adresse de webhook Slack invalide (https://hooks.slack.com/services/…).' }],
    hint: () => 'Canal Slack',
  },
  {
    kind: 'teams', label: 'Microsoft Teams', group: 'messagerie', cost: 'Gratuit',
    tagline: 'Un message dans un canal Teams via un workflow créé dans votre espace Microsoft.',
    steps: ['Ouvrez Teams Workflows et créez « When a Teams webhook request is received ».', 'Microsoft génère une URL secrète liée à votre compte ; saisissez-la dans le champ masqué ci-dessous.'],
    setupUrl: 'https://teams.microsoft.com/v2/',
    fields: [{ name: 'webhookUrl', label: 'Adresse secrète du workflow Teams', secret: true, placeholder: 'https://….webhook.office.com/…', pattern: /^https:\/\/[\w.-]+\.(webhook\.office\.com|logic\.azure\.com|powerplatform\.com|office\.com)\//i, error: 'Adresse de webhook Teams invalide.' }],
    hint: () => 'Canal Teams',
  },
  {
    kind: 'whatsapp', label: 'WhatsApp', group: 'messagerie', cost: 'Gratuit (quota)',
    tagline: 'Un message WhatsApp via l’API Cloud de Meta.',
    steps: ['Créez une application « Business » sur developers.facebook.com et ajoutez le produit WhatsApp.', 'Relevez le jeton d’accès, l’identifiant du numéro d’envoi et ajoutez votre numéro comme destinataire de test.', 'Format du numéro : indicatif sans « + » (ex. 33612345678). Le message libre n’arrive que si vous avez écrit au numéro d’envoi dans les 24 h.'],
    fields: [
      { name: 'accessToken', label: 'Jeton d’accès', secret: true, pattern: /^\S{10,}$/, error: 'Jeton d’accès WhatsApp manquant.' },
      { name: 'phoneNumberId', label: 'Identifiant du numéro d’envoi', placeholder: '123456789012345', pattern: /^\d{6,20}$/, error: 'Identifiant du numéro invalide (chiffres uniquement).' },
      { name: 'to', label: 'Votre numéro', placeholder: '33612345678', pattern: /^\d{8,15}$/, error: 'Numéro invalide : indicatif + numéro, sans « + » ni espaces.' },
    ],
    hint: (c) => `+${c.to}`,
  },
  {
    kind: 'sms', label: 'SMS (Twilio)', group: 'messagerie', cost: 'Payant à l’usage',
    tagline: 'Un SMS sur votre téléphone (quelques centimes par message).',
    steps: ['Créez un compte sur twilio.com et achetez un numéro d’envoi.', 'Relevez Account SID et Auth Token sur le tableau de bord.'],
    fields: [
      { name: 'accountSid', label: 'Account SID', placeholder: 'AC…', pattern: /^AC\w{20,}$/, error: 'Account SID invalide (commence par AC).' },
      { name: 'authToken', label: 'Auth Token', secret: true, pattern: /^\S{8,}$/, error: 'Auth Token manquant.' },
      { name: 'from', label: 'Numéro Twilio d’envoi', placeholder: '+15005550006', pattern: /^\+\d{8,15}$/, error: 'Numéro d’envoi invalide (format +33…).' },
      { name: 'to', label: 'Votre numéro', placeholder: '+33612345678', pattern: /^\+\d{8,15}$/, error: 'Votre numéro doit être au format +33612345678.' },
    ],
    hint: (c) => c.to,
  },
  {
    kind: 'email', label: 'E-mail récapitulatif (Resend)', group: 'messagerie', cost: 'Gratuit (quota)',
    tagline: 'Chaque récapitulatif dans votre boîte mail (3 000 e-mails/mois offerts).',
    steps: ['Créez un compte gratuit sur resend.com et une clé d’API.', 'Indiquez l’adresse d’envoi (domaine vérifié, ou onboarding@resend.dev pour tester) et l’adresse qui reçoit.'],
    fields: [
      { name: 'apiKey', label: 'Clé d’API', secret: true, placeholder: 're_…', pattern: /^\S{8,}$/, error: 'Clé d’API manquante.' },
      { name: 'from', label: 'Adresse d’envoi', placeholder: 'Aumatly <onboarding@resend.dev>', pattern: /^[^<>@\s][^<>@]*<[^\s@<>]+@[^\s@<>]+\.\w+>$|^[^\s@<>]+@[^\s@<>]+\.\w+$/, error: 'Adresse d’envoi invalide.' },
      { name: 'to', label: 'Adresse qui reçoit', placeholder: 'vous@exemple.fr', pattern: /^[^\s@<>]+@[^\s@<>]+\.\w+$/, error: 'Adresse de réception invalide.' },
    ],
    hint: (c) => c.to,
  },
  {
    kind: 'google', label: 'Google (Gmail, Agenda, Sheets, Docs, Drive)', group: 'google', cost: 'Gratuit',
    tagline: 'Gmail trié, Agenda, Sheets, Docs et Drive reliés en une seule autorisation.',
    oneClick: 'google',
    steps: ['Cliquez sur « Connecter mon compte Google » : Gmail, Agenda, Sheets, Docs et Drive sont reliés en une fois.', 'Choisissez votre compte sur la page de Google et acceptez : rien à copier.'],
    fields: [
      { name: 'clientId', label: 'clientId', pattern: /\S/, error: 'clientId manquant.' },
      { name: 'clientSecret', label: 'clientSecret', secret: true, pattern: /\S/, error: 'clientSecret manquant.' },
      { name: 'refreshToken', label: 'refreshToken', secret: true, pattern: /\S/, error: 'refreshToken manquant.' },
      { name: 'calendarId', label: 'Agenda (« primary » ou adresse)', placeholder: 'primary', optional: true },
      { name: 'spreadsheetId', label: 'Tableur Sheets (adresse ou identifiant)', optional: true },
      { name: 'sheetName', label: 'Onglet (défaut « Demandes »)', placeholder: 'Demandes', optional: true },
      { name: 'documentId', label: 'Document Docs (adresse ou identifiant)', optional: true },
    ],
    hint: (c) => [c.calendarId && 'Agenda', c.spreadsheetId && 'Sheets', c.documentId && 'Docs'].filter(Boolean).join(' + '),
  },
  {
    kind: 'webhook', label: 'Make, Zapier, n8n (webhook)', group: 'automatisation', cost: 'Gratuit',
    tagline: 'Relie n’importe quel autre outil : tableur, CRM, Notion, Airtable, SMS…',
    steps: ['Dans Make, Zapier ou n8n, créez un scénario qui démarre par « Webhook ».', 'Collez son adresse ci-dessous. Chaque événement lui est envoyé (signé si vous indiquez un secret).'],
    fields: [
      { name: 'url', label: 'Adresse (https)', placeholder: 'https://…', pattern: /^https:\/\/|^http:\/\/localhost(:\d+)?(\/|$)/, error: 'Adresse invalide : https:// requis.' },
      { name: 'secret', label: 'Secret de signature', secret: true, optional: true },
    ],
    hint: (c) => { try { return new URL(c.url!).host; } catch { return 'Webhook'; } },
  },
];

export const GROUP_LABELS: Record<Connection['group'], string> = { messagerie: 'Être prévenu', google: 'Google', automatisation: 'Automatisation' };
