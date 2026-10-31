import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import { SpreadsheetEditor } from '@/components/app/spreadsheet-editor';
import { generateProspectsSheetAction } from './actions';
import { googleSheetsForTeam, readGoogleSheetForTeam } from '@/lib/google/sheets';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableur Google' };
export const dynamic = 'force-dynamic';

export default async function TableurPage() {
  const { team } = await requireTeam();
  const targets = await googleSheetsForTeam(team.id);
  const sheets = await Promise.all(targets.map(async (target) => {
    try {
      const sheet = await readGoogleSheetForTeam(team.id, target.destinationId);
      return { ...target, ...sheet, error: null };
    } catch (error) {
      return { ...target, title: 'Tableur Google', sheetName: 'Sheet1', values: [] as string[][], error: error instanceof Error ? error.message : 'Google Sheets est indisponible.' };
    }
  }));

  return (
    <>
      <PageHeader title="Tableur Google" description="Ouvrez, modifiez et enregistrez les feuilles de calcul reliées à votre compte Google." />
      <div className="border-t pt-4">
        <form action={generateProspectsSheetAction.bind(null, {}) as any} className="flex flex-wrap items-center gap-3">
          <SubmitButton>Générer / Synchroniser le tableur des demandes</SubmitButton>
        </form>
      </div>
      {sheets.length === 0 ? (
        <div className="space-y-3 border-t py-6">
          <p className="text-sm">Aucun tableur Google n’est encore relié à cet espace.</p>
          <Button asChild variant="outline"><Link href="/dashboard/automatisations">Relier Google Sheets dans Connexions</Link></Button>
        </div>
      ) : (
        <div className="space-y-8 border-t pt-6">
          {sheets.map((sheet) => sheet.error ? (
            <section key={sheet.destinationId} className="space-y-3 border-b pb-6" role="alert">
              <h2 className="font-semibold">{sheet.email}</h2>
              <p className="text-destructive text-sm">{sheet.error}</p>
              <Button asChild variant="outline"><Link href={`/api/google/start?services=sheets`}>Reconnecter Google Sheets</Link></Button>
            </section>
          ) : (
            <SpreadsheetEditor key={sheet.destinationId} sheet={sheet} />
          ))}
        </div>
      )}
    </>
  );
}
