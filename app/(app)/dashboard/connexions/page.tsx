import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { Plug } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { db } from "@/lib/db/drizzle";
import { destinations } from "@/lib/db/schema";
import { requireTeam } from "@/lib/team";
import { googleView, isOAuthGoogle } from "@/lib/google/destination";

export const metadata: Metadata = { title: "Connexions" };
export const dynamic = "force-dynamic";

export default async function ConnectionsPage() {
  const { team } = await requireTeam();
  const rows = await db.select().from(destinations).where(eq(destinations.teamId, team.id));

  const googleRows = rows.filter((row) => isOAuthGoogle(row.kind, row.config as Record<string, string>));

  return (
    <>
      <PageHeader title="Connexions" description="État réel des liaisons Google (Gmail, Drive, Calendar) et des destinations de notification.">
        <Button asChild><Link href="/api/google/start?services=gmail,drive,calendar">Connecter Google</Link></Button>
      </PageHeader>

      <h2 className="mb-3 text-lg font-semibold">Google</h2>
      {googleRows.length === 0 ? (
        <EmptyState icon={Plug} title="Aucun compte Google connecté">
          <Button asChild className="mt-4"><Link href="/api/google/start?services=gmail,drive,calendar">Connecter Google</Link></Button>
        </EmptyState>
      ) : (
        <div className="mb-8 grid gap-4">
          {googleRows.map((row) => {
            const view = googleView(row.config as Record<string, string>);
            return (
              <Card key={row.id}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <CardTitle className="text-base">{row.label}</CardTitle>
                  <Badge variant={view.reconnect ? "warning" : "success"}>{view.reconnect ? "À reconnecter" : "Connecté"}</Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{view.email}</p>
                  <div className="flex flex-wrap gap-2">
                    {view.services.length > 0 ? view.services.map((service) => <Badge key={service} variant="muted">{service}</Badge>) : <Badge variant="muted">Aucun service</Badge>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm"><Link href={`/api/google/start?services=${view.services.map((s) => s.toLowerCase()).join(",") || "gmail,drive,calendar"}`}>Reconnecter</Link></Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold">Destinations de notification</h2>
      {rows.filter((row) => !isOAuthGoogle(row.kind, row.config as Record<string, string>)).length === 0 ? (
        <p className="text-muted-foreground text-sm">Aucune destination configurée. Rendez-vous dans Automatisations pour en ajouter.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-5 py-3 font-medium">Nom</th>
                <th className="px-3 py-3 font-medium">Type</th>
                <th className="px-3 py-3 font-medium">État</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.filter((row) => !isOAuthGoogle(row.kind, row.config as Record<string, string>)).map((row) => (
                <tr key={row.id}>
                  <td className="px-5 py-3.5 font-medium">{row.label}</td>
                  <td className="px-3 py-3.5">{row.kind}</td>
                  <td className="px-3 py-3.5"><Badge variant={row.enabled ? "success" : "muted"}>{row.enabled ? "Actif" : "Désactivé"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}