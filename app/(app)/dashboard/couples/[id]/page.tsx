import { permanentRedirect } from 'next/navigation';

/** Ancienne fiche « couple » : même fiche, sous « Clients ». */
export default async function OldCouplePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  permanentRedirect(/^\d+$/.test(id) ? `/dashboard/clients/${id}` : '/dashboard/clients');
}
