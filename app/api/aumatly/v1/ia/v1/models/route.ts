import { listeModeles } from '@/lib/assistant-ia/passerelle';

// Liste des modèles de la passerelle de l'assistant, lue par Open WebUI (connexion compatible OpenAI déclarée par le
// lanceur du portail). Elle dit seulement si un modèle est relié : rien de personnel, pas de session exigée (Open WebUI
// la lit aussi au démarrage, sans personne connectée).
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(listeModeles(), { headers: { 'Cache-Control': 'no-store' } });
}
