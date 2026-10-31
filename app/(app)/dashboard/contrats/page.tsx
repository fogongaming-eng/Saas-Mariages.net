import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { FileSignature } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { db } from "@/lib/db/drizzle";
import { leads, quotes, type Quote } from "@/lib/db/schema";
import { requireTeam } from "@/lib/team";
import { NewContractDialog } from "@/components/app/new-contract-dialog";

export const metadata: Metadata = { title: "Contrats & paiements" };
export const dynamic = "force-dynamic";

const money = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function contractState(lead: typeof leads.$inferSelect, quote: Quote | null) {
  if (lead.status === 'gagne' || quote?.status === 'SIGNÉ') return 'Signé';
  if (quote?.status === 'ENVOYÉ' || quote?.status === 'VU') return 'En attente de signature';
  return 'À envoyer';
}

export default async function ContractsPage() {
  const { team } = await requireTeam();
  const [leadRows, quoteRows] = await Promise.all([
    db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.updatedAt)),
    db.select().from(quotes).where(eq(quotes.teamId, team.id)).orderBy(desc(quotes.createdAt)),
  ]);

  const latestQuoteByLead = new Map<number, Quote>();
  for (const quote of quoteRows) {
    if (!latestQuoteByLead.has(quote.leadId)) latestQuoteByLead.set(quote.leadId, quote);
  }

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const rows = leadRows.map((lead) => {
    const quote = latestQuoteByLead.get(lead.id) ?? null;
    const totalCents = quote?.totalCents ?? lead.signedAmount ?? (lead.budget ? lead.budget * 100 : 0);
    const depositCents = Math.round(totalCents * 0.3);
    const dueDate = lead.weddingDate ? addDays(lead.weddingDate, -15) : null;
    const overdue = Boolean(dueDate && dueDate < today && !lead.depositReceived);
    return { lead, quote, totalCents, depositCents, dueDate, overdue, state: contractState(lead, quote) };
  });

  const signed = rows.filter((row) => row.state === 'Signé');
  const totalSigned = signed.reduce((sum, row) => sum + row.totalCents, 0);

  return (
    <>
      <PageHeader title="Contrats & paiements" description="Suivi des contrats, acomptes perçus et soldes restants." />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-4 sm:grid-cols-3">
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Contrats signés</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{signed.length}</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">CA signé</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{money.format(totalSigned / 100)}</p></CardContent></Card>
          <Card><CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Devis émis</CardTitle></CardHeader><CardContent><p className="text-2xl font-semibold">{quoteRows.length}</p></CardContent></Card>
        </div>
        <NewContractDialog leads={leadRows.map((lead) => ({ id: lead.id, coupleName: lead.coupleName }))} quotes={quoteRows.map((quote) => ({ id: quote.id, leadId: quote.leadId, totalCents: quote.totalCents, status: quote.status }))} />
      </div>

      <h2 className="mb-3 text-lg font-semibold">Mariages & contrats</h2>

      {rows.length === 0 ? (
        <EmptyState icon={FileSignature} title="Aucun mariage pour le moment">
          Les demandes apparaîtront ici avec leur état de contrat.
        </EmptyState>
      ) : (
        <div className="mb-8 overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-5 py-3 font-medium">Couple</th>
                <th className="px-3 py-3 font-medium">Date de mariage</th>
                <th className="px-3 py-3 font-medium">État du contrat</th>
                <th className="px-3 py-3 font-medium">Montant total</th>
                <th className="px-3 py-3 font-medium">Acompte demandé (30%)</th>
                <th className="px-3 py-3 font-medium">Acompte reçu</th>
                <th className="px-3 py-3 font-medium">Solde restant</th>
                <th className="px-3 py-3 font-medium">Échéance (J-15)</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map(({ lead, totalCents, depositCents, dueDate, overdue, state }) => (
                <tr key={lead.id} className="hover:bg-muted/40">
                  <td className="px-5 py-3.5"><Link href={`/dashboard/demandes/${lead.id}`} className="font-medium hover:underline">{lead.coupleName}</Link></td>
                  <td className="px-3 py-3.5">{lead.weddingDate ?? "—"}</td>
                  <td className="px-3 py-3.5">
                    <Badge variant={state === 'Signé' ? 'success' : state === 'En attente de signature' ? 'warning' : 'muted'}>{state}</Badge>
                  </td>
                  <td className="px-3 py-3.5 font-medium">{money.format(totalCents / 100)}</td>
                  <td className="px-3 py-3.5">{money.format(depositCents / 100)}</td>
                  <td className="px-3 py-3.5">
                    <Badge variant={lead.depositReceived ? 'success' : overdue ? 'destructive' : 'warning'}>
                      {lead.depositReceived ? 'Oui' : 'Non'}
                    </Badge>
                  </td>
                  <td className="px-3 py-3.5 font-medium">{money.format((totalCents - (lead.depositReceived ? depositCents : 0)) / 100)}</td>
                  <td className="px-3 py-3.5">{dueDate ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}