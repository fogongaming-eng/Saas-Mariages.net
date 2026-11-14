import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { AUTOMATIONS } from '@/lib/automations/catalog';
import { automationContext } from '@/lib/automations/context';
import { automationHistory } from '@/lib/automations/service';
import { automationView } from '@/lib/automations/view';
import { requireTeam } from '@/lib/team';
import { AutomationCenter } from './automation-center';

export const metadata: Metadata = { title: 'Automatisations' };
export const dynamic = 'force-dynamic';

/** Ce qu'Aumatly fait seul : préparer les réponses, et, seulement si le prestataire l'active, les envoyer. */
export default async function AutomationsPage() {
  const { team, plan, role } = await requireTeam();
  const [context, history] = await Promise.all([automationContext(plan), automationHistory(team.id)]);
  const items = AUTOMATIONS.map((automation) => automationView(automation, team[automation.column], context, history[automation.id] ?? null));
  return (
    <>
      <PageHeader title="Automatisations" description="Ce qu’Aumatly fait seul, et ce qui attend votre validation." />
      <AutomationCenter items={items} canEdit={role === 'owner'} days={team.followUpDays} />
    </>
  );
}
