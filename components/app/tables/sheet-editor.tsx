import { notFound } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { GoogleSheetWorkbook } from '@/components/app/google-sheet-workbook';
import { managedSheetIds, syncDataTabs } from '@/lib/google/data-sync';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { googleToUniver } from '@/lib/google/workbook';
import { E2E_MANAGED_SHEET_IDS, E2E_WORKBOOK, E2E_WORKBOOK_ID } from '@/lib/google/workbook-fixture';
import { loadWorkbook, type LoadedWorkbook } from '@/lib/google/workbook-api';
import { googleErrorMessage, sheetErrorAction } from '@/lib/google/messages';
import { managedTableSheetIds, syncManagedTables } from '@/lib/sheets/tables';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Mise à jour des onglets d'Aumatly avant l'ouverture : 1,5 seconde au plus, sinon elle se termine en arrière-plan. */
const FRESHEN_MS = 1500;

/**
 * Un tableau Google ouvert dans Aumatly avec sa palette d'outils. Chargé en flux : la page s'affiche aussitôt, avec un
 * aperçu de chargement, et le tableau arrive dès que Google l'a renvoyé. Les onglets tenus par Aumatly restent en
 * lecture seule.
 */
export async function SheetEditor({ teamId, spreadsheetId }: { teamId: number; spreadsheetId: string }) {
  let loaded: LoadedWorkbook | null = null;
  let error: { message: string; action: ReturnType<typeof sheetErrorAction> } | null = null;
  let managed: number[] = [];
  if (spreadsheetId === E2E_WORKBOOK_ID) {
    // Tableur d'essai réservé aux tests de bout en bout.
    if (process.env.E2E_FIXTURES !== '1') notFound();
    loaded = { workbook: googleToUniver(E2E_WORKBOOK), revision: null, title: 'Tableur d’essai', url: 'https://docs.google.com/spreadsheets', truncated: false };
    managed = E2E_MANAGED_SHEET_IDS;
  } else {
    const [aumatlySheets, dataTabs, tables] = await Promise.all([
      googleSheetsForTeam(teamId), managedSheetIds(teamId, spreadsheetId), managedTableSheetIds(teamId, spreadsheetId),
    ]);
    managed = [...new Set([...dataTabs, ...tables])];
    if (aumatlySheets.some((sheet) => sheet.spreadsheetId === spreadsheetId)) await Promise.race([syncDataTabs(teamId), wait(FRESHEN_MS)]);
    else if (tables.length) await Promise.race([syncManagedTables(teamId), wait(FRESHEN_MS)]);
    try {
      loaded = await loadWorkbook(teamId, spreadsheetId);
    } catch (caught) {
      error = { message: googleErrorMessage(caught, 'Google Sheets', 'Ce tableau n’a pas pu être ouvert.'), action: sheetErrorAction(caught) };
    }
  }
  if (!loaded) {
    return (
      <div className="space-y-3 border-t py-6" role="alert">
        <p className="text-sm">{error?.message ?? 'Ce tableau n’a pas pu être ouvert.'}</p>
        {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
        {error?.action === 'reconnect' && <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>}
        {error?.action === 'list' && <Button asChild variant="outline"><a href="/dashboard/tableur?liste=1">Voir tous les tableaux</a></Button>}
        {(!error || error.action === 'retry') && <Button asChild variant="outline"><a href={`/dashboard/tableur?id=${encodeURIComponent(spreadsheetId)}`}>Réessayer</a></Button>}
      </div>
    );
  }
  return (
    <GoogleSheetWorkbook
      key={`${spreadsheetId}:${loaded.revision ?? ''}`}
      initial={loaded.workbook}
      spreadsheetId={spreadsheetId}
      revision={loaded.revision}
      url={loaded.url}
      truncated={loaded.truncated}
      managedSheetIds={managed}
    />
  );
}

/** Aperçu affiché pendant que Google renvoie le tableau : la barre d'outils et une grille, sans saut de mise en page. */
export function SheetEditorSkeleton() {
  return (
    <div className="space-y-3" role="status" aria-label="Ouverture du tableau…">
      <div className="flex items-center justify-between gap-3">
        <div className="bg-muted h-4 w-48 animate-pulse rounded" />
        <div className="bg-muted h-8 w-40 animate-pulse rounded-lg" />
      </div>
      <div className="overflow-hidden rounded-xl border">
        <div className="bg-muted/60 h-10 border-b" />
        <div className="grid grid-cols-6 gap-px bg-[var(--tactile-sep)]">
          {Array.from({ length: 48 }, (_, index) => <div key={index} className="bg-card h-7" />)}
        </div>
      </div>
      <span className="sr-only">Ouverture du tableau…</span>
    </div>
  );
}
