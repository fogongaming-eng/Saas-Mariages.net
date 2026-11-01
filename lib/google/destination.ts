// Destination Google « en un clic » : ce qui est stocké en base, ce que voit l'interface, ce que reçoit le connecteur.
import { decryptSecret, encryptSecret } from './crypto';
import { GOOGLE_SERVICES, SERVICE_KEYS, googleCredentials, parseServices, type GoogleService } from './oauth';
import { resolveDestinationConfig } from '@/lib/connector/secret-config';

type Config = Record<string, string>;

export const isOAuthGoogle = (kind: string, config: Config) => kind === 'google' && config.mode === 'oauth';

/** Configuration enregistrée en base : le jeton n'y figure que chiffré. */
export function buildGoogleConfig(
  p: {
    email: string;
    refreshToken: string;
    services: GoogleService[];
    calendarId?: string;
    spreadsheetId?: string;
    documentId?: string;
    gmailHistory?: 'recent' | 'all';
    /** Toutes les applications ont été demandées à Google : ce qui manque a été décoché par le titulaire, pas oublié. */
    fullConsent?: boolean;
  },
  secret?: string,
): Config {
  const config: Config = { mode: 'oauth', email: p.email, services: p.services.join(' '), refreshTokenEnc: encryptSecret(p.refreshToken, secret) };
  if (p.fullConsent) config.consent = 'complet';
  if (p.services.includes('gmail')) config.gmailHistory = p.gmailHistory ?? 'recent';
  if (p.calendarId) config.calendarId = p.calendarId;
  if (p.spreadsheetId) config.spreadsheetId = p.spreadsheetId;
  if (p.documentId) config.documentId = p.documentId;
  return config;
}

export function googleServicesOf(config: Config): GoogleService[] {
  return parseServices([config.services ?? '']);
}

/** Applications Google que ce compte n'a pas (encore) accordées à Aumatly. */
export function missingGoogleServices(config: Config): GoogleService[] {
  const granted = googleServicesOf(config);
  return SERVICE_KEYS.filter((service) => !granted.includes(service));
}

/**
 * Liaison terminée : jeton lisible, pas à reconnecter, et toutes les applications demandées à Google (accordées,
 * ou décochées par le titulaire sur l'écran de Google). Une liaison d'avant « tout en une fois », limitée à un ou
 * deux services, n'est pas terminée : Aumatly propose de la compléter en une autorisation.
 */
export function googleLinkComplete(config: Config, secret?: string): boolean {
  if (config.mode !== 'oauth' || config.reconnect === 'true') return false;
  if (!config.refreshTokenEnc || !decryptSecret(config.refreshTokenEnc, secret)) return false;
  return config.consent === 'complet' || missingGoogleServices(config).length === 0;
}

/**
 * Seule vue envoyée à l'interface : jamais de jeton, jamais d'identifiant client.
 * `reconnect` vaut aussi quand le jeton enregistré est illisible avec la clé actuelle (AUTH_SECRET changée) :
 * le prestataire voit « À reconnecter » tout de suite, plutôt qu'un « Connecté » dont chaque action échoue.
 */
export function googleView(config: Config, secret?: string): {
  email: string; services: string[]; missing: string[]; reconnect: boolean; complete: boolean;
} {
  const readable = Boolean(config.refreshTokenEnc && decryptSecret(config.refreshTokenEnc, secret));
  return {
    email: config.email ?? '',
    services: googleServicesOf(config).map((key) => GOOGLE_SERVICES[key].label),
    missing: missingGoogleServices(config).map((key) => GOOGLE_SERVICES[key].label),
    reconnect: config.reconnect === 'true' || !readable,
    complete: googleLinkComplete(config, secret),
  };
}

/**
 * Configuration complète donnée au connecteur local au moment d'envoyer un événement.
 * `broken` : jeton illisible (clé AUTH_SECRET changée, donnée altérée) ou identifiants Google du serveur absents.
 */
export function connectorConfig(kind: string, config: Config, env: Record<string, string | undefined> = process.env, secret?: string): { config: Config; broken: boolean } {
  if (!isOAuthGoogle(kind, config)) return resolveDestinationConfig(kind, config, secret);
  const credentials = googleCredentials(env);
  const refreshToken = config.refreshTokenEnc ? decryptSecret(config.refreshTokenEnc, secret) : null;
  if (!credentials || !refreshToken) return { config: {}, broken: true };
  const out: Config = { clientId: credentials.clientId, clientSecret: credentials.clientSecret, refreshToken };
  // Le tableur Aumatly est tenu à jour par le serveur (onglets Demandes et E-mails) : le connecteur n'y ajoute plus de ligne.
  for (const key of ['calendarId', 'documentId'] as const) if (config[key]) out[key] = config[key];
  return { config: out, broken: false };
}
