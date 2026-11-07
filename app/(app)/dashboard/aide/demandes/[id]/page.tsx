import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { TicketThread } from '@/components/app/support/ticket-thread';
import { topicTitle } from '@/lib/support/articles';
import { ticketDetail } from '@/lib/support/service';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Demande d’assistance' };
export const dynamic = 'force-dynamic';

/** Une demande d'assistance : la conversation avec l'équipe Aumatly, son état, une réponse, « C'est réglé ». */
export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { team } = await requireTeam();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const detail = await ticketDetail(team.id, id);
  if (!detail) notFound();
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/dashboard/aide" className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" aria-hidden /> Aide et support</Link>
      <PageHeader title={detail.ticket.subject} description={`Demande n° ${detail.ticket.id} · ${topicTitle(detail.ticket.topic)}`} />
      <TicketThread
        ticket={{ id: detail.ticket.id, status: detail.ticket.status }}
        messages={detail.messages.map((message) => ({ id: message.id, author: message.author, body: message.body, createdAt: message.createdAt.toISOString() }))}
      />
    </div>
  );
}
