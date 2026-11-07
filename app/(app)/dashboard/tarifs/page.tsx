import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import { AlertTriangle, Check, FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { priceItems } from '@/lib/db/schema';
import { googleSheetsForTeam } from '@/lib/google/sheets';
import { pullPrices } from '@/lib/google/price-sync';
import { requireTeam } from '@/lib/team';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { NewTableButton } from '@/components/app/tables/new-table-dialog';
import { listTemplates, prefillSources } from '@/lib/sheets/tables';
import { PriceForm } from './price-forms';

export const metadata: Metadata = { title: 'Tarifs et devis' };
export const dynamic = 'force-dynamic';

const time = (iso: string) => new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso));

export default async function PricesPage() {
  const { team, role } = await requireTeam();
  // Compte relié avant la création automatique du tableur Aumatly : il est créé maintenant, sans nouvelle liaison.
  await ensureGoogleFiles(team.id);
  // L'onglet Tarifs du tableur fait foi : il est relu à chaque ouverture, rien n'est à importer à la main.
  const sync = await pullPrices(team.id);
  const [items, [sheet], sources, sheetTemplates] = await Promise.all([
    db.select().from(priceItems).where(eq(priceItems.teamId, team.id)).orderBy(asc(priceItems.name)),
    googleSheetsForTeam(team.id),
    prefillSources(team.id),
    listTemplates(team.id),
  ]);

  return (
    <>
      <PageHeader title="Tarifs et devis" description="Les prix des devis viennent de ce catalogue, jamais de l’IA. Vérifiez chaque proposition avant de la transmettre." />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><FileSpreadsheet className="size-4" /> Catalogue relié à Google Sheets</CardTitle>
          <CardDescription>
            Vos tarifs vivent dans l’onglet « Tarifs » de votre tableur Aumatly. Modifiez-les ici ou dans le tableur : les deux restent identiques, sans rien importer. Chaque devis prêt est ajouté à l’onglet « Devis ».
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {sheet ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                {/* Un tableau des prestations, prérempli et tenu à jour si on le veut ; il rejoint les autres dans Tableaux. */}
                <NewTableButton sources={sources} templates={sheetTemplates} initial="source:prestations" variant="outline" />
                {sync.status === 'synced' && <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Check className="text-success size-4" aria-hidden /> Synchronisé avec l’onglet Tarifs à {time(sync.at)}</p>}
              </div>
              {sync.status === 'error' && (
                <p role="alert" className="text-warning flex items-start gap-2 text-sm"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Onglet Tarifs illisible pour le moment : {sync.message} Le catalogue ci-dessous est celui enregistré dans Aumatly.</p>
              )}
              {sync.status === 'synced' && sync.problems.length > 0 && (
                <div role="alert" className="bg-warning/10 space-y-1 rounded-lg px-3 py-2 text-sm">
                  <p className="font-medium">Lignes à corriger dans l’onglet Tarifs : tant qu’elles restent illisibles, Aumatly garde les valeurs précédentes.</p>
                  <ul className="list-disc space-y-0.5 pl-5">{sync.problems.slice(0, 8).map((problem) => <li key={problem}>{problem}</li>)}</ul>
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3"><Badge variant="warning">Google Sheets non relié</Badge><Button asChild><a href="/api/google/start">Connecter Google</a></Button></div>
          )}
        </CardContent>
      </Card>
      <section className="space-y-3" aria-label="Prestations et tarifs">
        <h2 className="text-lg font-semibold">Prestations</h2>
        {items.filter((item) => item.active).map((item) => <PriceForm key={`${item.id}:${item.priceCents}:${item.name}:${item.vatRate}:${item.unit}:${item.description ?? ''}`} item={item} canEdit={role === 'owner'} />)}
        {items.every((item) => !item.active) && <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">Ajoutez les prix de vos prestations. Ils ne seront jamais calculés par l’IA.</p>}
        {role === 'owner' && <PriceForm canEdit />}
      </section>
    </>
  );
}
