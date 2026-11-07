import type { Metadata } from 'next';
import Link from 'next/link';
import { and, desc, eq, ne } from 'drizzle-orm';
import { FileSignature } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { SubmitButton } from '@/components/submit-button';
import { db } from '@/lib/db/drizzle';
import { leads, quotes, type Quote } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { NewContractDialog } from '@/components/app/new-contract-dialog';
import { setDepositReceivedAction } from './actions';

export const metadata: Metadata = { title: 'Contrats et paiements' };
export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

type State = 'Signé' | 'Devis préparé';

export default async function ContractsPage() {
  const { team } = await requireTeam();
  const [leadRows, quoteRows] = await Promise.all([
    db.select().from(leads).where(and(eq(leads.teamId, team.id), ne(leads.status, 'perdu'))).orderBy(desc(leads.updatedAt)),
    db.select().from(quotes).where(eq(quotes.teamId, team.id)).orderBy(desc(quotes.createdAt)),
  ]);

  const latestQuoteByLead = new Map<number, Quote>();
  for (const quote of quoteRows) if (!latestQuoteByLead.has(quote.leadId)) latestQuoteByLead.set(quote.leadId, quote);

  // Une ligne par client qui a un devis ou un contrat signé. Les montants viennent du devis (centimes) ou du montant
  // signé saisi (euros) ; aucun pourcentage d'acompte ni échéance n'est supposé.
  const rows = leadRows.flatMap((lead) => {
    const quote = latestQuoteByLead.get(lead.id) ?? null;
    if (!quote && lead.status !== 'gagne') return [];
    const signed = lead.status === 'gagne' || quote?.status === 'SIGNÉ';
    const totalCents = signed && lead.signedAmount != null ? lead.signedAmount * 100 : quote?.totalCents ?? null;
    return [{ lead, quote, totalCents, state: (signed ? 'Signé' : 'Devis préparé') as State }];
  });
  const signedRows = rows.filter((row) => row.state === 'Signé');
  const totalSigned = signedRows.reduce((sum, row) => sum + (row.totalCents ?? 0), 0);
  const depositsReceived = signedRows.filter((row) => row.lead.depositReceived).length;

  return (
    <>
      <PageHeader title="Contrats et paiements" description="Les devis signés, leur montant et l’acompte reçu, tels que vous les avez enregistrés.">
        <NewContractDialog
          leads={leadRows.filter((lead) => latestQuoteByLead.has(lead.id)).map((lead) => ({ id: lead.id, coupleName: lead.coupleName }))}
          quotes={quoteRows.map((quote) => ({ id: quote.id, leadId: quote.leadId, totalCents: quote.totalCents, status: quote.status }))}
        />
      </PageHeader>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card><CardHeader className="pb-2"><CardTitle className="text-muted-foreground text-sm font-medium">Contrats signés</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{signedRows.length}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-muted-foreground text-sm font-medium">Montant signé</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{money.format(totalSigned / 100)}</p></CardContent></Card>
        <Card><CardHeader className="pb-2"><CardTitle className="text-muted-foreground text-sm font-medium">Acomptes reçus</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{depositsReceived} / {signedRows.length}</p></CardContent></Card>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={FileSignature} title="Aucun devis ni contrat pour le moment">
          Préparez un devis depuis une demande : il apparaîtra ici, puis passera « signé » quand le client l’aura accepté.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  <th className="px-5 py-3 font-medium">Client</th>
                  <th className="hidden px-3 py-3 font-medium sm:table-cell">Mariage</th>
                  <th className="px-3 py-3 font-medium">État</th>
                  <th className="px-3 py-3 font-medium">Montant</th>
                  <th className="px-5 py-3 text-right font-medium">Acompte</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ lead, totalCents, state }) => (
                  <tr key={lead.id} className="hover:bg-muted/40">
                    <td className="max-w-0 px-5 py-3.5"><Link href={`/dashboard/demandes/${lead.id}`} className="block truncate font-medium hover:underline">{lead.coupleName}</Link></td>
                    <td className="text-muted-foreground hidden px-3 py-3.5 whitespace-nowrap sm:table-cell">{lead.weddingDate ? formatWeddingDate(lead.weddingDate) : '—'}</td>
                    <td className="px-3 py-3.5"><Badge variant={state === 'Signé' ? 'success' : 'muted'}>{state}</Badge></td>
                    <td className="px-3 py-3.5 font-medium whitespace-nowrap">{totalCents == null ? '—' : money.format(totalCents / 100)}</td>
                    <td className="px-5 py-3.5 text-right">
                      {state === 'Signé' ? (
                        <form action={setDepositReceivedAction} className="inline-flex items-center justify-end gap-2">
                          <input type="hidden" name="leadId" value={lead.id} />
                          <input type="hidden" name="received" value={lead.depositReceived ? '0' : '1'} />
                          <Badge variant={lead.depositReceived ? 'success' : 'warning'}>{lead.depositReceived ? 'Reçu' : 'En attente'}</Badge>
                          <SubmitButton size="sm" variant="outline">{lead.depositReceived ? 'Annuler' : 'Marquer reçu'}</SubmitButton>
                        </form>
                      ) : <span className="text-muted-foreground text-xs">Après signature</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
