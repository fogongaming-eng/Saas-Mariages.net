import type { Metadata } from 'next';
import Link from 'next/link';
import { and, count, desc, eq, ilike, ne, or, type SQL } from 'drizzle-orm';
import { AlertTriangle, Inbox, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { Hint } from '@/components/app/hint';
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';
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
  const { user, team, role } = await requireTeam();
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

  const [rows, counts, [{ value: matching }], [{ value: alertLinks }]] = await Promise.all([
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
  ]);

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
            ? 'bg-[#1e1e24] text-[#f5f5f5] border border-[#2f2f36]'
            : 'text-[#a1a1aa] hover:bg-[#141416] hover:text-[#f5f5f5]'
        )}
      >
        {label} <span className="opacity-70 text-xs ml-1">{n}</span>
      </Link>
    );
  };

  return (
    <div className="space-y-6">
      {/* En-tête avec titre visible et boutons tactiles */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Demandes</h1>
          <p className="text-sm text-[#a1a1aa]">Toutes les demandes reçues, par e-mail, import ou saisie.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline" className="border-[#242429] bg-[#0c0c0e] text-[#f5f5f5] hover:bg-[#18181b]">
            <Link href="/dashboard/demandes/nouvelle?mode=import">Importer</Link>
          </Button>
          <Button asChild className="bg-[#f5f5f5] text-[#050505] hover:bg-white font-medium">
            <Link href="/dashboard/demandes/nouvelle">
              <Plus className="mr-1.5 size-4" /> Ajouter
            </Link>
          </Button>
        </div>
      </div>

      {owner && total > 0 && alertLinks === 0 && (
        <Hint
          id="alertes-telephone"
          title="Être prévenu à chaque nouvelle demande"
          action={{ label: 'Choisir une application', href: '/dashboard/automatisations#connexions' }}
        >
          Un message sur Telegram, Discord ou WhatsApp dès qu’une demande arrive.
        </Hint>
      )}

      {/* Barre de filtrage et recherche Dark Tactile */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Filtrer par statut">
          {tab(null, 'Toutes', total)}
          {LEAD_STATUSES.map((value) =>
            tab(
              value,
              STATUS_META[value].label,
              counts.find((row) => row.status === value)?.value ?? 0
            )
          )}
        </nav>
        <form className="relative lg:w-72">
          {status && <input type="hidden" name="statut" value={status} />}
          <Search className="text-[#71717a] absolute left-3 top-1/2 size-4 -translate-y-1/2" />
          <Input
            name="q"
            defaultValue={q}
            placeholder="Rechercher un client, un lieu…"
            className="pl-9 bg-[#0c0c0e] border-[#242429] text-[#f5f5f5] placeholder:text-[#71717a] rounded-xl focus-visible:ring-[#875bff]"
          />
        </form>
      </div>

      {/* État vide ou tableau */}
      {rows.length === 0 ? (
        <EmptyState icon={Inbox} title={total === 0 ? 'Aucune demande pour l’instant' : 'Aucun résultat'}>
          {total === 0 ? (
            <>
              <span className="block text-[#a1a1aa]">
                Collez l’e-mail d’une demande reçue : Aumatly la lit et prépare la réponse.
              </span>
              <Button asChild className="mt-4 bg-[#18181b] border border-[#2f2f36] text-[#f5f5f5] hover:bg-[#27272a]">
                <Link href="/dashboard/demandes/nouvelle">
                  <Plus className="mr-1.5 size-4" /> Ajouter une demande
                </Link>
              </Button>
            </>
          ) : (
            <span className="text-[#a1a1aa]">Essayez un autre filtre ou une autre recherche.</span>
          )}
        </EmptyState>
      ) : (
        <div className="bg-[#0c0c0e] border border-[#1f1f23] overflow-hidden rounded-xl">
          <table className="w-full text-sm">
            <thead className="bg-[#131316] text-[#a1a1aa] text-left text-xs uppercase tracking-wider">
              <tr>
                <th className="px-5 py-3 font-medium">Client</th>
                <th className="hidden px-3 py-3 font-medium md:table-cell">Mariage</th>
                <th className="hidden px-3 py-3 font-medium lg:table-cell">Source</th>
                <th className="px-3 py-3 font-medium">Statut</th>
                <th className="hidden px-5 py-3 text-right font-medium sm:table-cell">Reçue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f1f23]">
              {rows.map((lead) => (
                <tr key={lead.id} className="hover:bg-[#131316]/50 transition-colors relative">
                  <td className="px-5 py-3.5">
                    <Link href={`/dashboard/demandes/${lead.id}`} className="font-medium text-[#f5f5f5] after:absolute after:inset-0">
                      {lead.coupleName}
                    </Link>
                    <p className="text-[#a1a1aa] truncate text-xs">{lead.email ?? lead.phone ?? '—'}</p>
                  </td>
                  <td className="hidden px-3 py-3.5 md:table-cell">
                    <span className="flex items-center gap-1.5 text-[#f5f5f5]">
                      {formatWeddingDate(lead.weddingDate) || '—'}
                      {lead.dateConflict && (
                        <AlertTriangle className="text-amber-500 size-3.5" aria-label="Date déjà réservée" />
                      )}
                    </span>
                    <p className="text-[#a1a1aa] truncate text-xs">{lead.location ?? ''}</p>
                  </td>
                  <td className="text-[#a1a1aa] hidden px-3 py-3.5 lg:table-cell">
                    {SOURCE_LABELS[lead.source] ?? lead.source}
                  </td>
                  <td className="px-3 py-3.5">
                    <Badge variant={STATUS_META[lead.status].variant}>{STATUS_META[lead.status].label}</Badge>
                  </td>
                  <td className="text-[#a1a1aa] hidden px-5 py-3.5 text-right sm:table-cell">
                    {shortDate(lead.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pages">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="text-[#875bff] font-medium hover:underline">
              ← Précédentes
            </Link>
          ) : (
            <span />
          )}
          <span className="text-[#a1a1aa]">
            Page {page} sur {pages} · {matching} demandes
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className="text-[#875bff] font-medium hover:underline">
              Suivantes →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}