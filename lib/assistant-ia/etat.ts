import 'server-only';

import { adminEmails } from '@/lib/admin/service';
import { mayManageInstanceKey } from '@/lib/ai/key-format';
import { localEnvPath } from '@/lib/ai/key-store';
import { connexionPublique, FOURNISSEURS, lireConnexion, PRESETS, type ConnexionPublique, type Fournisseur, type Preset } from '@/lib/assistant-ia/connexion';

type Env = Record<string, string | undefined>;

export type FournisseurPublic = Omit<Preset, 'preferes' | 'urlBase'> & { id: Fournisseur };
export type EtatConnexion = {
  connexion: ConnexionPublique | null;
  /** La personne peut-elle relier un modèle ? (responsable d'une installation sur son ordinateur) */
  peutRegler: boolean;
  /** Pourquoi elle ne le peut pas, dit simplement ; null si elle le peut. */
  raison: string | null;
  fournisseurs: FournisseurPublic[];
};

/**
 * Ce que l'assistant montre avant de converser : le modèle relié (sans sa clé), qui peut le régler, et les fournisseurs
 * préconfigurés. La connexion vaut pour l'installation : seul son responsable la règle (même règle que la clé Gemini).
 */
export function etatConnexion(contexte: { user: { email: string | null }; role: string | null }, env: Env = process.env): EtatConnexion {
  const connexion = lireConnexion(env);
  const responsable = mayManageInstanceKey(contexte.user.email, contexte.role, adminEmails(env));
  const locale = Boolean(localEnvPath(env));
  const raison = !responsable
    ? 'Le modèle de l’assistant vaut pour toute l’installation : seul son responsable le relie. Demandez-lui de le faire depuis l’assistant.'
    : !locale
      ? 'Cet Aumatly est hébergé en ligne : le modèle de l’assistant se règle dans les variables d’environnement de l’hébergement (AUMATLY_ASSISTANT_*).'
      : null;
  return {
    connexion: connexion ? connexionPublique(connexion) : null,
    peutRegler: raison === null,
    raison,
    fournisseurs: FOURNISSEURS.map((id) => {
      const { preferes: _preferes, urlBase: _urlBase, ...publique } = PRESETS[id];
      return publique;
    }),
  };
}
