import type { Metadata } from 'next';
import { AlertTriangle, Check } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { PrestationLibrary } from '@/components/app/prestations/prestation-library';
import { NewTableButton } from '@/components/app/tables/new-table-dialog';
import { Button } from '@/components/ui/button';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { pullPrices, type PriceSyncState } from '@/lib/google/price-sync';
import { categoriesOf, listPrestations } from '@/lib/prestations/service';
import { listTemplates, prefillSources } from '@/lib/sheets/tables';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Prestations' };
export const dynamic = 'force-dynamic';

const time = (iso: string) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso));
const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));
/** L'onglet Tarifs du tableur Aumatly est relu à l'ouverture (1,2 s au plus : sinon la lecture finit en arrière-plan). */
const PULL_WAIT_MS = 1200;

export default async function PrestationsPage() {
  const { team, role } = await requireTeam();
  const [sheets, sync] = await Promise.all([
    googleSheetsForTeam(team.id),
    Promise.race<PriceSyncState | null>([pullPrices(team.id, { maxAgeMs: 60_000 }), wait(PULL_WAIT_MS)]),
  ]);
  const [items, sources, templates] = await Promise.all([listPrestations(team.id), prefillSources(team.id), listTemplates(team.id)]);
  const categories = categoriesOf(items);
  const linked = sheets.length > 0;

  return (
    <>
      <PageHeader
        title="Prestations"
        description="Votre bibliothèque : chaque prestation avec son prix, son unité, sa TVA, ses formules et ses options. Les devis la reprennent telle quelle ; l’IA ne fixe jamais un prix."
      />
      {linked ? (
        <div className="mb-5 space-y-2">
          {sync?.status === 'synced' && <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Check className="text-success size-4" aria-hidden /> Prix synchronisés avec l’onglet Tarifs de votre tableur Aumatly à {time(sync.at)}</p>}
          {sync?.status === 'error' && <p role="alert" className="text-warning flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Onglet Tarifs non relu : {sync.message} La bibliothèque ci-dessous est celle enregistrée dans Aumatly.</p>}
          {sync?.status === 'synced' && sync.problems.length > 0 && (
            <div role="alert" className="bg-warning/10 space-y-1 rounded-lg px-3 py-2 text-sm">
              <p className="font-medium">Lignes à corriger dans l’onglet Tarifs : tant qu’elles restent illisibles, Aumatly garde les valeurs précédentes.</p>
              <ul className="list-disc space-y-0.5 pl-5">{sync.problems.slice(0, 8).map((problem) => <li key={problem}>{problem}</li>)}</ul>
            </div>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground mb-5 flex flex-wrap items-center gap-2 text-sm">
          Reliez Google pour retrouver vos prix dans Google Sheets et en faire des tableaux.
          <Button asChild size="sm" variant="outline"><a href="/api/google/start">Connecter Google</a></Button>
        </p>
      )}
      <PrestationLibrary
        items={items}
        categories={categories}
        canEdit={role === 'owner'}
        actions={linked ? <NewTableButton sources={sources} templates={templates} initial="source:prestations" variant="outline" size="default" label="Nouveau tableau" /> : null}
      />
    </>
  );
}
