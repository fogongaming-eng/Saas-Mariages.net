import {
  pgTable,
  serial,
  varchar,
  text,
  timestamp,
  integer,
  boolean,
  date,
  jsonb,
  uniqueIndex,
  index,
  bigint,
  customType,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Fichiers (modèles Word, devis générés) : octets en base, 5 Mo maximum, jamais servis sans contrôle d'équipe.
const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => (Buffer.isBuffer(value) ? value : Buffer.from(value)),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }),
  email: varchar('email', { length: 255 }).notNull().unique(),
  // Adresse confirmée (lien reçu par e-mail, ou compte Google). Géré par Better Auth.
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  // Ancien mot de passe (avant Better Auth) : recopié dans `accounts` par la migration 0004, plus utilisé.
  passwordHash: text('password_hash'),
  role: varchar('role', { length: 20 }).notNull().default('member'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  deletedAt: timestamp('deleted_at'),
});

// ── Better Auth : sessions, comptes de connexion (mot de passe, Google…), jetons de vérification ──
export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  ipAddress: varchar('ip_address', { length: 45 }),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => [index('sessions_user_idx').on(t.userId)]);

export const accounts = pgTable('accounts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  // « credential » = e-mail + mot de passe ; sinon le fournisseur (google, microsoft, apple…).
  providerId: varchar('provider_id', { length: 40 }).notNull(),
  accountId: text('account_id').notNull(),
  password: text('password'),
  // Jetons du fournisseur, chiffrés par Better Auth (encryptOAuthTokens).
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
  scope: text('scope'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => [index('accounts_user_idx').on(t.userId), uniqueIndex('accounts_provider_account_idx').on(t.providerId, t.accountId)]);

export const verifications = pgTable('verifications', {
  id: serial('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => [index('verifications_identifier_idx').on(t.identifier)]);

// Limitation du nombre d'essais (connexion, inscription, mot de passe oublié), partagée entre serveurs.
export const rateLimits = pgTable('rate_limits', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  stripeCustomerId: text('stripe_customer_id').unique(),
  stripeSubscriptionId: text('stripe_subscription_id').unique(),
  stripeProductId: text('stripe_product_id'),
  planName: varchar('plan_name', { length: 50 }),
  subscriptionStatus: varchar('subscription_status', { length: 20 }),
  // Adresse de réception des demandes : <jeton>@domaine ou URL de webhook.
  inboundToken: varchar('inbound_token', { length: 32 }).unique(),
  // Automatisations
  autoDraft: boolean('auto_draft').notNull().default(true),
  autoFollowUp: boolean('auto_follow_up').notNull().default(false),
  // Envoi automatique de la première réponse (e-mail) quand l’IA est sûre d’elle.
  autoReply: boolean('auto_reply').notNull().default(false),
  followUpDays: jsonb('follow_up_days').$type<number[]>().notNull().default([3, 7]),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
});

/** Ce qu'Aumatly a créé ou relevé chez Google pour une demande (jamais en double). */
export type LeadGoogle = {
  eventId?: string; // option d'agenda
  calendarId?: string;
  sheetRow?: number | boolean; // ligne du tableur de suivi (true = ajoutée, numéro inconnu)
  busy?: string[]; // ce que l'agenda du pro contient déjà ce jour-là
  threadId?: string; // conversation Gmail d'origine (les réponses y sont rangées)
  messageId?: string; // Message-ID de l'e-mail d'origine (In-Reply-To)
  replyTo?: string; // adresse de réponse indiquée par l'e-mail d'origine
  subject?: string; // objet d'origine (pour « Re: »)
  outThreadId?: string; // conversation Gmail ouverte par la première réponse envoyée depuis Aumatly
  outMessageId?: string;
  outSubject?: string;
};

export const LEAD_STATUSES = ['nouveau', 'repondu', 'rdv', 'devis', 'gagne', 'perdu'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const leads = pgTable(
  'leads',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    coupleName: varchar('couple_name', { length: 160 }).notNull(),
    email: varchar('email', { length: 255 }),
    phone: varchar('phone', { length: 40 }),
    // Numéro au format international (+33612345678) : sert à reconnaître le couple quand il appelle.
    phoneE164: varchar('phone_e164', { length: 20 }),
    weddingDate: date('wedding_date'),
    guests: integer('guests'),
    location: varchar('location', { length: 200 }),
    budget: integer('budget'),
    message: text('message'),
    source: varchar('source', { length: 20 }).notNull().default('manuel'),
    externalId: varchar('external_id', { length: 255 }),
    status: varchar('status', { length: 20 }).$type<LeadStatus>().notNull().default('nouveau'),
    signedAmount: integer('signed_amount'),
    dateConflict: boolean('date_conflict').notNull().default(false),
    followUpCount: integer('follow_up_count').notNull().default(0),
    nextFollowUpAt: timestamp('next_follow_up_at'),
    firstResponseAt: timestamp('first_response_at'),
    lastContactAt: timestamp('last_contact_at'),
    notes: text('notes'),
    // Éléments créés chez Google pour cette demande (pour ne jamais les créer deux fois).
    google: jsonb('google').$type<LeadGoogle>().notNull().default({}),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('leads_team_status_idx').on(t.teamId, t.status),
    index('leads_team_phone_idx').on(t.teamId, t.phoneE164),
    uniqueIndex('leads_team_external_idx').on(t.teamId, t.externalId),
  ]
);

export const leadMessages = pgTable(
  'lead_messages',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    leadId: integer('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    // received = message du couple, draft = brouillon à valider, sent = envoyé par le pro
    kind: varchar('kind', { length: 10 }).$type<'received' | 'draft' | 'sent'>().notNull(),
    subject: varchar('subject', { length: 255 }),
    body: text('body').notNull(),
    aiGenerated: boolean('ai_generated').notNull().default(false),
    isFollowUp: boolean('is_follow_up').notNull().default(false),
    // Identifiant de l'e-mail d'origine : un même e-mail reçu deux fois n'est enregistré qu'une fois.
    externalId: varchar('external_id', { length: 255 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('lead_messages_lead_idx').on(t.leadId), uniqueIndex('lead_messages_team_external_idx').on(t.teamId, t.externalId)]
);

// Destinations du connecteur : où prévenir le professionnel (Discord, Telegram, webhook, Google…).
export const destinations = pgTable('destinations', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  kind: varchar('kind', { length: 24 }).notNull(),
  label: varchar('label', { length: 100 }).notNull(),
  config: jsonb('config').$type<Record<string, string>>().notNull().default({}),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Boîte « À traiter » : une notification par événement ; le pro génère une réponse IA, répond, ou ferme (✕) pour plus tard.
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    leadId: integer('lead_id').references(() => leads.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 20 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body').notNull(),
    // open = à traiter, later = fermée (✕) pour répondre plus tard, done = traitée
    status: varchar('status', { length: 10 }).$type<'open' | 'later' | 'done'>().notNull().default('open'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [index('notifications_team_status_idx').on(t.teamId, t.status)]
);

// Rapports périodiques (indicateurs, critères évalués, diagnostic) établis automatiquement.
export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    metrics: jsonb('metrics').$type<Record<string, unknown>>().notNull(),
    criteria: jsonb('criteria').$type<Record<string, unknown>[]>().notNull(),
    diagnosis: jsonb('diagnosis').$type<{ works: string[]; fails: string[]; actions: string[] }>().notNull(),
    suggestedTargets: jsonb('suggested_targets').$type<Record<string, number>>().notNull(),
    narrative: text('narrative'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('reports_team_idx').on(t.teamId, t.createdAt)]
);

// Accès de l'application mobile Aumatly (identification des appels) : un jeton par téléphone, révocable.
export const deviceTokens = pgTable('device_tokens', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  label: varchar('label', { length: 100 }).notNull(),
  // Seule l'empreinte SHA-256 est gardée : le jeton n'est montré qu'une fois.
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  lastUsedAt: timestamp('last_used_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Appairage d'un téléphone : code court (QR ou saisie), valable 10 minutes, utilisable une seule fois.
export const devicePairings = pgTable('device_pairings', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  codeHash: varchar('code_hash', { length: 64 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// Appels signalés par l'application mobile : affichés en direct dans l'espace web et sur la fiche du couple.
export const callEvents = pgTable(
  'call_events',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    leadId: integer('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    deviceId: integer('device_id').references(() => deviceTokens.id, { onDelete: 'set null' }),
    number: varchar('number', { length: 20 }).notNull(),
    // sonne = appel entrant, decroche = appel pris, termine = raccroché
    state: varchar('state', { length: 12 }).$type<'sonne' | 'decroche' | 'termine'>().notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => [index('call_events_team_idx').on(t.teamId, t.createdAt), index('call_events_lead_idx').on(t.leadId)]
);

// ── Devis ───────────────────────────────────────────────────────────────────────────────────
// Catalogue du prestataire : la SEULE source des prix d'un devis (jamais l'IA).
export const priceItems = pgTable('price_items', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 160 }).notNull(),
  description: text('description'),
  unit: varchar('unit', { length: 20 }).$type<'forfait' | 'heure' | 'jour' | 'personne' | 'unité'>().notNull().default('forfait'),
  priceCents: integer('price_cents').notNull(), // prix unitaire HT en centimes
  vatRate: integer('vat_rate').notNull().default(2000), // TVA en centièmes de % (2000 = 20 %)
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [index('price_items_team_idx').on(t.teamId)]);

// Modèle Word du prestataire (sa mise en page), rempli pour chaque devis.
export const documentTemplates = pgTable('document_templates', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 120 }).notNull(),
  filename: varchar('filename', { length: 160 }).notNull(),
  content: bytea('content').notNull(),
  fields: jsonb('fields').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [index('document_templates_team_idx').on(t.teamId)]);

export type QuoteLine = { itemId: number | null; name: string; description: string | null; unit: string; quantity: number; unitPriceCents: number; vatRate: number };
export type QuoteTotals = { htCents: number; discountCents: number; netHtCents: number; vatCents: number; ttcCents: number; depositCents: number; byRate: { vatRate: number; baseCents: number; vatCents: number }[] };

export const quotes = pgTable('quotes', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  leadId: integer('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  templateId: integer('template_id').references(() => documentTemplates.id, { onDelete: 'set null' }),
  number: varchar('number', { length: 32 }).notNull(),
  lines: jsonb('lines').$type<QuoteLine[]>().notNull(),
  discountCents: integer('discount_cents').notNull().default(0),
  depositPercent: integer('deposit_percent').notNull().default(0),
  validUntil: date('valid_until').notNull(),
  totals: jsonb('totals').$type<QuoteTotals>().notNull(),
  filename: varchar('filename', { length: 160 }).notNull(),
  file: bytea('file').notNull(),
  status: varchar('status', { length: 12 }).$type<'pret' | 'envoye'>().notNull().default('pret'),
  sentAt: timestamp('sent_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [index('quotes_lead_idx').on(t.leadId), uniqueIndex('quotes_team_number_idx').on(t.teamId, t.number)]);

// Retours des prestataires (idée, problème) : lus par l'équipe produit, agents compris, pour faire
// évoluer Aumatly. Jamais de donnée Gmail ici : seulement ce que le prestataire écrit lui-même.
export const FEEDBACK_KINDS = ['idee', 'probleme'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_STATUSES = ['nouveau', 'pris_en_charge', 'livre', 'refuse'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export const feedback = pgTable('feedback', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  kind: varchar('kind', { length: 20 }).$type<FeedbackKind>().notNull(),
  message: text('message').notNull(),
  page: varchar('page', { length: 200 }),
  status: varchar('status', { length: 20 }).$type<FeedbackStatus>().notNull().default('nouveau'),
  agentNote: text('agent_note'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (t) => [index('feedback_status_idx').on(t.status, t.createdAt), index('feedback_team_idx').on(t.teamId)]);

// Erreurs serveur regroupées (sans contenu de requête ni donnée personnelle) : signal pour les agents.
export const errorEvents = pgTable('error_events', {
  id: serial('id').primaryKey(),
  fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
  route: varchar('route', { length: 200 }).notNull(),
  kind: varchar('kind', { length: 40 }).notNull(),
  message: varchar('message', { length: 300 }).notNull(),
  count: integer('count').notNull().default(1),
  firstAt: timestamp('first_at').notNull().defaultNow(),
  lastAt: timestamp('last_at').notNull().defaultNow(),
}, (t) => [uniqueIndex('error_events_fingerprint_idx').on(t.fingerprint), index('error_events_last_idx').on(t.lastAt)]);

export type Feedback = typeof feedback.$inferSelect;
export type ErrorEvent = typeof errorEvents.$inferSelect;

export const templates = pgTable('templates', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 100 }).notNull(),
  kind: varchar('kind', { length: 20 }).$type<'reponse' | 'relance'>().notNull().default('reponse'),
  subject: varchar('subject', { length: 255 }).notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const businessProfiles = pgTable('business_profiles', {
  teamId: integer('team_id').primaryKey().references(() => teams.id, { onDelete: 'cascade' }),
  trade: varchar('trade', { length: 100 }),
  city: varchar('city', { length: 100 }),
  serviceArea: varchar('service_area', { length: 200 }),
  description: text('description'),
  offers: text('offers'),
  pricing: text('pricing'),
  tone: varchar('tone', { length: 20 }).notNull().default('chaleureux'),
  signature: text('signature'),
  replyEmail: varchar('reply_email', { length: 255 }),
  // Critères d'évaluation fixés par le pro : objectifs chiffrés + consignes libres pour l'IA.
  evaluation: jsonb('evaluation').$type<{ targets?: Record<string, number>; notes?: string }>().notNull().default({}),
  // Devis : validité (jours), acompte demandé (%), préfixe de numérotation.
  quoteValidityDays: integer('quote_validity_days').notNull().default(30),
  quoteDepositPercent: integer('quote_deposit_percent').notNull().default(30),
  quotePrefix: varchar('quote_prefix', { length: 12 }).notNull().default('D'),
  // Mentions obligatoires imprimées sur les devis : raison sociale, adresse, SIRET, n° de TVA, conditions.
  quoteMentions: text('quote_mentions'),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const blockedDates = pgTable(
  'blocked_dates',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    note: varchar('note', { length: 120 }),
  },
  (t) => [uniqueIndex('blocked_dates_team_day_idx').on(t.teamId, t.day)]
);

export const usageCounters = pgTable(
  'usage_counters',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
    month: varchar('month', { length: 7 }).notNull(),
    aiDrafts: integer('ai_drafts').notNull().default(0),
    leads: integer('leads').notNull().default(0),
  },
  (t) => [uniqueIndex('usage_team_month_idx').on(t.teamId, t.month)]
);

export const teamMembers = pgTable('team_members', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  teamId: integer('team_id')
    .notNull()
    .references(() => teams.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 50 }).notNull(),
  joinedAt: timestamp('joined_at').notNull().defaultNow(),
});

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id')
    .notNull()
    .references(() => teams.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  timestamp: timestamp('timestamp').notNull().defaultNow(),
  ipAddress: varchar('ip_address', { length: 45 }),
});

export const invitations = pgTable('invitations', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id')
    .notNull()
    .references(() => teams.id, { onDelete: 'cascade' }),
  email: varchar('email', { length: 255 }).notNull(),
  role: varchar('role', { length: 50 }).notNull(),
  invitedBy: integer('invited_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  invitedAt: timestamp('invited_at').notNull().defaultNow(),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
});

export const teamsRelations = relations(teams, ({ many }) => ({
  teamMembers: many(teamMembers),
  activityLogs: many(activityLogs),
  invitations: many(invitations),
}));

export const usersRelations = relations(users, ({ many }) => ({
  teamMembers: many(teamMembers),
  invitationsSent: many(invitations),
}));

export const invitationsRelations = relations(invitations, ({ one }) => ({
  team: one(teams, {
    fields: [invitations.teamId],
    references: [teams.id],
  }),
  invitedBy: one(users, {
    fields: [invitations.invitedBy],
    references: [users.id],
  }),
}));

export const teamMembersRelations = relations(teamMembers, ({ one }) => ({
  user: one(users, {
    fields: [teamMembers.userId],
    references: [users.id],
  }),
  team: one(teams, {
    fields: [teamMembers.teamId],
    references: [teams.id],
  }),
}));

export const activityLogsRelations = relations(activityLogs, ({ one }) => ({
  team: one(teams, {
    fields: [activityLogs.teamId],
    references: [teams.id],
  }),
  user: one(users, {
    fields: [activityLogs.userId],
    references: [users.id],
  }),
}));

export const leadsRelations = relations(leads, ({ many, one }) => ({
  messages: many(leadMessages),
  team: one(teams, { fields: [leads.teamId], references: [teams.id] }),
}));

export const leadMessagesRelations = relations(leadMessages, ({ one }) => ({
  lead: one(leads, { fields: [leadMessages.leadId], references: [leads.id] }),
}));

export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type LeadMessage = typeof leadMessages.$inferSelect;
export type Template = typeof templates.$inferSelect;
export type BusinessProfile = typeof businessProfiles.$inferSelect;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Report = typeof reports.$inferSelect;
export type Destination = typeof destinations.$inferSelect;
export type DeviceToken = typeof deviceTokens.$inferSelect;
export type CallEvent = typeof callEvents.$inferSelect;
export type PriceItem = typeof priceItems.$inferSelect;
export type DocumentTemplate = typeof documentTemplates.$inferSelect;
export type Quote = typeof quotes.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type Team = typeof teams.$inferSelect;
export type NewTeam = typeof teams.$inferInsert;
export type TeamMember = typeof teamMembers.$inferSelect;
export type NewTeamMember = typeof teamMembers.$inferInsert;
export type ActivityLog = typeof activityLogs.$inferSelect;
export type NewActivityLog = typeof activityLogs.$inferInsert;
export type Invitation = typeof invitations.$inferSelect;
export type NewInvitation = typeof invitations.$inferInsert;
export type TeamDataWithMembers = Team & {
  teamMembers: (TeamMember & {
    user: Pick<User, 'id' | 'name' | 'email'>;
  })[];
};

export enum ActivityType {
  SIGN_UP = 'SIGN_UP',
  SIGN_IN = 'SIGN_IN',
  SIGN_OUT = 'SIGN_OUT',
  UPDATE_PASSWORD = 'UPDATE_PASSWORD',
  DELETE_ACCOUNT = 'DELETE_ACCOUNT',
  UPDATE_ACCOUNT = 'UPDATE_ACCOUNT',
  CREATE_TEAM = 'CREATE_TEAM',
  REMOVE_TEAM_MEMBER = 'REMOVE_TEAM_MEMBER',
  INVITE_TEAM_MEMBER = 'INVITE_TEAM_MEMBER',
  ACCEPT_INVITATION = 'ACCEPT_INVITATION',
  LEAD_RECEIVED = 'LEAD_RECEIVED',
  REPLY_SENT = 'REPLY_SENT',
  FOLLOW_UP_SENT = 'FOLLOW_UP_SENT',
  LEAD_WON = 'LEAD_WON',
}
