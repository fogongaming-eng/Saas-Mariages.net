import { json } from '@/lib/portail/acces';
import { documentOpenAPI } from '@/lib/portail/outils-ia';

export const dynamic = 'force-dynamic';

/**
 * Document OpenAPI des outils métier de l'assistant, lu par Open WebUI au démarrage et à chaque rafraîchissement. Il ne
 * décrit que des noms, des descriptions et des schémas : il est servi sans session (aucune donnée d'un espace).
 */
export function GET() {
  return json(documentOpenAPI());
}
