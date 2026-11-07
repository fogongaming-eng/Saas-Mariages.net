import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { HelpCenter } from '@/components/app/support/help-center';
import { listTickets } from '@/lib/support/service';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Aide et support' };
export const dynamic = 'force-dynamic';

export default async function HelpPage() {
  const { team } = await requireTeam();
  const tickets = await listTickets(team.id);
  return (
    <>
      <PageHeader title="Aide et support" description="Des réponses tout de suite, et l’équipe Aumatly quand il le faut." />
      <HelpCenter tickets={tickets.map((ticket) => ({ id: ticket.id, subject: ticket.subject, status: ticket.status, updatedAt: ticket.updatedAt.toISOString() }))} />
    </>
  );
}
