import type { Metadata } from 'next';
import Link from 'next/link';
import { asc, eq } from 'drizzle-orm';
import { ExternalLink, FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { destinations, priceItems } from '@/lib/db/schema';
import { isOAuthGoogle } from '@/lib/google/destination';
import { googleServicesOf } from '@/lib/google/destination';
import { requireTeam } from '@/lib/team';
import { ImportPricesButton, PriceForm } from './price-forms';

export const metadata: Metadata = { title: 'Catalogue des tarifs' };
export const dynamic = 'force-dynamic';

export default async function PricesPage() {
  const { team, role } = await requireTeam();
  const [items, googleRows] = await Promise.all([
    db.select().from(priceItems).where(eq(priceItems.teamId, team.id)).orderBy(asc(priceItems.name)),
    db.select().from(destinations).where(eq(destinations.teamId, team.id)),
  ]);
  const sheets = googleRows.find((row) => row.enabled && isOAuthGoogle(row.kind, row.config));

  return (
    <>
      <h1 className="text-2xl font-bold text-white tracking-tight">
        Catalogue & Devis
      </h1>
      <p className="text-muted-foreground mt-1" style={{ color: "var(--a1a1aa)", fontSize: 13 }}>
        Les prix des devis viennent de ce catalogue, jamais de l'IA. VÃ©rifiez chaque proposition avant de la transmettre.
      </p>

      {/* Surface Catalogue L1 */}
      <Card className="mt-6 bg-[#0c0c0e] border [#1f1f23] rounded-2xl p-6" style={{ borderColor: "#1f1f23" }}>
        <CardHeader className="mb-4">
          <h3 className="font-medium" style={{ color: "var(--f5)", fontWeight: 500 }}>
            Google Sheets
          </h3>
        </CardHeader>
        <CardContent>
          {sheets?.config && sheets.enabled && isOAuthGoogle('google', sheets.config)
            ? (
              <Badge variant="success" style={{ color: "var(--gr)", fontSize: 12 }}>
                â— SynchronisÃ© avec Google Sheets
              </Badge>
            )
            : (
              <p className="text-muted-foreground text-sm" style={{ color: "var(--777777)", marginBottom: 12 }}>
                Non connectÃ©. Importez vos tarifs depuis Google Sheets ou ajoutez-les manuellement.
              </p>
            )
          }
          {sheets?.config && sheets.enabled && isOAuthGoogle('google', sheets.config)
            ? (
              <Button asChild variant="outline" style={{ marginTop: 8 }}>
                <a href={sheets.config.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheets.config.spreadsheetId)}/edit` : "#"} target="_blank" rel="noreferrer">
                  Ouvrir le tableur <ExternalLink />
                </a>
              </Button>
            )
            : (
              <Button asChild style={{ background: "var(--s1)", color: "#fff", borderRadius: 10, padding: "10px 16px", fontSize: 12, border: "0", marginTop: 8 }}>
                Connecter Google Sheets
              </Button>
            )}
        </CardContent>
      </Card>

      {/* Cartes des Prestations L2 */}
      <section className="mt-6 space-y-4" aria-label="Prestations et tarifs">
        {items.filter((item) => item.active).map((item) => (
          <div
            key={item.id}
            className="bg-[#131316] border [#242429] rounded-lg p-5 transition-colors hover:border-[var(--vi)]"
            style={{ borderColor: "#242429", background: "#131316", color: "var(--f5)" }}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg flex-shrink-0 flex items-center justify-center" style={{ background: "var(--s2)", color: "var(--gr)" }}>
                {item.name?.substring(0, 2)?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium line-clamp-2" style={{ fontWeight: 500 }}>
                  {item.name}
                </p>
                <p className="text-opacity-60 text-sm line-clamp-1" style={{ color: "var(--777777)" }}>
                  {item.description}
                </p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between">
              <div className="text-sm">
                <span className="text-orange-400 font-medium" style={{ color: "#FF62B8" }}>HT</span>
                <span className="ml-2 opacity-70" style={{ color: "var(--777777)" }}>
                  {(item as any).unitPrice ?? (item as any).price ?? 0}â‚¬
                </span>
              </div>
              <Badge variant="outline" style={{ background: "var(--s1)", color: "var(--f5)", borderColor: "var(--mu)" }}>
                TTC {((item as any).totalPrice ?? ((item.priceCents * (1 + (item.vatRate ?? 20) / 100)) / 100).toFixed(2))}â‚¬ {((item as any).taxRate ?? item.vatRate)}%
              </Badge>
            </div>
          </div>
        ))}
        {items.every((item) => !item.active) && (
          <p className="text-muted-foreground text-sm rounded-lg border border-dashed px-4 py-4 text-center" style={{ color: "var(--777777)", borderColor: "var(--s2)" }}>
            Ajoutez les prix de vos prestations. Ils ne seront jamais calculÃ©s par l'IA.
          </p>
        )}
        {role === 'owner' && (
          <PriceForm canEdit />
        )}
      </section>
    </>
  );
}
