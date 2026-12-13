import type { NextRequest } from 'next/server';
import { contexteEquipe } from '@/lib/portail/acces';
import { etatConnexion } from '@/lib/assistant-ia/etat';
import { relier } from '@/lib/assistant-ia/fournisseurs';
import { CHEMIN_PKCE, echangerCode, lireTemoin, pageDeFin, TEMOIN_PKCE } from '@/lib/assistant-ia/openrouter';

// Retour d'OpenRouter : état vérifié, code échangé contre la clé de la personne, assistant relié (modèle conseillé).
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const fin = (reponse: Response) => {
    reponse.headers.append('Set-Cookie', `${TEMOIN_PKCE}=; Path=${CHEMIN_PKCE}; Max-Age=0; HttpOnly; SameSite=Lax`);
    return reponse;
  };
  const contexte = await contexteEquipe();
  if (!contexte) return fin(pageDeFin(false, 'Session expirée : reconnectez-vous à Aumatly, puis recommencez.'));
  const etat = etatConnexion(contexte);
  if (!etat.peutRegler) return fin(pageDeFin(false, etat.raison ?? 'Réglage impossible.'));
  const parametres = request.nextUrl.searchParams;
  const temoin = lireTemoin(request.cookies.get(TEMOIN_PKCE)?.value, parametres.get('state'));
  if (!temoin) return fin(pageDeFin(false, 'Cette connexion a expiré ou ne vient pas d’Aumatly : recommencez « Se connecter avec OpenRouter » depuis l’assistant.'));
  const code = parametres.get('code');
  if (!code) return fin(pageDeFin(false, 'OpenRouter n’a pas transmis d’autorisation : recommencez depuis l’assistant.'));
  const echange = await echangerCode(code, temoin.verificateur);
  if (!echange.ok) return fin(pageDeFin(false, echange.erreur));
  const relie = await relier({ fournisseur: 'openrouter', cle: echange.cle });
  if (!relie.ok) return fin(pageDeFin(false, relie.erreur));
  return fin(pageDeFin(true, `Modèle choisi : ${relie.connexion.modele} (modifiable dans l’assistant). Cette fenêtre va se fermer.`));
}
