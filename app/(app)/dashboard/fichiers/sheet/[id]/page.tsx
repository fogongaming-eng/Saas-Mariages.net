import type { Metadata } from 'next';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { SheetEditor, SheetEditorSkeleton } from '@/components/app/tables/sheet-editor';
import { getIndexedItem } from '@/lib/drive/index-service';
import { E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableau' };
export const dynamic = 'force-dynamic';

/** Un tableau Google du compte relié, ouvert depuis Fichiers avec sa palette d'outils et enregistré dans Google Sheets. */
export default async function FichierSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) notFound();
  const { team } = await requireTeam();
  const indexed = id === E2E_WORKBOOK_ID ? null : await getIndexedItem(team.id, id).catch(() => null);
  return (
    <>
      <PageHeader title={indexed?.name ?? (id === E2E_WORKBOOK_ID ? 'Tableur d’essai' : 'Tableau')} description="Modifiez-le ici : chaque changement est enregistré dans Google Sheets." />
      <Suspense fallback={<SheetEditorSkeleton />}>
        <SheetEditor teamId={team.id} spreadsheetId={id} />
      </Suspense>
    </>
  );
}
