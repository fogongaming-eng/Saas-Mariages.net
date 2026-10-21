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
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 100 }),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: varchar('role', { length: 20 }).notNull().default('member'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  deletedAt: timestamp('deleted_at'),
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
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('leads_team_status_idx').on(t.teamId, t.status),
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
