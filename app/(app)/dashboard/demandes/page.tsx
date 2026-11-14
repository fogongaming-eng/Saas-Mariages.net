import type { Metadata } from 'next';
import Link from 'next/link';
import { and, count, desc, eq, ilike, ne, or, type SQL } from 'drizzle-orm';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Hint } from '@/components/app/hint';
import { ListRow } from '@/components/app/list-row';
import { PageHeader } from '@/components/app/page-header';
import { STATUS_META } from '@/components/app/lead-status';
import { AUTOMATIONS, isEffective } from '@/lib/automations/catalog';
import { automationContext } from '@/lib/automations/context';
import { activeSendsSentence } from '@/lib/automations/view';
import { db } from '@/lib/db/drizzle';
import { destinations, LEAD_STATUSES, leads, type LeadStatus } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Demandes' };
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const shortDate = (date: Date) =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ statut?: string; q?: string; page?: string }>;
}) {
  const { user, team, role, plan } = await requireTeam();
  const owner = role === 'owner' && user.kind !== 'profil';
  const params = await searchParams;
  const status = (LEAD_STATUSES as readonly string[]).includes(params.statut ?? '')
    ? (params.statut as LeadStatus)
    : null;
  const q = params.q?.trim().slice(0, 100);
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? '1', 10) || 1));

  const filters: SQL[] = [eq(leads.teamId, team.id)];
  if (status) filters.push(eq(leads.status, status));
  if (q)
    filters.push(
      or(
        ilike(leads.coupleName, `%${q}%`),
        ilike(leads.email, `%${q}%`),
        ilike(leads.location, `%${q}%`)
      )!
    );

  const [rows, counts, [{ value: matching }], [{ value: alertLinks }], automation] = await Promise.all([
    db
      .select()
      .from(leads)
      .where(and(...filters))
      .orderBy(desc(leads.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ status: leads.status, value: count() })
      .from(leads)
      .where(eq(leads.teamId, team.id))
      .groupBy(leads.status),
    db.select({ value: count() }).from(leads).where(and(...filters)),
    // Liaisons qui préviennent le téléphone (Telegram, Discord, WhatsApp…) : Google n'en fait pas partie.
    db
      .select({ value: count() })
      .from(destinations)
      .where(and(eq(destinations.teamId, team.id), eq(destinations.enabled, true), ne(destinations.kind, 'google'))),
    automationContext(plan),
  ]);
  // Ce qui part sans relecture se voit là où ça agit (décision du fondateur, 14 nov.), avec le chemin pour le retirer.
  const sending = activeSendsSentence(AUTOMATIONS.filter((item) => item.consent && isEffective(item, team[item.column], automation)).map((item) => item.id));

  const pages = Math.max(1, Math.ceil(matching / PAGE_SIZE));
  const pageHref = (target: number) => {
    const query = new URLSearchParams();
    if (status) query.set('statut', status);
    if (q) query.set('q', q);
    if (target > 1) query.set('page', String(target));
    const text = query.toString();
    return `/dashboard/demandes${text ? `?${text}` : ''}`;
  };

  const total = counts.reduce((sum, row) => sum + row.value, 0);

  const tab = (value: LeadStatus | null, label: string, n: number) => {
    const href = `/dashboard/demandes${value ? `?statut=${value}` : ''}`;
    return (
      <Link
        key={label}
        href={href}
        className={cn(
          'rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors',
          status === value
            ? 'bg-muted text-foreground'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
        )}
      >
        {label} <span className="text-muted-foreground ml-1 text-xs tabular-nums">{n}</span>
      </Link>
    );
  };

  return (
    <div>
      <PageHeader title="Demandes" description="Toutes les demandes reçues, par e-mail, import ou saisie.">
        <Button asChild variant="outline">
          <Link href="/dashboard/demandes/nouvelle?mode=import">Importer</Link>
        </Button>
        <Button asChild>
          <Link href="/dashboard/demandes/nouvelle"><Plus aria-hidden /> Ajouter</Link>
        </Button>
      </PageHeader>

      {sending && (
        <p role="note" className="text-muted-foreground mb-6 text-sm">
          {sending}{' '}
          <Link href="/dashboard/parametres/automatisations" className="text-foreground underline underline-offset-4">Régler les automatisations</Link>
        </p>
      )}

      {owner && total > 0 && alertLinks === 0 && (
        <div className="mb-6">
          <Hint
            id="alertes-telephone"
            title="Être prévenu à chaque nouvelle demande"
            action={{ label: 'Choisir une application', href: '/dashboard/automatisations#connexions' }}
          >
            Un message sur Telegram, Discord ou WhatsApp dès qu’une demande arrive.
          </Hint>
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 [scrollbar-width:none]" aria-label="Filtrer par statut">
          {tab(null, 'Toutes', total)}
          {LEAD_STATUSES.map((value) => tab(value, STATUS_META[value].label, counts.find((row) => row.status === value)?.value ?? 0))}
        </nav>
        <form className="relative lg:w-72" role="search">
          {status && <input type="hidden" name="statut" value={status} />}
          <Search aria-hidden className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input name="q" defaultValue={q} placeholder="Rechercher un client, un lieu…" aria-label="Rechercher une demande" className="pl-9" />
        </form>
      </div>

      {rows.length === 0 ? (
        total === 0 ? (
          <EmptyState
            icon={Inbox}
            title="Aucune demande pour l’instant"
            action={
              <Button asChild variant="outline">
                <Link href="/dashboard/demandes/nouvelle"><Plus aria-hidden /> Ajouter une demande</Link>
              </Button>
            }
          >
            Collez l’e-mail d’une demande reçue : Aumatly la lit et prépare la réponse.
          </EmptyState>
        ) : (
          <EmptyState icon={Search} title="Aucun résultat">Essayez un autre filtre ou une autre recherche.</EmptyState>
        )
      ) : (
        <ul className="bg-card divide-border-subtle divide-y overflow-hidden rounded-xl border" aria-label="Demandes">
          {rows.map((lead) => (
            <ListRow
              key={lead.id}
              href={`/dashboard/demandes/${lead.id}`}
              title={lead.coupleName}
              meta={
                <span className="flex min-w-0 items-center gap-1.5">
                  {lead.dateConflict && <AlertTriangle className="text-warning size-3.5 shrink-0" aria-label="Date déjà réservée" />}
                  <span className="truncate">
                    {formatWeddingDate(lead.weddingDate) || 'Date à confirmer'}
                    {lead.location ? `, ${lead.location}` : ''}
                  </span>
                </span>
              }
              trailing={
                <span className="flex items-center gap-4">
                  <Badge variant={STATUS_META[lead.status].variant}>{STATUS_META[lead.status].label}</Badge>
                  <span className="hidden w-14 text-right tabular-nums sm:inline">{shortDate(lead.createdAt)}</span>
                </span>
              }
            />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Pages">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="text-foreground inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline">
              <ChevronLeft aria-hidden className="size-4" /> Précédentes
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">
            Page {page} sur {pages}, {matching} demandes
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className="text-foreground inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline">
              Suivantes <ChevronRight aria-hidden className="size-4" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
