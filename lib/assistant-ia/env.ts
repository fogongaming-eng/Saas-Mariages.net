import 'server-only';

import { chmod, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { upsertEnvLine } from '@/lib/ai/key-format';
import { localEnvPath } from '@/lib/ai/key-store';

type Env = Record<string, string | undefined>;

/**
 * Écrit des lignes `NOM=valeur` dans le fichier .env de l'installation (remplacé d'un coup, droits conservés, 0600 s'il
 * est créé) et les met en service tout de suite, sans redémarrage, comme la clé Gemini de Paramètres › IA. Les valeurs
 * sont validées par l'appelant (une ligne, sans espace). Jamais sur un hébergement en ligne : null est rendu.
 */
export async function ecrireEnv(
  lignes: Record<string, string>,
  options: { envPath?: string | null; env?: Env } = {},
): Promise<{ ok: true } | { ok: false; erreur: string }> {
  const env = options.env ?? process.env;
  const cible = options.envPath === undefined ? localEnvPath(env) : options.envPath;
  if (!cible) return { ok: false, erreur: 'Cet Aumatly est hébergé en ligne : la connexion de l’assistant se règle dans les variables d’environnement de l’hébergement (AUMATLY_ASSISTANT_*).' };
  for (const [nom, valeur] of Object.entries(lignes)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(nom) || /[\s"'`$\\]/.test(valeur)) return { ok: false, erreur: 'Valeur refusée : elle contient un caractère interdit.' };
  }
  let contenu = '';
  let droits: number | null = null;
  try {
    contenu = await readFile(cible, 'utf8');
    droits = (await stat(cible)).mode & 0o777;
  } catch {
    contenu = '';
  }
  for (const [nom, valeur] of Object.entries(lignes)) contenu = upsertEnvLine(contenu, nom, valeur);
  const temporaire = `${cible}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temporaire, contenu, { encoding: 'utf8', mode: droits ?? 0o600 });
  if (droits !== null) await chmod(temporaire, droits);
  await rename(temporaire, cible);
  for (const [nom, valeur] of Object.entries(lignes)) {
    if (valeur) env[nom] = valeur;
    else delete env[nom];
  }
  return { ok: true };
}
