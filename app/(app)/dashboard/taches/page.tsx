import { permanentRedirect } from 'next/navigation';

/** Les tâches vivent désormais dans l'Agenda : les anciens liens (indications, favoris) y mènent, fiche comprise. */
export default async function OldTasksPage({ searchParams }: { searchParams: Promise<{ tache?: string; vue?: string }> }) {
  const params = await searchParams;
  const next = new URLSearchParams();
  if (params.tache && /^\d+$/.test(params.tache)) next.set('tache', params.tache);
  if (params.vue === 'equipe') next.set('portee', 'equipe');
  permanentRedirect(`/dashboard/agenda/taches${next.size ? `?${next.toString()}` : ''}`);
}
