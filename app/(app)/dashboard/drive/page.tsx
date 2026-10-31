import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/app/page-header';
import { DocumentLibrary } from '@/components/app/document-library';
import { GoogleHub } from '@/components/app/google-hub';
import { googleDriveForTeam } from '@/lib/google/drive';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Bibliothèque de documents' };
export const dynamic = 'force-dynamic';

export default async function DocumentLibraryPage() {
  const { team } = await requireTeam();
  let items: Awaited<ReturnType<typeof googleDriveForTeam>> = [];
  let error: string | null = null;
  try {
    items = await googleDriveForTeam(team.id);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : 'Google Drive est indisponible.';
  }
  return (
    <>
      <PageHeader title="Bibliothèque de documents" description="Retrouvez et organisez les documents et dossiers de votre espace Google Drive." />
      <div className="border-t pt-4"><GoogleHub /></div>
      {error ? (
        <div className="space-y-3 border-t py-6">
          <p className="text-destructive text-sm" role="alert">{error}</p>
          <Button asChild variant="outline"><Link href="/dashboard/automatisations">Relier Google Drive dans Connexions</Link></Button>
        </div>
      ) : items.length === 0 ? (
        <div className="space-y-3 border-t py-6">
          <p className="text-sm">Aucun document Google Drive n’est encore relié à cet espace.</p>
          <Button asChild variant="outline"><Link href="/dashboard/automatisations">Relier Google dans Connexions</Link></Button>
        </div>
      ) : (
        <div className="border-t pt-6"><DocumentLibrary items={items} /></div>
      )}
    </>
  );
}
