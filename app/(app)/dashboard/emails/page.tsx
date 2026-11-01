import type { Metadata } from 'next';
import Link from 'next/link';
import { and, count, desc, eq, gte, ilike, or, sql, type SQL } from 'drizzle-orm';
import { ArrowRight, Inbox, Mail, Search } from 'lucide-react';
import { MailboxRefreshButton } from '@/components/app/mailbox-refresh-button';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/db/drizzle';
import { leads, MAIL_CATEGORIES, mailItems, mailboxSyncs, type MailCategory } from '@/lib/db/schema';
import { LABELS } from '@/lib/mailbox/triage-labels';
import { requireTeam } from '@/lib/team';
import { EmailsTable } from '@/components/app/emails-table';
import { EmailStats } from '@/components/app/email-stats';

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

export default async function EmailsPage({ searchParams }: {
  searchParams: Promise<{ categorie?: string; q?: string; page?: string; jour?: string; verifier?: string; tri?: string }>;
}) {
  const { team } = await requireTeam();
  const params = await searchParams;
  const category = (MAIL_CATEGORIES as readonly string[]).includes(params.categorie ?? '')
    ? params.categorie as MailCategory
    : null;
  const query = params.q?.trim().slice(0, 100) ?? '';
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? '1', 10) || 1));
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.jour ?? '') ? params.jour! : null;
  const toReview = params.verifier === '1';
  const decidedBy = params.tri === 'regle' || params.tri === 'ia' ? params.tri : null;
  const receivedAt = sql<Date>`coalesce(${mailItems.receivedAt}, ${mailItems.createdAt})`;
  const receivedDay = sql<string>`to_char(date_trunc('day', ${receivedAt}), 'YYYY-MM-DD')`;
  const filters: SQL[] = [eq(mailItems.teamId, team.id)];
  if (category) filters.push(eq(mailItems.category, category));
  if (query) filters.push(or(ilike(mailItems.sender, `%${query}%`), ilike(mailItems.subject, `%${query}%`))!);
  if (day) filters.push(sql`${receivedDay} = ${day}`);
  if (toReview) filters.push(or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false))!);
  if (decidedBy) filters.push(eq(mailItems.decidedBy, decidedBy));

  const now = new Date();
  const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 13));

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
    db.select({ day: receivedDay, category: mailItems.category, value: count() })
      .from(mailItems)
      .where(and(eq(mailItems.teamId, team.id), gte(receivedAt, firstDay)))
      .groupBy(receivedDay, mailItems.category)
      .orderBy(receivedDay),
    db.select({ decision: mailItems.decidedBy, value: count() })
      .from(mailItems).where(eq(mailItems.teamId, team.id)).groupBy(mailItems.decidedBy),
    db.select({ value: count() }).from(mailItems)
      .where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ status: mailboxSyncs.status, email: mailboxSyncs.email, lastSyncAt: mailboxSyncs.lastSyncAt })
      .from(mailboxSyncs).where(eq(mailboxSyncs.teamId, team.id)).orderBy(sql`${mailboxSyncs.lastSyncAt} desc nulls last`).limit(1),
  ]);

  const countFor = (value: MailCategory) => categories.find((row) => row.category === value)?.value ?? 0;
  const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const trend = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(firstDay);
    date.setUTCDate(firstDay.getUTCDate() + index);
    const key = date.toISOString().slice(0, 10);
    const rowsOfDay = daily.filter((row) => row.day === key);
    return {
      day: key,
      label: formatDay(date),
      longLabel: longDay.format(date),
      value: rowsOfDay.reduce((sum, row) => sum + row.value, 0),
      byCategory: MAIL_CATEGORIES.map((value) => ({ label: CATEGORY_LABELS[value], count: rowsOfDay.find((row) => row.category === value)?.value ?? 0 })),
      href: `/dashboard/emails?jour=${key}`,
    };
  });
  const pages = Math.max(1, Math.ceil(matching / PAGE_SIZE));
  const pageHref = (target: number) => {
    const search = new URLSearchParams();
    if (category) search.set('categorie', category);
    if (query) search.set('q', query);
    if (day) search.set('jour', day);
    if (toReview) search.set('verifier', '1');
    if (decidedBy) search.set('tri', decidedBy);
    if (target > 1) search.set('page', String(target));
    const suffix = search.toString();
    return `/dashboard/emails${suffix ? `?${suffix}` : ''}`;
  };
  // Filtre en cours, rappelé au-dessus de la liste avec un lien pour le retirer.
  const activeFilter = category ? `Catégorie : ${CATEGORY_LABELS[category]}`
    : day ? `Reçus le ${longDay.format(new Date(`${day}T00:00:00Z`))}`
    : toReview ? 'À vérifier'
    : decidedBy === 'regle' ? 'Classés par règles'
    : decidedBy === 'ia' ? 'Classés avec l’IA'
    : null;

  return (
    <>
      <PageHeader title="E-mails triés" description="Visualisez les e-mails lus et classés par Aumatly, puis retrouvez les demandes qui leur sont liées.">
        {connection && <MailboxRefreshButton lastSyncAt={connection.lastSyncAt?.toISOString() ?? null} />}
        <Button asChild variant="outline"><Link href="/dashboard/demandes">Toutes les demandes <ArrowRight /></Link></Button>
      </PageHeader>

      {total === 0 ? (
        <section aria-labelledby="mail-summary-title" className="mb-8">
          <h2 id="mail-summary-title" className="mb-3 text-sm font-medium">Répartition de votre boîte · 0 e-mail</h2>
          <EmptyState icon={Inbox} title="Aucun e-mail trié pour l’instant">
            {connection
              ? `Le compte ${connection.email} est connecté. Les e-mails apparaîtront ici dès leur premier tri.`
              : <>Connectez Gmail pour commencer le tri, ou consultez <Link href="/dashboard/automatisations" className="underline">les connexions</Link>.</>}
          </EmptyState>
        </section>
      ) : (
        <EmailStats
          total={total}
          categories={MAIL_CATEGORIES.map((value) => ({ key: value, label: CATEGORY_LABELS[value], gmailLabel: LABELS[value], count: countFor(value), href: `/dashboard/emails?categorie=${value}` }))}
          decisions={[
            { key: 'regle', label: 'Classés par règles', count: decisions.find((item) => item.decision === 'regle')?.value ?? 0, href: '/dashboard/emails?tri=regle' },
            { key: 'ia', label: 'Classés avec l’IA', count: decisions.find((item) => item.decision === 'ia')?.value ?? 0, href: '/dashboard/emails?tri=ia' },
            { key: 'verifier', label: 'À vérifier', count: needsReview, href: '/dashboard/emails?verifier=1' },
          ]}
          trend={trend}
        />
      )}

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-sm" aria-live="polite">
          {activeFilter ? (
            <span className="bg-muted inline-flex items-center gap-2 rounded-full px-3 py-1.5">
              {activeFilter} · {matching}
              <Link href="/dashboard/emails" className="text-muted-foreground hover:text-foreground" aria-label="Retirer le filtre">✕</Link>
            </span>
          ) : <span className="text-muted-foreground">Tous les e-mails · {total}</span>}
        </p>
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
        <EmailsTable rows={rows} />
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
