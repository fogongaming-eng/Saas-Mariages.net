import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { FichierSpreadsheetEditor } from '@/components/app/fichier-spreadsheet-editor';
import { readGoogleSheetById } from '@/lib/google/sheets';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableur' };
export const dynamic = 'force-dynamic';

export default async function FichierSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { team } = await requireTeam();
  void team;
  let title = 'Tableur';
  let sheetName = 'Sheet1';
  let values: string[][] = [];
  let error: string | null = null;
  try {
    const sheet = await readGoogleSheetById(team.id, id);
    title = sheet.title;
    sheetName = sheet.sheetName;
    values = sheet.values;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : 'Tableur indisponible.';
  }
  return (
    <>
      <PageHeader title={title} description="Éditez ce tableur dans Aumatly." />
      {error ? (
        <p className="text-destructive text-sm" role="alert">{error}</p>
      ) : (
        <div className="border-t pt-6">
          <FichierSpreadsheetEditor documentId={id} title={title} sheetName={sheetName} values={values} />
        </div>
      )}
    </>
  );
}
