import type { Metadata } from 'next';
import Link from 'next/link';
import { and, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm';
import { AlertTriangle, Download, Inbox, Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';
import { db } from '@/lib/db/drizzle';
import { LEAD_STATUSES, leads, type LeadStatus } from '@/lib/db/schema';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Demandes' };
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 25;
const shortDate = (date: Date) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ statut?: string; q?: string; page?: string }> }) {
  const { team } = await requireTeam();
  const params = await searchParams;
  const status = (LEAD_STATUSES as readonly string[]).includes(params.statut ?? '') ? (params.statut as LeadStatus) : null;
  const q = params.q?.trim().slice(0, 100);
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? '1', 10) || 1));

  const filters: SQL[] = [eq(leads.teamId, team.id)];
  if (status) filters.push(eq(leads.status, status));
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    // Un numéro tapé « 06 12 34… » se cherche sans le 0 initial dans le format international.
    const digits = q.replace(/\D/g, '').replace(/^0+/, '');
    filters.push(or(
      ilike(leads.coupleName, like), ilike(leads.email, like), ilike(leads.location, like),
      ...(digits.length >= 4 ? [ilike(leads.phoneE164, `%${digits}%`)] : []),
    )!);
  }

  const [rows, counts, [{ value: matching }]] = await Promise.all([
    db.select().from(leads).where(and(...filters)).orderBy(desc(leads.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ status: leads.status, value: count() }).from(leads).where(eq(leads.teamId, team.id)).groupBy(leads.status),
    db.select({ value: count() }).from(leads).where(and(...filters)),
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
    return <Link key={label} href={href} className={cn('rounded-full px-3 py-1.5 text-sm whitespace-nowrap transition-colors', status === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}>{label} <span className="opacity-70">{n}</span></Link>;
  };

  return (
    <>
      <PageHeader title="Demandes" description="Toutes les demandes reçues, par e-mail, import ou saisie.">
        {total > 0 && <Button asChild variant="ghost"><a href="/api/demandes/export" download><Download /> Exporter</a></Button>}
        <Button asChild variant="outline"><Link href="/dashboard/demandes/nouvelle?mode=import">Importer</Link></Button>
        <Button asChild><Link href="/dashboard/demandes/nouvelle"><Plus /> Ajouter</Link></Button>
      </PageHeader>

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Filtrer par statut">
          {tab(null, 'Toutes', total)}
          {LEAD_STATUSES.map((value) => tab(value, STATUS_META[value].label, counts.find((row) => row.status === value)?.value ?? 0))}
        </nav>
        <form className="relative lg:w-72">
          {status && <input type="hidden" name="statut" value={status} />}
          <Search className="text-muted-foreground absolute left-3 top-1/2 size-4 -translate-y-1/2" />
          <Input name="q" defaultValue={q} placeholder="Rechercher un couple, un lieu, un numéro…" className="pl-9" />
        </form>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={Inbox} title={total === 0 ? 'Aucune demande pour l’instant' : 'Aucun résultat'}>
          {total === 0 ? (
            <>
              <span className="block">Collez l’e-mail d’une demande reçue : Aumatly la lit et prépare la réponse.</span>
              <Button asChild className="mt-4"><Link href="/dashboard/demandes/nouvelle"><Plus /> Ajouter une demande</Link></Button>
            </>
          ) : 'Essayez un autre filtre ou une autre recherche.'}
        </EmptyState>
      ) : (
        <div className="bg-card overflow-hidden rounded-2xl border">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground bg-muted/50 text-left text-xs">
              <tr>
                <th className="px-5 py-3 font-medium">Couple</th>
                <th className="hidden px-3 py-3 font-medium md:table-cell">Mariage</th>
                <th className="hidden px-3 py-3 font-medium lg:table-cell">Source</th>
                <th className="px-3 py-3 font-medium">Statut</th>
                <th className="hidden px-5 py-3 text-right font-medium sm:table-cell">Reçue</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((lead) => (
                <tr key={lead.id} className="hover:bg-muted/40 relative">
                  <td className="px-5 py-3.5">
                    <Link href={`/dashboard/demandes/${lead.id}`} className="font-medium after:absolute after:inset-0">{lead.coupleName}</Link>
                    <p className="text-muted-foreground truncate text-xs">{lead.email ?? lead.phone ?? '—'}</p>
                  </td>
                  <td className="hidden px-3 py-3.5 md:table-cell">
                    <span className="flex items-center gap-1.5">{formatWeddingDate(lead.weddingDate) || '—'}{lead.dateConflict && <AlertTriangle className="text-destructive size-3.5" aria-label="Date déjà réservée" />}</span>
                    <p className="text-muted-foreground truncate text-xs">{lead.location ?? ''}</p>
                  </td>
                  <td className="text-muted-foreground hidden px-3 py-3.5 lg:table-cell">{SOURCE_LABELS[lead.source] ?? lead.source}</td>
                  <td className="px-3 py-3.5"><Badge variant={STATUS_META[lead.status].variant}>{STATUS_META[lead.status].label}</Badge></td>
                  <td className="text-muted-foreground hidden px-5 py-3.5 text-right sm:table-cell">{shortDate(lead.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pages">
          {page > 1 ? <Link href={pageHref(page - 1)} className="text-primary font-medium hover:underline">← Précédentes</Link> : <span />}
          <span className="text-muted-foreground">Page {page} sur {pages} · {matching} demandes</span>
          {page < pages ? <Link href={pageHref(page + 1)} className="text-primary font-medium hover:underline">Suivantes →</Link> : <span />}
        </nav>
      )}
    </>
  );
}
