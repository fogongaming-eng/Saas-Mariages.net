import { after } from 'next/server';
import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { apresChargement, sessionPortail } from '@/lib/portail/session';

export const dynamic = 'force-dynamic';

/**
 * Qui est connecté, son espace et les compteurs du menu. Lue par l'interface du portail à chaque chargement
 * (`?chargement=1` lance aussi ce que l'ancienne mise en page lançait), et par la porte d'entrée pour la connexion
 * unique (sans ce paramètre).
 */
export async function GET(request: Request) {
  const contexte = await contexteEquipe();
  if (!contexte) return nonConnecte();
  if (new URL(request.url).searchParams.get('chargement') === '1') {
    after(() => apresChargement(contexte).catch((cause: unknown) => {
      console.error('Portail : préparation après chargement impossible', cause instanceof Error ? cause.message : cause);
    }));
  }
  return json(await sessionPortail(contexte));
}
