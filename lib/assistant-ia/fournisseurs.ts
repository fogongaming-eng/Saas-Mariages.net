import 'server-only';

import { z } from 'zod';
import {
  choisirModele, CLE_VALIDE, cleExigee, connexionPublique, FOURNISSEURS, idsDeModeles, lignesConnexion, lireConnexion,
  MODELE_VALIDE, PRESETS, URL_VALIDE, urlDuFournisseur, type ConnexionPublique, type Fournisseur,
} from '@/lib/assistant-ia/connexion';
import { ecrireEnv } from '@/lib/assistant-ia/env';

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export const relierSchema = z.object({
  fournisseur: z.enum(FOURNISSEURS),
  cle: z.string().trim().max(400).optional(),
  url: z.string().trim().max(300).optional(),
  modele: z.string().trim().max(200).optional(),
});
export type EntreeRelier = z.input<typeof relierSchema>;

export type Liste = { ok: true; ids: string[] } | { ok: false; erreur: string; statut: number };

/** En-têtes d'authentification : Anthropic lit sa clé dans x-api-key (API native, liste des modèles). */
function entetes(fournisseur: Fournisseur, cle: string | null): Record<string, string> {
  if (!cle) return {};
  if (fournisseur === 'anthropic') return { 'x-api-key': cle, 'anthropic-version': '2023-06-01', Authorization: `Bearer ${cle}` };
  return { Authorization: `Bearer ${cle}` };
}

/**
 * Vérifie la connexion comme l'assistant s'en servira : la liste des modèles doit répondre avec cette clé. Chez
 * OpenRouter, la liste est publique : la clé est vérifiée à part (/key).
 */
export async function listerModeles(fournisseur: Fournisseur, urlBase: string, cle: string | null, fetchFn: Fetch = fetch): Promise<Liste> {
  const libelle = PRESETS[fournisseur].libelle;
  try {
    if (fournisseur === 'openrouter' && cle) {
      const verification = await fetchFn(`${urlBase}/key`, { headers: entetes(fournisseur, cle), signal: AbortSignal.timeout(10_000) });
      if (verification.status === 401 || verification.status === 403) return { ok: false, erreur: 'OpenRouter refuse cette clé : reconnectez-vous avec « Se connecter avec OpenRouter ».', statut: 400 };
    }
    const reponse = await fetchFn(`${urlBase}/models${fournisseur === 'anthropic' ? '?limit=100' : ''}`, {
      headers: entetes(fournisseur, cle), signal: AbortSignal.timeout(fournisseur === 'ollama' ? 5_000 : 10_000),
    });
    if (reponse.status === 400 || reponse.status === 401 || reponse.status === 403) {
      return { ok: false, erreur: `${libelle} refuse cette clé : vérifiez que vous avez copié la clé entière, sans espace.`, statut: 400 };
    }
    if (!reponse.ok) return { ok: false, erreur: `${libelle} a répondu par une erreur (${reponse.status}) : réessayez dans un instant.`, statut: 502 };
    return { ok: true, ids: idsDeModeles(await reponse.json().catch(() => null)) };
  } catch {
    return {
      ok: false,
      erreur: fournisseur === 'ollama'
        ? 'Ollama ne répond pas sur cet ordinateur : ouvrez l’application Ollama, puis réessayez.'
        : `${libelle} est injoignable : vérifiez la connexion Internet de cet ordinateur${fournisseur === 'compatible' ? ' et l’adresse de l’API' : ''}.`,
      statut: 502,
    };
  }
}

export type Relie = { ok: true; connexion: ConnexionPublique; modeles: string[] } | { ok: false; erreur: string; statut: number };

/**
 * Relie l'assistant à un fournisseur : vérification chez lui (liste des modèles), choix du modèle (celui demandé s'il
 * existe, sinon le conseillé), écriture dans .env, mise en service immédiate. Sans clé saisie, la clé déjà réglée pour ce
 * même fournisseur est gardée (changer de modèle sans la recoller). La clé n'est jamais rendue.
 */
export async function relier(
  entree: EntreeRelier,
  options: { env?: Env; fetchFn?: Fetch; envPath?: string | null } = {},
): Promise<Relie> {
  const env = options.env ?? process.env;
  const lu = relierSchema.safeParse(entree);
  if (!lu.success) return { ok: false, erreur: 'Fournisseur ou valeur invalide.', statut: 400 };
  const { fournisseur } = lu.data;
  const saisie = lu.data.url || null;
  if (saisie && !URL_VALIDE.test(saisie)) return { ok: false, erreur: 'Adresse invalide : elle commence par http:// ou https:// (par exemple https://api.groq.com/openai/v1).', statut: 400 };
  const urlBase = urlDuFournisseur(fournisseur, env, saisie);
  if (!urlBase) return { ok: false, erreur: 'Indiquez l’adresse de l’API du service (elle finit souvent par /v1).', statut: 400 };

  const actuelle = lireConnexion(env);
  const reprise = actuelle?.source === 'assistant' && actuelle.fournisseur === fournisseur ? actuelle.cle : null;
  const cle = lu.data.cle || reprise || null;
  if (cle && !CLE_VALIDE.test(cle)) return { ok: false, erreur: 'Ce texte ne ressemble pas à une clé : copiez-la avec le bouton « Copier » du fournisseur, sans espace ni retour à la ligne.', statut: 400 };
  if (!cle && cleExigee(fournisseur)) return { ok: false, erreur: `Collez la clé d’API du fournisseur : ${PRESETS[fournisseur].libelle}.`, statut: 400 };

  const liste = await listerModeles(fournisseur, urlBase, cle, options.fetchFn ?? fetch);
  if (!liste.ok) return liste;
  const { conseille, modeles } = choisirModele(fournisseur, liste.ids);
  const demande = lu.data.modele;
  if (demande && (!MODELE_VALIDE.test(demande) || !liste.ids.includes(demande))) {
    return { ok: false, erreur: `Le modèle « ${demande.slice(0, 80)} » n’est pas proposé par ${PRESETS[fournisseur].libelle}.`, statut: 400 };
  }
  const modele = demande || conseille;
  if (!modele) {
    return {
      ok: false,
      erreur: fournisseur === 'ollama'
        ? 'Aucun modèle n’est encore installé dans Ollama : téléchargez le modèle conseillé.'
        : `${PRESETS[fournisseur].libelle} ne propose aucun modèle de conversation à cette clé.`,
      statut: 400,
    };
  }

  const ecrit = await ecrireEnv(lignesConnexion({ fournisseur, modele, url: saisie, cle }), { env, envPath: options.envPath });
  if (!ecrit.ok) return { ok: false, erreur: ecrit.erreur, statut: 409 };
  const connexion = lireConnexion(env);
  if (!connexion) return { ok: false, erreur: 'La connexion n’a pas pu être mise en service.', statut: 500 };
  return { ok: true, connexion: connexionPublique(connexion), modeles };
}
