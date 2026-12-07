import { signOut } from '@/app/(auth)/actions';
import { erreur, json, origineAutorisee } from '@/lib/portail/acces';

export const dynamic = 'force-dynamic';

/**
 * Déconnexion depuis le portail : la même que l'ancienne interface (journal, session Better Auth fermée, témoin
 * historique supprimé). Sans elle, OpenWebUI rouvrirait aussitôt la session par la porte d'entrée.
 */
export async function POST(request: Request) {
  if (!origineAutorisee(request)) return erreur('Origine refusée.', 403);
  await signOut();
  return json({ ok: true });
}
