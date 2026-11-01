import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { destinations, priceItems } from '@/lib/db/schema';
import { isOAuthGoogle } from '@/lib/google/destination';
import { googleServicesOf } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { ensureGoogleFiles } from '@/lib/google/provision';
import { ImportPricesButton, PriceForm } from './price-forms';

export const metadata: Metadata = { title: 'Tarifs et devis' };
export const dynamic = 'force-dynamic';

export default async function PricesPage() {
  const { team, role } = await requireTeam();
  // Compte relié avant la création automatique du tableur Aumatly : il est créé maintenant, sans nouvelle liaison.
  await ensureGoogleFiles(team.id);
  const [items, googleRows] = await Promise.all([
    db.select().from(priceItems).where(eq(priceItems.teamId, team.id)).orderBy(asc(priceItems.name)),
    db.select().from(destinations).where(eq(destinations.teamId, team.id)),
  ]);
  const sheets = googleRows.find((row) => row.enabled && isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('sheets'));
  const sheetUrl = sheets?.config.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheets.config.spreadsheetId)}/edit` : null;

  return (
    <>
      <PageHeader title="Tarifs et devis" description="Les prix des devis viennent de ce catalogue, jamais de l’IA. Vérifiez chaque proposition avant de la transmettre." />
      <Card className="mb-6">
        <CardHeader><CardTitle className="flex items-center gap-2"><FileSpreadsheet className="size-4" /> Catalogue Google Sheets</CardTitle><CardDescription>Le tableur Aumatly contient les onglets « Tarifs » et « Devis ». Modifiez les tarifs dans l’onglet Tarifs, puis importez-les ici. Chaque devis prêt est ajouté à l’onglet Devis.</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {sheetUrl ? (
            <>
              {/* Ouvert dans Aumatly, avec la palette d'outils ; Google Sheets reste à un clic depuis le tableur. */}
              <Button asChild variant="outline"><Link href={`/dashboard/tableur?id=${encodeURIComponent(sheets!.config.spreadsheetId!)}`}>Ouvrir le tableur</Link></Button>
              <ImportPricesButton canEdit={role === 'owner'} />
            </>
          ) : (
            <><Badge variant="warning">Google Sheets non relié</Badge><Button asChild><a href="/api/google/start">Connecter Google</a></Button></>
          )}
        </CardContent>
      </Card>
      <section className="space-y-3" aria-label="Prestations et tarifs">
        <h2 className="text-lg font-semibold">Prestations</h2>
        {items.filter((item) => item.active).map((item) => <PriceForm key={item.id} item={item} canEdit={role === 'owner'} />)}
        {items.every((item) => !item.active) && <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">Ajoutez les prix de vos prestations. Ils ne seront jamais calculés par l’IA.</p>}
        {role === 'owner' && <PriceForm canEdit />}
      </section>
    </>
  );
}
