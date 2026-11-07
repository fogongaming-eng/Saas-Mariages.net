import type { Metadata } from 'next';
import Link from 'next/link';
import { after } from 'next/server';
import { Suspense } from 'react';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { SheetEditor, SheetEditorSkeleton } from '@/components/app/tables/sheet-editor';
import { SheetLogo } from '@/components/app/tables/sheet-logo';
import { TablesBrowser } from '@/components/app/tables/tables-browser';
import { Button } from '@/components/ui/button';
import { getIndexedItem, refreshDriveIndexIfStale } from '@/lib/drive/index-service';
import { listTables, listTemplates, prefillSources, sourceCounts, tableProposals } from '@/lib/sheets/tables';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Tableaux' };
export const dynamic = 'force-dynamic';

const SPREADSHEET_ID = /^[A-Za-z0-9_-]{10,200}$/;
/** L'index du Drive est relu en arrière-plan s'il a plus d'une minute : la liste suivante reprend les changements faits dans Google. */
const INDEX_MAX_AGE_MS = 60_000;

export default async function TablesPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { team, role } = await requireTeam();
  const { id } = await searchParams;

  if (id && SPREADSHEET_ID.test(id)) {
    // L'en-tête s'affiche aussitôt (nom lu dans l'index du Drive) ; le tableau arrive en flux dès que Google l'a renvoyé.
    const indexed = await getIndexedItem(team.id, id).catch(() => null);
    return (
      <>
        <Link href="/dashboard/tableur" className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" aria-hidden /> Tableaux</Link>
        <PageHeader title={indexed?.name ?? 'Tableau'} description="Modifiez-le ici : chaque changement est enregistré dans Google Sheets." />
        <Suspense fallback={<SheetEditorSkeleton />}>
          <SheetEditor teamId={team.id} spreadsheetId={id} />
        </Suspense>
      </>
    );
  }

  const list = await listTables(team.id);
  if (!list.linked) {
    return (
      <>
        <PageHeader title="Tableaux" description="Vos tableaux Google, rangés comme des fichiers et ouverts ici avec tous les outils." />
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
  const [proposals, sources, templates] = await Promise.all([tableProposals(team.id, counts), prefillSources(team.id, counts), listTemplates(team.id)]);

  return (
    <>
      <PageHeader title="Tableaux" description="Vos tableaux Google, comme des fichiers : créez-en un vide ou prérempli, puis ouvrez-le ici avec tous les outils. Chaque modification est enregistrée dans Google Sheets." />
      <TablesBrowser
        tables={list.tables}
        proposals={proposals}
        sources={sources}
        templates={templates}
        canManage={role === 'owner'}
        notice={list.notice}
        now={new Date().toISOString()}
      />
    </>
  );
}
