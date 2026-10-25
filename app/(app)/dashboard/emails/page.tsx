import type { Metadata } from 'next';
import Link from 'next/link';
import { and, count, desc, eq, gte, ilike, or, sql, type SQL } from 'drizzle-orm';
import { ArrowRight, Inbox, Mail, Search } from 'lucide-react';
import { MailboxRefreshButton } from '@/components/app/mailbox-refresh-button';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/db/drizzle';
import { leads, MAIL_CATEGORIES, mailItems, mailboxSyncs, type MailCategory } from '@/lib/db/schema';
import { LABELS } from '@/lib/mailbox/triage-labels';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'E-mails triés' };
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const CATEGORY_LABELS: Record<MailCategory, string> = {
  demande: 'Demandes',
  couple: 'Conversations',
  administratif: 'Administratif',
  publicite: 'Publicités',
  autre: 'Autres',
};
const formatDay = (date: Date) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);
const formatDateTime = (date: Date | null) => date
  ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
  : 'Date inconnue';

export default async function EmailsPage({ searchParams }: {
  searchParams: Promise<{ categorie?: string; q?: string; page?: string }>;
}) {
  const { team } = await requireTeam();
  const params = await searchParams;
  const category = (MAIL_CATEGORIES as readonly string[]).includes(params.categorie ?? '')
    ? params.categorie as MailCategory
    : null;
  const query = params.q?.trim().slice(0, 100) ?? '';
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? '1', 10) || 1));
  const filters: SQL[] = [eq(mailItems.teamId, team.id)];
  if (category) filters.push(eq(mailItems.category, category));
  if (query) filters.push(or(ilike(mailItems.sender, `%${query}%`), ilike(mailItems.subject, `%${query}%`))!);

  const now = new Date();
  const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));
  const receivedAt = sql<Date>`coalesce(${mailItems.receivedAt}, ${mailItems.createdAt})`;
  const receivedDay = sql<string>`to_char(date_trunc('day', ${receivedAt}), 'YYYY-MM-DD')`;

  const [categories, [{ value: total }], [{ value: matching }], rows, daily, decisions, [{ value: needsReview }], [connection]] = await Promise.all([
    db.select({ category: mailItems.category, value: count() })
      .from(mailItems).where(eq(mailItems.teamId, team.id)).groupBy(mailItems.category),
    db.select({ value: count() }).from(mailItems).where(eq(mailItems.teamId, team.id)),
    db.select({ value: count() }).from(mailItems).where(and(...filters)),
    db.select({
      id: mailItems.id,
      sender: mailItems.sender,
      subject: mailItems.subject,
      receivedAt: mailItems.receivedAt,
      createdAt: mailItems.createdAt,
      category: mailItems.category,
      decidedBy: mailItems.decidedBy,
      reason: mailItems.reason,
      labeled: mailItems.labeled,
      leadId: leads.id,
      coupleName: leads.coupleName,
    })
      .from(mailItems)
      .leftJoin(leads, and(eq(leads.id, mailItems.leadId), eq(leads.teamId, team.id)))
      .where(and(...filters))
      .orderBy(desc(receivedAt), desc(mailItems.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ day: receivedDay, value: count() })
      .from(mailItems)
      .where(and(eq(mailItems.teamId, team.id), gte(receivedAt, firstDay)))
      .groupBy(receivedDay)
      .orderBy(receivedDay),
    db.select({ decision: mailItems.decidedBy, value: count() })
      .from(mailItems).where(eq(mailItems.teamId, team.id)).groupBy(mailItems.decidedBy),
    db.select({ value: count() }).from(mailItems)
      .where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ status: mailboxSyncs.status, email: mailboxSyncs.email, lastSyncAt: mailboxSyncs.lastSyncAt })
      .from(mailboxSyncs).where(eq(mailboxSyncs.teamId, team.id)).orderBy(sql`${mailboxSyncs.lastSyncAt} desc nulls last`).limit(1),
  ]);

  const countFor = (value: MailCategory) => categories.find((row) => row.category === value)?.value ?? 0;
  const dailyCounts = new Map(daily.map((row) => [row.day, row.value]));
  const trend = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(firstDay);
    date.setUTCDate(firstDay.getUTCDate() + index);
    const day = date.toISOString().slice(0, 10);
    return { day, date, value: dailyCounts.get(day) ?? 0 };
  });
  const maxDay = Math.max(1, ...trend.map((item) => item.value));
  const pages = Math.max(1, Math.ceil(matching / PAGE_SIZE));
  const pageHref = (target: number) => {
    const search = new URLSearchParams();
    if (category) search.set('categorie', category);
    if (query) search.set('q', query);
    if (target > 1) search.set('page', String(target));
    const suffix = search.toString();
    return `/dashboard/emails${suffix ? `?${suffix}` : ''}`;
  };
  const categoryHref = (value: MailCategory | null) => {
    const search = new URLSearchParams();
    if (value) search.set('categorie', value);
    if (query) search.set('q', query);
    const suffix = search.toString();
    return `/dashboard/emails${suffix ? `?${suffix}` : ''}`;
  };
  const sourceLabel = (value: string) => value === 'regle' ? 'Règle' : value === 'ia' ? 'IA' : 'À vérifier';

  return (
    <>
      <PageHeader title="E-mails triés" description="Visualisez les e-mails lus et classés par Aumatly, puis retrouvez les demandes qui leur sont liées.">
        {connection && <MailboxRefreshButton lastSyncAt={connection.lastSyncAt?.toISOString() ?? null} />}
        <Button asChild variant="outline"><Link href="/dashboard/demandes">Toutes les demandes <ArrowRight /></Link></Button>
      </PageHeader>

      <section aria-labelledby="mail-summary-title" className="mb-8">
        <h2 id="mail-summary-title" className="mb-3 text-sm font-medium">Répartition de votre boîte · {total} e-mails</h2>
        {total === 0 ? (
          <EmptyState icon={Inbox} title="Aucun e-mail trié pour l’instant">
            {connection
              ? `Le compte ${connection.email} est connecté. Les e-mails apparaîtront ici dès leur premier tri.`
              : <>Connectez Gmail pour commencer le tri, ou consultez <Link href="/dashboard/automatisations" className="underline">les connexions</Link>.</>}
          </EmptyState>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {MAIL_CATEGORIES.map((value) => {
              const amount = countFor(value);
              return (
                <Link
                  key={value}
                  href={categoryHref(value)}
                  aria-label={`${CATEGORY_LABELS[value]} : ${amount} e-mails`}
                  className={cn('rounded-lg border bg-card p-4 transition-colors hover:bg-muted/40', category === value && 'border-primary ring-1 ring-primary')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{CATEGORY_LABELS[value]}</span>
                    <span className="tabular-nums text-sm font-semibold">{amount}</span>
                  </div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`Part des e-mails ${CATEGORY_LABELS[value].toLowerCase()}`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={amount}>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(amount / total) * 100}%` }} />
                  </div>
                  <p className="text-muted-foreground mt-2 truncate text-xs">{LABELS[value].replace('Aumatly/', '')}</p>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {total > 0 && (
        <section aria-label="Origine et contrôle du tri" className="mb-8 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Classés par règles', count: decisions.find((item) => item.decision === 'regle')?.value ?? 0 },
            { label: 'Classés avec l’IA', count: decisions.find((item) => item.decision === 'ia')?.value ?? 0 },
            { label: 'À vérifier', count: needsReview },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border bg-card px-4 py-3">
              <p className="text-muted-foreground text-xs">{item.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{item.count}<span className="text-muted-foreground ml-1 text-xs font-normal">/ {total}</span></p>
              <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full">
                <div className="bg-primary h-full rounded-full" style={{ width: `${(item.count / total) * 100}%` }} />
              </div>
            </div>
          ))}
        </section>
      )}

      {total > 0 && (
        <section aria-labelledby="mail-trend-title" className="mb-8 rounded-lg border bg-card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="mail-trend-title" className="font-medium">Activité des 14 derniers jours</h2>
            <p className="text-muted-foreground text-xs">D’après la date de réception des e-mails</p>
          </div>
          <div className="grid grid-cols-7 gap-2 sm:grid-cols-14" role="img" aria-label={`Graphique du nombre d’e-mails reçus par jour sur 14 jours. ${trend.map((item) => `${formatDay(item.date)} : ${item.value}`).join(', ')}`}>
            {trend.map((item) => (
              <div key={item.day} className="min-w-0 text-center" title={`${formatDay(item.date)} : ${item.value} e-mail${item.value === 1 ? '' : 's'}`}>
                <p className="text-muted-foreground mb-1 text-[10px] tabular-nums">{item.value}</p>
                <div className="flex h-20 items-end justify-center rounded-sm bg-muted/50">
                  <div className="w-full rounded-sm bg-primary/80" style={{ height: `${item.value ? Math.max(8, (item.value / maxDay) * 100) : 2}%` }} />
                </div>
                <p className="text-muted-foreground mt-1 truncate text-[10px]">{formatDay(item.date)}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Filtrer les e-mails par catégorie">
          <Link href={categoryHref(null)} className={cn('rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors', !category ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
            Tous <span className="opacity-70">{total}</span>
          </Link>
          {MAIL_CATEGORIES.map((value) => (
            <Link key={value} href={categoryHref(value)} className={cn('rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors', category === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>
              {CATEGORY_LABELS[value]} <span className="opacity-70">{countFor(value)}</span>
            </Link>
          ))}
        </nav>
        <form action="/dashboard/emails" className="relative lg:w-80">
          {category && <input type="hidden" name="categorie" value={category} />}
          <Search className="text-muted-foreground absolute left-3 top-1/2 size-4 -translate-y-1/2" />
          <Input name="q" defaultValue={query} placeholder="Rechercher expéditeur ou objet…" className="pl-9" />
        </form>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Mail} title={total === 0 ? 'Vos e-mails apparaîtront ici' : 'Aucun e-mail pour ce filtre'}>
          {total === 0
            ? 'Aumatly conserve l’expéditeur, l’objet, la catégorie et la décision de tri. Le contenu des messages n’est pas affiché ici.'
            : 'Modifiez la recherche ou choisissez une autre catégorie.'}
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
                <tr>
                  <th className="px-4 py-3 font-medium sm:px-5">E-mail</th>
                  <th className="hidden px-3 py-3 font-medium sm:table-cell">Catégorie</th>
                  <th className="hidden px-3 py-3 font-medium md:table-cell">Tri par</th>
                  <th className="hidden px-3 py-3 font-medium lg:table-cell">Libellé Gmail</th>
                  <th className="px-4 py-3 text-right font-medium sm:px-5">Reçu</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((email) => (
                  <tr key={email.id} className="hover:bg-muted/30">
                    <td className="max-w-0 px-4 py-3.5 sm:px-5">
                      <p className="truncate font-medium">{email.subject || '(sans objet)'}</p>
                      <p className="text-muted-foreground mt-1 truncate text-xs">{email.sender || 'Expéditeur inconnu'}{email.leadId && email.coupleName ? <> · <Link href={`/dashboard/demandes/${email.leadId}`} className="relative z-10 text-primary hover:underline">Demande de {email.coupleName}</Link></> : null}</p>
                      {email.reason && <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">{email.reason}</p>}
                      <div className="mt-2 flex flex-wrap gap-1.5 sm:hidden">
                        <Badge variant="muted">{CATEGORY_LABELS[email.category]}</Badge>
                        <Badge variant="outline">{sourceLabel(email.decidedBy)}</Badge>
                        {!email.labeled && <Badge variant="warning">Libellé à réessayer</Badge>}
                      </div>
                    </td>
                    <td className="hidden px-3 py-3.5 sm:table-cell"><Badge variant={email.category === 'demande' ? 'success' : 'muted'}>{CATEGORY_LABELS[email.category]}</Badge></td>
                    <td className="text-muted-foreground hidden px-3 py-3.5 md:table-cell">{sourceLabel(email.decidedBy)}</td>
                    <td className="hidden px-3 py-3.5 lg:table-cell">
                      {email.labeled ? <span className="text-success text-xs">Posé dans Gmail</span> : <Badge variant="warning">À réessayer</Badge>}
                    </td>
                    <td className="text-muted-foreground whitespace-nowrap px-4 py-3.5 text-right text-xs sm:px-5">{formatDateTime(email.receivedAt ?? email.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pages des e-mails">
          {page > 1 ? <Link href={pageHref(page - 1)} className="text-primary font-medium hover:underline">← Précédents</Link> : <span />}
          <span className="text-muted-foreground">Page {page} sur {pages} · {matching} e-mails</span>
          {page < pages ? <Link href={pageHref(page + 1)} className="text-primary font-medium hover:underline">Suivants →</Link> : <span />}
        </nav>
      )}
    </>
  );
}
