import { NextResponse, type NextRequest } from 'next/server';
import { appBaseUrl, origineRetourPortail } from '@/lib/network';
import { contexteEquipe } from '@/lib/portail/acces';
import { etatConnexion } from '@/lib/assistant-ia/etat';
import { adresseAutorisation, CHEMIN_PKCE, nouveauPkce, pageDeFin, TEMOIN_PKCE, valeurTemoin } from '@/lib/assistant-ia/openrouter';

// Début de « Se connecter avec OpenRouter » (OAuth PKCE officiel) : ouvert dans une petite fenêtre par l'assistant.
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const contexte = await contexteEquipe();
  if (!contexte) return pageDeFin(false, 'Session expirée : reconnectez-vous à Aumatly, puis recommencez.');
  const etat = etatConnexion(contexte);
  if (!etat.peutRegler) return pageDeFin(false, etat.raison ?? 'Réglage impossible.');
  // Retour par l'adresse que la personne utilise (porte d'entrée du portail), jamais une adresse venue d'ailleurs.
  const origine = origineRetourPortail({
    forwardedHost: request.headers.get('x-forwarded-host'),
    forwardedProto: request.headers.get('x-forwarded-proto'),
    referer: request.headers.get('referer'),
  }) ?? appBaseUrl().replace(/\/$/, '');
  const pkce = nouveauPkce();
  const reponse = NextResponse.redirect(adresseAutorisation(`${origine}${CHEMIN_PKCE}/retour`, pkce.defi, pkce.etat), 302);
  reponse.cookies.set(TEMOIN_PKCE, valeurTemoin(pkce.etat, pkce.verificateur), {
    httpOnly: true, sameSite: 'lax', path: CHEMIN_PKCE, maxAge: 600, secure: origine.startsWith('https://'),
  });
  reponse.headers.set('Cache-Control', 'no-store');
  return reponse;
}
