// Chiffrement des jetons Google au repos : AES-256-GCM, clé dérivée de AUTH_SECRET (HKDF).
// Format : v1.<iv>.<étiquette d'authentification>.<données>, le tout en base64url.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';

function deriveKey(secret: string | undefined, label: string): Buffer {
  if (!secret) throw new Error('AUTH_SECRET manquant : impossible de protéger le secret.');
  return Buffer.from(hkdfSync('sha256', secret, 'aumatly', label, 32));
}

export function encryptSecret(plain: string, secret: string | undefined = process.env.AUTH_SECRET, purpose = 'google-token-v1'): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(secret, purpose), iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), data.toString('base64url')].join('.');
}

/** Renvoie le texte d'origine, ou null si le jeton est altéré, mal formé ou chiffré avec une autre clé. */
export function decryptSecret(token: string, secret: string | undefined = process.env.AUTH_SECRET, purpose = 'google-token-v1'): string | null {
  const [version, iv, tag, data] = token.split('.');
  if (version !== VERSION || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', deriveKey(secret, purpose), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** Clé de signature propre à la liaison Google (distincte de celle de la session). */
export function oauthSigningKey(secret: string | undefined = process.env.AUTH_SECRET): Uint8Array {
  return new Uint8Array(deriveKey(secret, 'google-oauth-state-v1'));
}
