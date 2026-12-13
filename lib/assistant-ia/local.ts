import 'server-only';

import { totalmem } from 'node:os';
import { urlOllama } from '@/lib/assistant-ia/connexion';

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

// Modèle local de l'assistant (décision du fondateur du 13 déc. 2026 : « installer une version en local »). Ollama
// (MIT) sert le modèle sur cet ordinateur ; Aumatly le détecte, liste ce qui est installé et télécharge le modèle
// conseillé par l'API d'Ollama, sans ligne de commande. Modèles retenus par le projet (docs/ARCHITECTURE-INDEPENDANTE.md,
// mesurés sur le Mac de 16 Go du fondateur) : poids ouverts sous licence Apache 2.0, appels d'outils pris en charge.

export const MODELES_LOCAUX = [
  { nom: 'qwen3.5:9b-q4_K_M', taille: 'environ 7 Go', memoireMinGo: 15, raison: 'conseillé à partir de 16 Go de mémoire' },
  { nom: 'qwen3.5:4b-q4_K_M', taille: 'environ 3 Go', memoireMinGo: 0, raison: 'pour un ordinateur de 12 Go de mémoire ou moins' },
] as const;
export type ModeleLocalConseille = (typeof MODELES_LOCAUX)[number];

export function modeleConseille(memoireOctets: number): ModeleLocalConseille {
  const go = memoireOctets / 1024 ** 3;
  return MODELES_LOCAUX.find((modele) => go >= modele.memoireMinGo) ?? MODELES_LOCAUX[MODELES_LOCAUX.length - 1]!;
}

export type ModeleInstalle = { nom: string; tailleOctets: number | null; parametres: string | null; outils: boolean | null };
export type Detection = {
  joignable: boolean;
  version: string | null;
  modeles: ModeleInstalle[];
  conseille: ModeleLocalConseille & { installe: boolean };
  memoireGo: number;
};

const NOM_VALIDE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;

/** Ollama est-il ouvert, quels modèles sont installés, lesquels savent appeler des outils (Ollama 0.6 et plus le dit). */
export async function detecterOllama(options: { env?: Env; fetchFn?: Fetch; memoireOctets?: number } = {}): Promise<Detection> {
  const url = urlOllama(options.env ?? process.env);
  const fetchFn = options.fetchFn ?? fetch;
  const memoireOctets = options.memoireOctets ?? totalmem();
  const conseille = modeleConseille(memoireOctets);
  const memoireGo = Math.round(memoireOctets / 1024 ** 3);
  let version: string | null = null;
  try {
    const reponse = await fetchFn(`${url}/api/version`, { signal: AbortSignal.timeout(3_000) });
    if (reponse.ok) version = String(((await reponse.json().catch(() => null)) as { version?: unknown } | null)?.version ?? '') || 'inconnue';
  } catch { /* Ollama fermé ou absent */ }
  if (!version) return { joignable: false, version: null, modeles: [], conseille: { ...conseille, installe: false }, memoireGo };

  let modeles: ModeleInstalle[] = [];
  try {
    const reponse = await fetchFn(`${url}/api/tags`, { signal: AbortSignal.timeout(5_000) });
    const corps = (await reponse.json().catch(() => null)) as { models?: { name?: unknown; model?: unknown; size?: unknown; details?: { parameter_size?: unknown } }[] } | null;
    modeles = (corps?.models ?? [])
      .map((entree) => ({
        nom: String(entree.name ?? entree.model ?? ''),
        tailleOctets: typeof entree.size === 'number' ? entree.size : null,
        parametres: typeof entree.details?.parameter_size === 'string' ? entree.details.parameter_size : null,
        outils: null as boolean | null,
      }))
      .filter((modele) => NOM_VALIDE.test(modele.nom))
      .slice(0, 30);
  } catch { /* liste illisible : aucun modèle montré */ }

  await Promise.all(modeles.map(async (modele) => {
    try {
      const reponse = await fetchFn(`${url}/api/show`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: modele.nom }), signal: AbortSignal.timeout(5_000),
      });
      const capacites = ((await reponse.json().catch(() => null)) as { capabilities?: unknown } | null)?.capabilities;
      if (Array.isArray(capacites)) modele.outils = capacites.includes('tools');
    } catch { /* capacités inconnues */ }
  }));

  const installe = modeles.some((modele) => modele.nom === conseille.nom || modele.nom === `${conseille.nom}:latest`);
  return { joignable: true, version, modeles, conseille: { ...conseille, installe }, memoireGo };
}

/**
 * Téléchargement d'un modèle conseillé par l'API d'Ollama (/api/pull) : la progression d'Ollama (une ligne JSON par
 * étape : manifeste, couches, octets reçus, « success ») est relayée telle quelle au navigateur. Seuls les modèles
 * conseillés peuvent être demandés : pas de téléchargement arbitraire de plusieurs gigaoctets.
 */
export async function telechargerModele(
  modele: string,
  options: { env?: Env; fetchFn?: Fetch; signal?: AbortSignal } = {},
): Promise<{ ok: true; flux: ReadableStream<Uint8Array> } | { ok: false; erreur: string; statut: number }> {
  if (!MODELES_LOCAUX.some((conseille) => conseille.nom === modele)) return { ok: false, erreur: 'Seuls les modèles conseillés par Aumatly se téléchargent d’ici.', statut: 400 };
  const url = urlOllama(options.env ?? process.env);
  try {
    const reponse = await (options.fetchFn ?? fetch)(`${url}/api/pull`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modele, name: modele, stream: true }),
      signal: options.signal,
    });
    if (!reponse.ok || !reponse.body) return { ok: false, erreur: `Ollama a refusé le téléchargement (${reponse.status}).`, statut: 502 };
    return { ok: true, flux: reponse.body };
  } catch {
    return { ok: false, erreur: 'Ollama ne répond pas sur cet ordinateur : ouvrez l’application Ollama, puis réessayez.', statut: 502 };
  }
}
