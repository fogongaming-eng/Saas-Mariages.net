import type { Metadata } from 'next';
import { AlertTriangle } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { GoogleSheetWorkbook } from '@/components/app/google-sheet-workbook';
import { SpreadsheetPicker, type SpreadsheetChoice } from '@/components/app/spreadsheet-picker';
import { GoogleConnectionError } from '@/lib/google/connection';
import { managedSheetIds, syncDataTabs } from '@/lib/google/data-sync';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { listSpreadsheets } from '@/lib/google/spreadsheet-list';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { loadWorkbook, type LoadedWorkbook } from '@/lib/google/workbook-api';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableur Google' };
export const dynamic = 'force-dynamic';

const SPREADSHEET_ID = /^[A-Za-z0-9_-]{10,200}$/;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default async function TableurPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { team } = await requireTeam();
  const { id: requested } = await searchParams;
  // Compte relié avant la création automatique du tableur Aumatly : il est créé maintenant, sans nouvelle liaison.
  await ensureGoogleFiles(team.id);
  const aumatlySheets = await googleSheetsForTeam(team.id);
  const aumatlyIds = new Set(aumatlySheets.map((sheet) => sheet.spreadsheetId));
  const asked = requested && SPREADSHEET_ID.test(requested) ? requested : null;
  const opensAumatly = aumatlySheets.length > 0 && (!asked || aumatlyIds.has(asked));
  // La liste vient de Google Drive à chaque ouverture ; les onglets Demandes et E-mails sont mis à jour avant d'ouvrir le
  // tableur Aumatly (4 secondes au plus : sinon la mise à jour se termine en arrière-plan).
  const [list] = await Promise.all([
    listSpreadsheets(team.id),
    opensAumatly ? Promise.race([syncDataTabs(team.id), wait(4000)]) : null,
  ]);

  const choices: SpreadsheetChoice[] = [
    ...aumatlySheets.map((sheet) => {
      const live = list.items.find((item) => item.id === sheet.spreadsheetId);
      return { id: sheet.spreadsheetId, name: live?.name ?? 'Aumatly — Entreprise', modifiedAt: live?.modifiedAt ?? null, owner: null, lastEditor: live?.lastEditor ?? null, aumatly: true };
    }),
    ...list.items.filter((item) => !aumatlyIds.has(item.id)).map((item) => ({ ...item, aumatly: false })),
  ];
  const selected = asked ?? choices[0]?.id ?? null;

  let loaded: LoadedWorkbook | null = null;
  let error: { message: string; reconnect: boolean } | null = null;
  if (selected) {
    try {
      loaded = await loadWorkbook(team.id, selected);
    } catch (caught) {
      error = { message: caught instanceof Error ? caught.message : 'Ce tableur n’a pas pu être ouvert.', reconnect: caught instanceof GoogleConnectionError };
    }
  }
  const managed = selected && aumatlyIds.has(selected) ? await managedSheetIds(team.id, selected) : [];
  const linked = aumatlySheets.length > 0 || list.items.length > 0;

  return (
    <>
      <PageHeader title="Tableur Google" description="Vos tableurs Google, tenus à jour depuis votre Drive et ouverts ici avec tous les outils : chaque modification est enregistrée dans Google Sheets." />
      {!linked ? (
        <div className="space-y-3 border-t py-6">
          <p className="text-sm">Google Sheets n’est pas encore relié à cet espace. Une seule autorisation relie Sheets et toutes vos applications Google.</p>
          {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
          <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>
        </div>
      ) : (
        <div className="space-y-4">
          <SpreadsheetPicker choices={choices} selected={selected} />
          {list.notice && <p className="text-warning flex items-center gap-2 text-sm"><AlertTriangle className="size-4 shrink-0" aria-hidden /> {list.notice}</p>}
          {loaded && selected ? (
            <GoogleSheetWorkbook
              key={`${selected}:${loaded.revision ?? ''}`}
              initial={loaded.workbook}
              spreadsheetId={selected}
              revision={loaded.revision}
              url={loaded.url}
              truncated={loaded.truncated}
              managedSheetIds={managed}
            />
          ) : (
            <div className="space-y-3 border-t py-6" role="alert">
              <p className="text-sm">{error?.message ?? 'Choisissez un tableur, ou créez-en un nouveau.'}</p>
              {error?.reconnect && <Button asChild variant="outline"><a href="/api/google/start">Reconnecter Google</a></Button>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
