import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { GoogleSheetWorkbook } from '@/components/app/google-sheet-workbook';
import { GoogleConnectionError } from '@/lib/google/connection';
import { googleToUniver } from '@/lib/google/workbook';
import { E2E_MANAGED_SHEET_IDS, E2E_WORKBOOK, E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';
import { managedSheetIds } from '@/lib/google/data-sync';
import { loadWorkbook, type LoadedWorkbook } from '@/lib/google/workbook-api';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableur' };
export const dynamic = 'force-dynamic';

/** Un tableur Google du compte relié, ouvert dans Aumatly avec sa palette d'outils et enregistré dans Google Sheets. */
export default async function FichierSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) notFound();
  const { team } = await requireTeam();
  let loaded: LoadedWorkbook | null = null;
  let error: { message: string; reconnect: boolean } | null = null;
  let managed: number[] = [];
  if (id === E2E_WORKBOOK_ID) {
    // Tableur d'essai réservé aux tests de bout en bout.
    if (process.env.E2E_FIXTURES !== '1') notFound();
    loaded = { workbook: googleToUniver(E2E_WORKBOOK), revision: null, title: 'Tableur d’essai', url: 'https://docs.google.com/spreadsheets', truncated: false };
    managed = E2E_MANAGED_SHEET_IDS;
  } else {
    // Tableur Aumatly ouvert depuis Fichiers : ses onglets remplis automatiquement restent en lecture seule.
    managed = await managedSheetIds(team.id, id);
    try {
      loaded = await loadWorkbook(team.id, id);
    } catch (caught) {
      error = {
        message: caught instanceof Error ? caught.message : 'Ce tableur n’a pas pu être ouvert.',
        reconnect: caught instanceof GoogleConnectionError,
      };
    }
  }
  return (
    <>
      <PageHeader title={loaded?.title ?? 'Tableur'} description="Modifiez-le ici : chaque changement est enregistré dans Google Sheets." />
      {loaded ? (
        <GoogleSheetWorkbook initial={loaded.workbook} spreadsheetId={id} revision={loaded.revision} url={loaded.url} truncated={loaded.truncated} managedSheetIds={managed} />
      ) : (
        <div className="space-y-3 border-t py-6" role="alert">
          <p className="text-sm">{error?.message ?? 'Ce tableur n’a pas pu être ouvert.'}</p>
          {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
          {error?.reconnect && <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>}
        </div>
      )}
    </>
  );
}
