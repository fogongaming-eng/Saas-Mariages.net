import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import { SpreadsheetEditor } from '@/components/app/spreadsheet-editor';
import { generateProspectsSheetAction } from './actions';
import { googleSheetsForTeam, readGoogleSheetForTeam } from '@/lib/google/sheets';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableur Google' };
export const dynamic = 'force-dynamic';

export default async function TableurPage() {
  const { team } = await requireTeam();
  // Compte relié avant la création automatique du tableur Aumatly : il est créé maintenant, sans nouvelle liaison.
  await ensureGoogleFiles(team.id);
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
          <p className="text-sm">Google Sheets n’est pas encore relié à cet espace. Une seule autorisation relie Sheets et toutes vos applications Google.</p>
          {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
          <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>
        </div>
      ) : (
        <div className="space-y-8 border-t pt-6">
          {sheets.map((sheet) => sheet.error ? (
            <section key={sheet.destinationId} className="space-y-3 border-b pb-6" role="alert">
              <h2 className="font-semibold">{sheet.email}</h2>
              <p className="text-destructive text-sm">{sheet.error}</p>
              <Button asChild variant="outline"><a href="/api/google/start">Reconnecter Google</a></Button>
            </section>
          ) : (
            <SpreadsheetEditor key={sheet.destinationId} sheet={sheet} />
          ))}
        </div>
      )}
    </>
  );
}
