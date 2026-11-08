import type { Metadata } from 'next';
import Link from 'next/link';
import { and, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { ChevronLeft, ChevronRight, Inbox, Mail, Search } from 'lucide-react';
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
import { EmailActivity } from '@/components/app/email-activity';
import { MailFilters, type MailFilter } from '@/components/app/mail-filters';
import { mailActivity, parisDay } from '@/lib/mailbox/activity';

export const metadata: Metadata = { title: 'E-mails' };
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const CATEGORY_LABELS: Record<MailCategory, string> = {
  demande: 'Demandes',
  couple: 'Conversations',
  administratif: 'Administratif',
  publicite: 'Publicités',
  autre: 'Autres',
};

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
  // Jour de réception à l'heure de Paris : le même que dans le calendrier d'activité.
  const receivedDay = parisDay;
  const filters: SQL[] = [eq(mailItems.teamId, team.id)];
  if (category) filters.push(eq(mailItems.category, category));
  if (query) filters.push(or(ilike(mailItems.sender, `%${query}%`), ilike(mailItems.subject, `%${query}%`))!);
  if (day) filters.push(sql`${receivedDay} = ${day}`);
  if (toReview) filters.push(or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false))!);
  if (decidedBy) filters.push(eq(mailItems.decidedBy, decidedBy));

  const [categories, [{ value: total }], [{ value: matching }], rows, activity, decisions, [{ value: needsReview }], [connection]] = await Promise.all([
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
    mailActivity(team.id),
    db.select({ decision: mailItems.decidedBy, value: count() })
      .from(mailItems).where(eq(mailItems.teamId, team.id)).groupBy(mailItems.decidedBy),
    db.select({ value: count() }).from(mailItems)
      .where(and(eq(mailItems.teamId, team.id), or(eq(mailItems.decidedBy, 'defaut'), eq(mailItems.labeled, false)))),
    db.select({ status: mailboxSyncs.status, email: mailboxSyncs.email, lastSyncAt: mailboxSyncs.lastSyncAt })
      .from(mailboxSyncs).where(eq(mailboxSyncs.teamId, team.id)).orderBy(sql`${mailboxSyncs.lastSyncAt} desc nulls last`).limit(1),
  ]);

  const countFor = (value: MailCategory) => categories.find((row) => row.category === value)?.value ?? 0;
  const longDay = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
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
  // La ligne de chiffres au-dessus de la liste : chaque chiffre filtre la liste ; un jour ou un mode de tri s'ajoute en puce.
  const figures: MailFilter[] = [
    { key: 'tous', label: 'Tous', count: total, href: '/dashboard/emails', current: !category && !toReview && !day && !decidedBy },
    ...MAIL_CATEGORIES.map((value) => ({ key: value, label: CATEGORY_LABELS[value], count: countFor(value), href: `/dashboard/emails?categorie=${value}`, current: category === value })),
    { key: 'verifier', label: 'À vérifier', count: needsReview, href: '/dashboard/emails?verifier=1', current: toReview, attention: true },
  ];
  const extra = day ? { label: `Reçus le ${longDay.format(new Date(`${day}T00:00:00Z`))}`, count: matching, clearHref: '/dashboard/emails' }
    : decidedBy ? { label: decidedBy === 'regle' ? 'Classés par règles' : 'Classés avec l’IA', count: matching, clearHref: '/dashboard/emails' }
    : null;

  return (
    <>
      <PageHeader title="E-mails" description="Vos e-mails rangés par catégorie, et les demandes qui en viennent.">
        {connection && <MailboxRefreshButton lastSyncAt={connection.lastSyncAt?.toISOString() ?? null} />}
      </PageHeader>

      {total === 0 ? (
        <EmptyState
          icon={Inbox}
          title="Aucun e-mail pour l’instant"
          action={connection ? undefined : <Button asChild variant="outline"><a href="/api/google/start">Connecter Google</a></Button>}
        >
          {connection
            ? `Les e-mails de ${connection.email} apparaîtront ici après leur premier tri.`
            : 'Connectez Google : vos e-mails seront rangés ici, et chaque demande deviendra une fiche.'}
        </EmptyState>
      ) : (
        <>
          <EmailActivity
            activity={activity}
            categories={MAIL_CATEGORIES.map((value) => ({ key: value, label: CATEGORY_LABELS[value], gmailLabel: LABELS[value], count: countFor(value), href: `/dashboard/emails?categorie=${value}` }))}
            decisions={[
              { key: 'regle', label: 'Classés par règles', count: decisions.find((item) => item.decision === 'regle')?.value ?? 0, href: '/dashboard/emails?tri=regle' },
              { key: 'ia', label: 'Classés avec l’IA', count: decisions.find((item) => item.decision === 'ia')?.value ?? 0, href: '/dashboard/emails?tri=ia' },
              { key: 'verifier', label: 'À vérifier', count: needsReview, href: '/dashboard/emails?verifier=1' },
            ]}
            total={total}
          />

          <div className="mb-4 space-y-3">
            <form action="/dashboard/emails" className="relative max-w-md">
              {category && <input type="hidden" name="categorie" value={category} />}
              <Search className="text-muted-foreground absolute left-3 top-1/2 size-4 -translate-y-1/2" aria-hidden />
              <Input name="q" defaultValue={query} placeholder="Rechercher expéditeur ou objet…" aria-label="Rechercher un e-mail" className="pl-9" />
            </form>
            <MailFilters filters={figures} extra={extra} />
          </div>

          {rows.length === 0 ? (
            <EmptyState icon={Mail} title="Aucun e-mail pour ce filtre" action={<Button asChild variant="outline"><Link href="/dashboard/emails">Voir tous les e-mails</Link></Button>}>
              Modifiez la recherche ou choisissez une autre catégorie.
            </EmptyState>
          ) : (
            <EmailsTable rows={rows} />
          )}

          {pages > 1 && (
            <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pages des e-mails">
              {page > 1
                ? <Link href={pageHref(page - 1)} className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1"><ChevronLeft className="size-4" aria-hidden />Précédents</Link>
                : <span />}
              <span className="text-muted-foreground">Page {page} sur {pages}</span>
              {page < pages
                ? <Link href={pageHref(page + 1)} className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1">Suivants<ChevronRight className="size-4" aria-hidden /></Link>
                : <span />}
            </nav>
          )}
        </>
      )}
    </>
  );
}
