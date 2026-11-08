import type { Metadata } from 'next';
import Link from 'next/link';
import { and, desc, eq, ilike, isNull, or, sql } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { db } from '@/lib/db/drizzle';
import { leads, priceItems, quotes, workTasks } from '@/lib/db/schema';
import { searchSettings } from '@/components/app/settings-index';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Recherche' };
export const dynamic = 'force-dynamic';

const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
/** Le texte tapé, protégé pour un motif LIKE (les % et _ tapés sont cherchés tels quels). */
const pattern = (query: string) => `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

/** Recherche de toute l'espace, depuis la barre latérale : clients, devis, tâches, prestations et réglages. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { team, user } = await requireTeam();
  const query = ((await searchParams).q ?? '').trim().slice(0, 100);
  const like = pattern(query);
  const number = /^\d{1,9}$/.test(query) ? Number(query) : null;
  const [clients, quoteRows, taskRows, items] = query ? await Promise.all([
    db.select({ id: leads.id, name: leads.coupleName, email: leads.email, date: leads.weddingDate, location: leads.location, status: leads.status }).from(leads)
      .where(and(eq(leads.teamId, team.id), or(ilike(leads.coupleName, like), ilike(leads.email, like), ilike(leads.location, like), ilike(leads.phone, like))))
      .orderBy(desc(leads.updatedAt)).limit(20),
    db.select({ id: quotes.id, status: quotes.status, total: quotes.totalCents, leadId: quotes.leadId, client: leads.coupleName }).from(quotes)
      .leftJoin(leads, and(eq(leads.id, quotes.leadId), eq(leads.teamId, team.id)))
      .where(and(eq(quotes.teamId, team.id), number ? or(eq(quotes.id, number), ilike(leads.coupleName, like)) : ilike(leads.coupleName, like)))
      .orderBy(desc(quotes.createdAt)).limit(20),
    db.select({ id: workTasks.id, title: workTasks.title, status: workTasks.status }).from(workTasks)
      .where(and(eq(workTasks.teamId, team.id), isNull(workTasks.deletedAt), or(ilike(workTasks.title, like), ilike(workTasks.description, like))))
      .orderBy(sql`${workTasks.status} = 'terminee'`, desc(workTasks.updatedAt)).limit(20),
    db.select({ id: priceItems.id, name: priceItems.name, price: priceItems.priceCents, unit: priceItems.unit }).from(priceItems)
      .where(and(eq(priceItems.teamId, team.id), or(ilike(priceItems.name, like), ilike(priceItems.description, like)))).limit(20),
  ]) : [[], [], [], []];
  const settings = query ? searchSettings(query).filter((entry) => user.kind !== 'profil' || entry.href !== '/dashboard/compte') : [];
  const total = clients.length + quoteRows.length + taskRows.length + items.length + settings.length;

  const section = (title: string, rows: React.ReactNode[]) => rows.length ? (
    <section aria-label={title} className="space-y-2">
      <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{title}</h2>
      <ul className="bg-card divide-y overflow-hidden rounded-xl border">{rows}</ul>
    </section>
  ) : null;
  const row = (key: string, href: string, title: string, detail: string | null, badge?: string) => (
    <li key={key}>
      <Link href={href} className="hover:bg-muted/60 flex items-center gap-3 px-4 py-3 transition-colors">
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span>{detail && <span className="text-muted-foreground block truncate text-xs">{detail}</span>}</span>
        {badge && <Badge variant="muted" className="shrink-0">{badge}</Badge>}
      </Link>
    </li>
  );

  return (
    <>
      <PageHeader title="Recherche" description={query ? `${total} résultat${total > 1 ? 's' : ''} pour « ${query} »` : 'Tapez un nom de client, un lieu, un e-mail, une tâche, une prestation ou un réglage.'} />
      <form action="/dashboard/recherche" method="get" role="search" className="mb-8">
        <input
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Rechercher dans votre espace"
          aria-label="Rechercher dans votre espace"
          className="border-input bg-card h-12 w-full rounded-2xl border px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </form>
      {query && total === 0 && <p className="text-muted-foreground text-sm">Rien ne correspond. Essayez un autre mot (sans accents, ça marche aussi pour les réglages).</p>}
      <div className="space-y-8">
        {section('Clients', clients.map((client) => row(`c-${client.id}`, `/dashboard/demandes/${client.id}`, client.name, [client.date ? formatWeddingDate(client.date) : null, client.location, client.email].filter(Boolean).join(' · ') || null)))}
        {section('Devis', quoteRows.map((quote) => row(`d-${quote.id}`, quote.leadId ? `/dashboard/demandes/${quote.leadId}` : '/dashboard/tarifs', `Devis n° ${quote.id}${quote.client ? ` — ${quote.client}` : ''}`, euros(quote.total), quote.status === 'SIGNÉ' ? 'Signé' : quote.status.toLowerCase())))}
        {section('Tâches', taskRows.map((task) => row(`t-${task.id}`, `/dashboard/taches?portee=equipe&tache=${task.id}`, task.title, null, task.status === 'terminee' ? 'Terminée' : 'À faire')))}
        {section('Prestations', items.map((item) => row(`p-${item.id}`, '/dashboard/tarifs', item.name, `${euros(item.price)} / ${item.unit}`)))}
        {section('Réglages', settings.map((entry) => row(`r-${entry.href}`, entry.href, entry.title, entry.description)))}
      </div>
    </>
  );
}
