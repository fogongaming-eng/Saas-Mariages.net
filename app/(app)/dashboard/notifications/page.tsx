import type { Metadata } from 'next';
import Link from 'next/link';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { Bell, Clock, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { db } from '@/lib/db/drizzle';
import { notifications } from '@/lib/db/schema';
import { requireTeam } from '@/lib/team';
import { completeNotificationAction, dismissNotificationAction, generateReplyAction, reopenNotificationAction } from './actions';

export const metadata: Metadata = { title: 'À traiter' };
export const dynamic = 'force-dynamic';

const dateTime = (date: Date) => date.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  const { team } = await requireTeam();
  const { erreur } = await searchParams;
  const rows = await db.select().from(notifications)
    .where(and(eq(notifications.teamId, team.id), inArray(notifications.status, ['open', 'later'])))
    .orderBy(desc(notifications.createdAt)).limit(100);
  const open = rows.filter((row) => row.status === 'open');
  const later = rows.filter((row) => row.status === 'later');

  return (
    <>
      <PageHeader title="À traiter" description="Chaque nouvelle demande, réponse prête ou relance arrive ici. Générez une réponse avec l’IA, répondez, ou fermez avec ✕ pour y revenir plus tard." />
      {erreur && <p className="bg-destructive/10 text-destructive mb-6 rounded-lg px-3 py-2.5 text-sm" role="alert">{erreur}</p>}
      {open.length === 0 ? (
        <EmptyState icon={Bell} title="Rien à traiter pour le moment">Les nouvelles demandes et les relances à faire apparaîtront ici.</EmptyState>
      ) : (
        <div className="space-y-4">
          {open.map((item) => (
            <Card key={item.id}>
              <CardContent className="space-y-4 px-5 py-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-medium">{item.title}</p>
                    <p className="text-muted-foreground text-xs">{dateTime(item.createdAt)}</p>
                  </div>
                  <form action={dismissNotificationAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <Button type="submit" variant="ghost" size="icon" aria-label="Fermer et répondre plus tard" title="Fermer — répondre plus tard"><X /></Button>
                  </form>
                </div>
                <pre className="text-muted-foreground font-sans text-sm whitespace-pre-wrap">{item.body}</pre>
                <div className="flex flex-wrap gap-2">
                  {item.leadId && (
                    <form action={generateReplyAction}>
                      <input type="hidden" name="id" value={item.id} />
                      <SubmitButton pendingLabel="Rédaction en cours (10-40 s)…"><Sparkles /> Générer une réponse IA</SubmitButton>
                    </form>
                  )}
                  {item.leadId && <Button asChild variant="outline"><Link href={`/dashboard/demandes/${item.leadId}`}>Répondre</Link></Button>}
                  <form action={completeNotificationAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <Button type="submit" variant="ghost">Marquer comme traité</Button>
                  </form>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {later.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold"><Clock className="text-primary size-4" /> Pour plus tard</h2>
          <div className="space-y-2">
            {later.map((item) => (
              <Card key={item.id} className="py-3">
                <CardContent className="flex items-center justify-between gap-4 px-5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="text-muted-foreground text-xs">{dateTime(item.createdAt)}</p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <form action={reopenNotificationAction}><input type="hidden" name="id" value={item.id} /><Button type="submit" variant="outline" size="sm">Rouvrir</Button></form>
                    {item.leadId && <Button asChild size="sm" variant="outline"><Link href={`/dashboard/demandes/${item.leadId}`}>Répondre</Link></Button>}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
