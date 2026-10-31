import type { Metadata } from "next";
import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { db } from "@/lib/db/drizzle";
import { leads } from "@/lib/db/schema";
import { requireTeam } from "@/lib/team";
import { formatWeddingDate } from "@/lib/leads/render";
import { CouplesImport } from "./import-button";

export const metadata: Metadata = { title: "Couples" };
export const dynamic = "force-dynamic";

export default async function CouplesPage({ searchParams }: { searchParams?: Promise<{ erreur?: string }> }) {
  const { team } = await requireTeam();
  const params = (await searchParams) ?? {};
  const rows = await db.select().from(leads).where(eq(leads.teamId, team.id)).orderBy(desc(leads.createdAt));

  return (
    <>
      <PageHeader title="Couples" description="Annuaire CRM de vos couples : événement, lieu, budget, statut et dernier contact.">
        <div className="flex flex-wrap items-center gap-2">
          <CouplesImport />
          <Button asChild><Link href="/dashboard/demandes/nouvelle">+ Ajouter un couple</Link></Button>
        </div>
      </PageHeader>
      {params.erreur && (
        <p role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Demande introuvable. Elle a peut-être été supprimée.
        </p>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={Users} title="Aucun couple pour l’instant">
          Les demandes reçues alimenteront automatiquement cet annuaire.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  <th className="px-5 py-3 font-medium">Couple</th>
                  <th className="px-3 py-3 font-medium">Mariage</th>
                  <th className="px-3 py-3 font-medium">Lieu</th>
                  <th className="px-3 py-3 font-medium">Budget</th>
                  <th className="px-3 py-3 font-medium">Statut</th>
                  <th className="px-3 py-3 font-medium">Dernier contact</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((lead) => (
                  <tr key={lead.id} className="hover:bg-muted/40">
                    <td className="px-5 py-3.5">
                      <Link href={`/dashboard/couples/${lead.id}`} className="font-medium hover:underline">{lead.coupleName}</Link>
                      <p className="text-muted-foreground truncate text-xs">{lead.email ?? lead.phone ?? "—"}</p>
                    </td>
                    <td className="px-3 py-3.5">{formatWeddingDate(lead.weddingDate) || "—"}</td>
                    <td className="px-3 py-3.5">{lead.location ?? "—"}</td>
                    <td className="px-3 py-3.5">{lead.budget ? `${lead.budget.toLocaleString("fr-FR")} €` : "—"}</td>
                    <td className="px-3 py-3.5"><Badge variant="muted">{lead.status}</Badge></td>
                    <td className="px-3 py-3.5 text-muted-foreground text-xs">{lead.lastContactAt ? new Intl.DateTimeFormat("fr-FR", { dateStyle: "short" }).format(lead.lastContactAt) : new Intl.DateTimeFormat("fr-FR", { dateStyle: "short" }).format(lead.createdAt)}</td>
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