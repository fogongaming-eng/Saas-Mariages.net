import { contexteEquipe, json, nonConnecte } from '@/lib/portail/acces';
import { detecterOllama } from '@/lib/assistant-ia/local';

// Détection du modèle local (Ollama) sur l'ordinateur d'Aumatly : ouvert ou non, modèles installés, modèle conseillé.
export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await contexteEquipe())) return nonConnecte();
  return json(await detecterOllama());
}
