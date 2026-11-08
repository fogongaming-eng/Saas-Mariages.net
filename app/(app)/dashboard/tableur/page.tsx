import type { Metadata } from 'next';
import { after } from 'next/server';
import { Suspense } from 'react';
import { PageHeader } from '@/components/app/page-header';
import { SheetEditor, SheetEditorSkeleton } from '@/components/app/tables/sheet-editor';
import { SheetLogo } from '@/components/app/tables/sheet-logo';
import { TablesBrowser } from '@/components/app/tables/tables-browser';
import { TablesPicker } from '@/components/app/tables/tables-picker';
import { Button } from '@/components/ui/button';
import { getIndexedItem, refreshDriveIndexIfStale } from '@/lib/drive/index-service';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { listTables, listTemplates, prefillSources, sourceCounts, tableProposals } from '@/lib/sheets/tables';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableur' };
export const dynamic = 'force-dynamic';

const SPREADSHEET_ID = /^[A-Za-z0-9_-]{10,200}$/;
/** L'index du Drive est relu en arrière-plan s'il a plus d'une minute : la liste suivante reprend les changements faits dans Google. */
const INDEX_MAX_AGE_MS = 60_000;

/**
 * Le tableur : l'entrée du menu ouvre aussitôt le tableur Aumatly (onglets Demandes, E-mails, Tarifs, Devis) ;
 * « Tous les tableaux » ouvre la liste sur le côté. `?id` ouvre un autre tableau ; `?liste=1`, la liste en pleine page.
 */
export default async function TablesPage({ searchParams }: { searchParams: Promise<{ id?: string; liste?: string }> }) {
  const { team, role } = await requireTeam();
  const { id, liste } = await searchParams;

  const list = await listTables(team.id);
  if (!list.linked) {
    return (
      <>
        <PageHeader title="Tableur" description="Vos tableaux Google, ouverts ici avec tous les outils." />
        <div className="flex flex-col items-start gap-3 border-t py-6">
          <SheetLogo className="h-12 w-10" />
          <p className="text-sm">Google Sheets n’est pas encore relié à cet espace. Une seule autorisation relie Sheets et toutes vos applications Google.</p>
          {/* Lien simple : Next ne doit pas précharger une route qui part chez Google. */}
          <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>
        </div>
      </>
    );
  }
  after(() => refreshDriveIndexIfStale(team.id, INDEX_MAX_AGE_MS).catch(() => undefined));
  const counts = await sourceCounts(team.id);
  const [proposals, sources, templates, workbooks] = await Promise.all([
    tableProposals(team.id, counts), prefillSources(team.id, counts), listTemplates(team.id), googleSheetsForTeam(team.id),
  ]);
  const browser = (
    <TablesBrowser
      tables={list.tables}
      proposals={proposals}
      sources={sources}
      templates={templates}
      canManage={role === 'owner'}
      notice={list.notice}
      now={new Date().toISOString()}
    />
  );

  // Le tableau demandé, sinon le tableur Aumatly de la première liaison Google ; à défaut, la liste.
  const target = id && SPREADSHEET_ID.test(id) ? id : (liste ? null : workbooks[0]?.spreadsheetId ?? null);
  if (!target) {
    return (
      <>
        <PageHeader title="Tableur" description="Vos tableaux Google : créez-en un, puis ouvrez-le ici avec tous les outils." />
        {browser}
      </>
    );
  }

  // L'en-tête s'affiche aussitôt (nom lu dans l'index du Drive) ; le tableau arrive en flux dès que Google l'a renvoyé.
  const indexed = await getIndexedItem(team.id, target).catch(() => null);
  return (
    <>
      <PageHeader title={indexed?.name ?? 'Tableur'} description="Chaque modification est enregistrée dans Google Sheets.">
        <TablesPicker>{browser}</TablesPicker>
      </PageHeader>
      <Suspense fallback={<SheetEditorSkeleton />}>
        <SheetEditor teamId={team.id} spreadsheetId={target} />
      </Suspense>
    </>
  );
}
