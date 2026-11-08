import 'server-only';

import { chmod, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cloudConfig, DEFAULT_MODELS } from './cloud';
import { checkGeminiKey, isPlausibleKey, upsertEnvLine, type KeyCheck } from './key-format';

export type SaveKeyResult = { ok: true; model: string } | { ok: false; error: string };

/** Le fichier `.env` d'une installation sur l'ordinateur du prestataire (jamais sur un hébergement en ligne). */
export function localEnvPath(env: Record<string, string | undefined> = process.env): string | null {
  if (env.VERCEL || env.NETLIFY || env.RENDER || env.FLY_APP_NAME || env.K_SERVICE) return null;
  return path.join(process.cwd(), '.env');
}

const MESSAGES: Record<Exclude<KeyCheck, 'ok'>, string> = {
  refusee: 'Google refuse cette clé. Vérifiez que vous avez copié la clé entière (bouton « Copier » d’AI Studio), ou créez-en une nouvelle.',
  modele: 'La clé est acceptée, mais le modèle d’Aumatly n’est pas ouvert à ce projet Google. Réessayez dans quelques minutes ou créez la clé dans un nouveau projet.',
  injoignable: 'Google ne répond pas pour l’instant. Vérifiez la connexion Internet de cet ordinateur, puis réessayez.',
};

/**
 * Enregistre la clé Gemini collée dans Paramètres › IA : vérifiée d'abord chez Google (liste des modèles), puis écrite
 * dans `.env` (fichier remplacé d'un coup, droits conservés) et prise en compte tout de suite, sans redémarrer.
 * La clé n'est jamais renvoyée, journalisée ni affichée.
 */
export async function saveGeminiKey(
  key: string,
  options: { envPath?: string | null; fetchFn?: typeof fetch; env?: Record<string, string | undefined> } = {},
): Promise<SaveKeyResult> {
  const env = options.env ?? process.env;
  const value = key.trim();
  if (!isPlausibleKey(value)) return { ok: false, error: 'Ce texte ne ressemble pas à une clé : copiez-la avec le bouton « Copier » d’AI Studio, sans espace ni retour à la ligne.' };
  const target = options.envPath === undefined ? localEnvPath(env) : options.envPath;
  if (!target) return { ok: false, error: 'Cet Aumatly est hébergé en ligne : la clé se règle dans les variables d’environnement de l’hébergement.' };
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODELS.gemini.data;
  const check = await checkGeminiKey(value, model, options.fetchFn ?? fetch);
  if (check !== 'ok') return { ok: false, error: MESSAGES[check] };

  let current = '';
  let mode: number | null = null;
  try {
    current = await readFile(target, 'utf8');
    mode = (await stat(target)).mode & 0o777;
  } catch {
    current = '';
  }
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, upsertEnvLine(current, 'GEMINI_API_KEY', value), { encoding: 'utf8', mode: mode ?? 0o600 });
  if (mode !== null) await chmod(temporary, mode);
  await rename(temporary, target);
  // Pris en compte tout de suite par ce serveur (tri, préremplissage, assistant…), sans redémarrage.
  env.GEMINI_API_KEY = value;
  return { ok: true, model: cloudConfig('data', env)?.model ?? model };
}
