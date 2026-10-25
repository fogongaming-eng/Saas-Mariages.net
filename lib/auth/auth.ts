import 'server-only';

// Authentification Aumatly : Better Auth (https://www.better-auth.com).
// - e-mail + mot de passe (anciens mots de passe bcrypt toujours reconnus) ;
// - « Se connecter avec Google » (et Microsoft, Apple, Facebook dès que leurs clés sont dans .env) ;
// - confirmation de l'adresse e-mail, mot de passe oublié, sessions révocables en base ;
// - limitation des essais (anti-force brute), vérification des mots de passe déjà piratés,
//   protection CSRF par contrôle d'origine, jetons des fournisseurs chiffrés en base.

import { compare, hash } from 'bcryptjs';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { nextCookies } from 'better-auth/next-js';
import { haveIBeenPwned } from 'better-auth/plugins';
import { db } from '@/lib/db/drizzle';
import { accounts, rateLimits, sessions, users, verifications } from '@/lib/db/schema';
import { emailConfigured, sendEmail } from '@/lib/email';
import { siteConfig } from '@/lib/config';
import { isTrustedOrigin, secureCookies, siteUrl } from '@/lib/http/site';
import { enabledProviders } from './providers';
import { ensureWorkspace } from './workspace';
import { recordSignIn } from './activity';

const baseURL = siteUrl();
const isProduction = process.env.NODE_ENV === 'production';

/**
 * Confirmation de l'adresse obligatoire dès qu'un service d'envoi d'e-mails est configuré (et toujours
 * en production). En local sans envoi possible, le lien est écrit dans le terminal et la connexion reste ouverte.
 */
export const emailVerificationRequired = isProduction || emailConfigured();

async function deliver(to: string, subject: string, text: string, url: string) {
  if (!emailConfigured()) {
    console.log(`\n[Aumatly] E-mail non envoyé (aucun service d'envoi configuré) — ${subject}\n  → ${url}\n`);
    return;
  }
  const result = await sendEmail({ to, subject, text, fromName: siteConfig.name });
  if (!result.ok) console.error('Envoi impossible', subject);
}

function socialProviders() {
  const on = new Set(enabledProviders());
  const env = process.env;
  return {
    ...(on.has('google') && {
      google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!, prompt: 'select_account' as const },
    }),
    ...(on.has('microsoft') && {
      microsoft: { clientId: env.MICROSOFT_CLIENT_ID!, clientSecret: env.MICROSOFT_CLIENT_SECRET!, tenantId: env.MICROSOFT_TENANT_ID || 'common' },
    }),
    ...(on.has('apple') && { apple: { clientId: env.APPLE_CLIENT_ID!, clientSecret: env.APPLE_CLIENT_SECRET! } }),
    ...(on.has('facebook') && { facebook: { clientId: env.FACEBOOK_CLIENT_ID!, clientSecret: env.FACEBOOK_CLIENT_SECRET! } }),
  };
}

export const auth = betterAuth({
  appName: siteConfig.name,
  baseURL,
  secret: process.env.AUTH_SECRET,
  // Adresse publique, plus ce poste et le réseau local en développement (essais depuis un téléphone) :
  // sans cela, ouvrir http://127.0.0.1:3000 ou l'adresse du Mac sur le réseau refusait toute connexion (403).
  trustedOrigins: async (request) => {
    const origin = request?.headers.get('origin');
    return origin && isTrustedOrigin(origin) ? [baseURL, new URL(origin).origin] : [baseURL];
  },
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: { user: users, session: sessions, account: accounts, verification: verifications, rateLimit: rateLimits },
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 100,
    autoSignIn: !emailVerificationRequired,
    requireEmailVerification: emailVerificationRequired,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    // bcrypt : les mots de passe créés avant Better Auth continuent de fonctionner.
    password: {
      hash: (password) => hash(password, 12),
      verify: ({ hash: stored, password }) => compare(password, stored),
    },
    sendResetPassword: async ({ user, url }) => {
      await deliver(user.email, `Réinitialiser votre mot de passe ${siteConfig.name}`,
        `Bonjour,\n\nPour choisir un nouveau mot de passe, ouvrez ce lien (valable une heure) :\n${url}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre mot de passe actuel reste valable.\n\n${siteConfig.name}`, url);
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    expiresIn: 24 * 60 * 60,
    sendVerificationEmail: async ({ user, url }) => {
      await deliver(user.email, `Confirmez votre adresse — ${siteConfig.name}`,
        `Bonjour,\n\nBienvenue sur ${siteConfig.name} ! Pour activer votre espace, confirmez votre adresse en ouvrant ce lien (valable 24 heures) :\n${url}\n\nSi vous n’avez pas créé de compte, ignorez cet e-mail.\n\n${siteConfig.name}`, url);
    },
  },

  socialProviders: socialProviders(),

  account: {
    // Jetons Google & co chiffrés en base (XChaCha20-Poly1305, clé dérivée de AUTH_SECRET).
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      // Google confirme l'adresse : un compte e-mail existant est relié au lieu d'être dupliqué.
      trustedProviders: ['google', 'microsoft', 'apple'],
    },
  },

  user: {
    // Changement d'adresse : effectif seulement après un clic sur le lien reçu à la nouvelle adresse.
    changeEmail: { enabled: true },
    deleteUser: { enabled: false }, // suppression gérée par Aumatly (abonnement, données de l'équipe)
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 jours
    updateAge: 60 * 60 * 24, // prolongée une fois par jour d'activité
    freshAge: 60 * 15, // actions sensibles : connexion de moins de 15 min
    cookieCache: { enabled: true, maxAge: 60 * 5 },
  },

  rateLimit: {
    enabled: true,
    storage: 'database',
    window: 60,
    max: 100,
    customRules: {
      '/sign-in/email': { window: 60, max: 5 },
      '/sign-up/email': { window: 60 * 10, max: 5 },
      '/request-password-reset': { window: 60 * 15, max: 3 },
      '/send-verification-email': { window: 60 * 15, max: 3 },
      '/change-password': { window: 60 * 15, max: 5 },
    },
  },

  advanced: {
    useSecureCookies: secureCookies(),
    cookiePrefix: 'aumatly',
    database: { generateId: 'serial' }, // identifiants numériques : compatibles avec les tables existantes
    ipAddress: { ipAddressHeaders: ['x-forwarded-for', 'x-real-ip'] },
  },

  databaseHooks: {
    user: {
      create: {
        // Nouveau compte (e-mail ou Google…) : son espace est prêt dès la première connexion.
        after: async (user, ctx) => {
          const body = (ctx?.body ?? {}) as { company?: unknown; inviteId?: unknown };
          await ensureWorkspace(
            { id: Number(user.id), email: user.email, name: user.name, emailVerified: user.emailVerified },
            { company: typeof body.company === 'string' ? body.company : null, inviteId: typeof body.inviteId === 'string' ? body.inviteId : null },
          );
        },
      },
    },
    session: {
      create: {
        after: async (session) => {
          await recordSignIn(Number(session.userId), session.ipAddress ?? null).catch(() => undefined);
        },
      },
    },
  },

  telemetry: { enabled: false },

  plugins: [
    // Refuse les mots de passe déjà présents dans des fuites publiques (requête anonymisée, k-anonymat).
    ...(isProduction ? [haveIBeenPwned({ customPasswordCompromisedMessage: 'Ce mot de passe figure dans une fuite de données connue. Choisissez-en un autre.' })] : []),
    nextCookies(), // toujours en dernier
  ],
});

export type AuthSession = typeof auth.$Infer.Session;
