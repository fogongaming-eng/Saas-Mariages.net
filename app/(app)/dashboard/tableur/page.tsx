import type { Metadata } from 'next';
import Link from 'next/link';
import { and, desc, eq, or } from 'drizzle-orm';
import { FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import { GoogleSheetWorkbook } from '@/components/app/google-sheet-workbook';
import { generateProspectsSheetAction } from './actions';
import { db } from '@/lib/db/drizzle';
import { driveItems } from '@/lib/db/schema';
import { GoogleConnectionError } from '@/lib/google/connection';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { loadWorkbook, type LoadedWorkbook } from '@/lib/google/workbook-api';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Tableur Google' };
export const dynamic = 'force-dynamic';

const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

export default async function TableurPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { team } = await requireTeam();
  const { id: requested } = await searchParams;
  // Compte relié avant la création automatique du tableur Aumatly : il est créé maintenant, sans nouvelle liaison.
  await ensureGoogleFiles(team.id);
  const [aumatlySheets, driveSheets] = await Promise.all([
    googleSheetsForTeam(team.id),
    db.select({ googleId: driveItems.googleId, name: driveItems.name }).from(driveItems)
      .where(and(eq(driveItems.teamId, team.id), eq(driveItems.trashed, false), or(eq(driveItems.kind, 'sheet'), eq(driveItems.mimeType, SHEET_MIME))))
      .orderBy(desc(driveItems.modifiedAt)).limit(30),
  ]);
  // Le tableur Aumatly d'abord, puis les tableurs de votre Drive (les plus récents).
  const choices = [
    ...aumatlySheets.map((sheet) => ({ id: sheet.spreadsheetId, name: 'Tableur Aumatly', hint: sheet.email })),
    ...driveSheets.filter((item) => !aumatlySheets.some((sheet) => sheet.spreadsheetId === item.googleId)).map((item) => ({ id: item.googleId, name: item.name, hint: null })),
  ];
  const selected = requested && /^[A-Za-z0-9_-]{10,200}$/.test(requested) ? requested : choices[0]?.id;

  let loaded: LoadedWorkbook | null = null;
  let error: { message: string; reconnect: boolean } | null = null;
  if (selected) {
    try {
      loaded = await loadWorkbook(team.id, selected);
    } catch (caught) {
      error = { message: caught instanceof Error ? caught.message : 'Ce tableur n’a pas pu être ouvert.', reconnect: caught instanceof GoogleConnectionError };
    }
  }

  return (
    <>
      <PageHeader title="Tableur Google" description="Vos tableurs Google, ouverts ici avec tous les outils : chaque modification est enregistrée dans Google Sheets.">
        {aumatlySheets.length > 0 && (
          <form action={generateProspectsSheetAction.bind(null, {}) as never}>
            <SubmitButton variant="outline">Remplir avec mes demandes</SubmitButton>
          </form>
        )}
      </PageHeader>
      {!selected ? (
        <div className="space-y-3 border-t py-6">
          <p className="text-sm">Google Sheets n’est pas encore relié à cet espace. Une seule autorisation relie Sheets et toutes vos applications Google.</p>
          {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
          <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>
        </div>
      ) : (
        <div className="space-y-4">
          {choices.length > 1 && (
            <nav aria-label="Vos tableurs" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 [scrollbar-width:none]">
              <div className="flex w-max gap-2">
                {choices.map((choice) => (
                  <Link
                    key={choice.id}
                    href={`/dashboard/tableur?id=${encodeURIComponent(choice.id)}`}
                    aria-current={choice.id === selected ? 'page' : undefined}
                    title={choice.hint ?? choice.name}
                    className={cn(
                      'flex max-w-64 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
                      choice.id === selected ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <FileSpreadsheet className="size-4 shrink-0" aria-hidden />
                    <span className="truncate">{choice.name}</span>
                  </Link>
                ))}
              </div>
            </nav>
          )}
          {loaded ? (
            <GoogleSheetWorkbook key={`${selected}:${loaded.revision ?? ''}`} initial={loaded.workbook} spreadsheetId={selected} revision={loaded.revision} url={loaded.url} truncated={loaded.truncated} />
          ) : (
            <div className="space-y-3 border-t py-6" role="alert">
              <p className="text-sm">{error?.message ?? 'Ce tableur n’a pas pu être ouvert.'}</p>
              {error?.reconnect && <Button asChild variant="outline"><a href="/api/google/start">Reconnecter Google</a></Button>}
            </div>
          )}
        </div>
      )}
    </>
  );
}
