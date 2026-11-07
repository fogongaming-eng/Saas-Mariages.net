import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { eq } from 'drizzle-orm';
import { comparePasswords, hashPassword } from '@/lib/auth/session';
import * as schema from '@/lib/db/schema';
import { db } from '@/lib/db/drizzle';
import { createOwnerWorkspace } from '@/lib/auth/workspace';
import { trustedAppOrigins } from '@/lib/network';

const google = process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  ? { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, scope: ['openid', 'email'] }
  : undefined;

export const betterAuthInstance = betterAuth({
  appName: 'Aumatly',
  baseURL: process.env.BASE_URL || 'http://localhost:3000',
  // Les autres appareils de l'équipe (même Wi-Fi) se connectent par l'adresse de cet ordinateur sur le réseau local.
  trustedOrigins: () => trustedAppOrigins(),
  secret: process.env.AUTH_SECRET || (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build'
    ? undefined
    : 'aumatly-dev-only-not-for-production-9f043d8d-62be-4fe6-9fbe-e2f602e435cd'),
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      ...schema,
      user: schema.users,
      account: schema.authAccounts,
      session: schema.authSessions,
      verification: schema.authVerifications,
      auth_accounts: schema.authAccounts,
      auth_sessions: schema.authSessions,
      auth_verifications: schema.authVerifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    password: {
      hash: hashPassword,
      verify: ({ password, hash }) => comparePasswords(password, hash),
    },
  },
  ...(google ? { socialProviders: { google } } : {}),
  user: {
    modelName: 'users',
    fields: { emailVerified: 'emailVerified', image: 'image' },
    additionalFields: {
      role: { type: 'string', required: false, defaultValue: 'owner', input: false },
    },
  },
  account: { modelName: 'auth_accounts' },
  session: { modelName: 'auth_sessions' },
  verification: { modelName: 'auth_verifications' },
  advanced: {
    database: {
      generateId: ({ model }) => model === 'user' || model === 'users' ? false : crypto.randomUUID(),
    },
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await createOwnerWorkspace({ ...user, id: Number(user.id), passwordHash: '', role: 'owner' } as schema.User);
        },
      },
    },
    account: {
      create: {
        after: async (account) => {
          if (account.providerId === 'credential' && account.password) {
            await db.update(schema.users).set({ passwordHash: account.password }).where(eq(schema.users.id, Number(account.userId)));
          }
        },
      },
      update: {
        after: async (account) => {
          if (account.providerId === 'credential' && account.password) {
            await db.update(schema.users).set({ passwordHash: account.password }).where(eq(schema.users.id, Number(account.userId)));
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
});