import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { AdminTicket } from '@/components/app/support/admin-ticket';
import { requireAdmin } from '@/lib/admin/guard';
import { STATUS_LABELS, adminListTickets, adminTicketDetail } from '@/lib/support/service';

export const metadata: Metadata = { title: 'Assistance' };
export const dynamic = 'force-dynamic';

/** Espace fondateur › Assistance : toutes les demandes, à traiter d'abord ; réponse et état de chacune. */
export default async function AdminSupportPage({ searchParams }: { searchParams: Promise<{ demande?: string }> }) {
  await requireAdmin();
  const rows = await adminListTickets();
  const asked = Number((await searchParams).demande);
  const selected = Number.isInteger(asked) && rows.some((row) => row.ticket.id === asked) ? asked : rows.find((row) => row.ticket.status !== 'resolu')?.ticket.id ?? null;
  const detail = selected ? await adminTicketDetail(selected) : null;
  return (
    <>
      <Link href="/dashboard/fondateur" className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" aria-hidden /> Espace fondateur</Link>
      <PageHeader title="Assistance" description="Les demandes des prestataires : nouvelles et en attente d’abord." />
      {rows.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl border border-dashed px-4 py-8 text-center text-sm">Aucune demande d’assistance pour l’instant.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <ul className="min-w-0 divide-y self-start rounded-2xl border" aria-label="Demandes">
            {rows.map((row) => (
              <li key={row.ticket.id}>
                <Link href={`/dashboard/fondateur/support?demande=${row.ticket.id}`} aria-current={row.ticket.id === selected ? 'page' : undefined}
                  className={`block px-4 py-3 transition-colors ${row.ticket.id === selected ? 'bg-muted' : 'hover:bg-muted/40'}`}>
                  <span className="block truncate text-sm font-medium">{row.ticket.subject}</span>
                  <span className="text-muted-foreground block truncate text-xs">{row.team} · {STATUS_LABELS[row.ticket.status]}</span>
                </Link>
              </li>
            ))}
          </ul>
          {detail ? (
            <AdminTicket
              ticket={{ id: detail.ticket.id, subject: detail.ticket.subject, status: detail.ticket.status, team: detail.team, email: detail.email, page: detail.ticket.page }}
              messages={detail.messages.map((message) => ({ id: message.id, author: message.author, body: message.body, createdAt: message.createdAt.toISOString() }))}
            />
          ) : <p className="text-muted-foreground text-sm">Choisissez une demande.</p>}
        </div>
      )}
    </>
  );
}
