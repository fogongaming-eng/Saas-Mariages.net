'use client';

import * as React from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { NewTaskButton, type NewTaskData } from '@/components/app/production/new-task-dialog';
import { declineTaskProposalAction } from '@/app/(app)/dashboard/taches/production-actions';
import type { TaskProposal } from '@/lib/production/proposals';
import { cn } from '@/lib/utils';

const shortDate = (value: string) => value.split('-').reverse().join('/');

/**
 * Un devis vient d'être signé et ses tâches ne sont pas préparées : Aumatly le propose. « Préparer les tâches » ouvre la
 * préparation par l'IA (liste relue, chaque tâche confiée, puis envoyée) ; « Non merci » ne revient pas.
 */
export function TaskProposals({ proposals, data, className }: { proposals: TaskProposal[]; data: NewTaskData; className?: string }) {
  const [hidden, setHidden] = React.useState<number[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const shown = proposals.filter((proposal) => !hidden.includes(proposal.quoteId));
  if (!shown.length) return null;
  const decline = (quoteId: number) => start(async () => {
    const result = await declineTaskProposalAction(quoteId);
    if (result.error) setError(result.error);
    else setHidden((list) => [...list, quoteId]);
  });
  return (
    <section aria-label="Tâches proposées par Aumatly" className={cn('space-y-2', className)}>
      <ul className="space-y-2">
        {shown.map((proposal) => (
          <li key={proposal.quoteId} className="border-primary/30 bg-primary/5 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center">
            <Sparkles className="text-primary size-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Devis signé pour {proposal.client}{proposal.eventDate ? ` (${shortDate(proposal.eventDate)})` : ''} : voulez-vous préparer les tâches ?</p>
              <p className="text-muted-foreground text-sm">L’IA lit le devis n° {proposal.quoteId} et propose la liste ; vous la relisez et confiez chaque tâche avant l’envoi.</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <NewTaskButton data={data} clientId={proposal.leadId} mode="devis" label="Préparer les tâches" size="sm" icon={false} />
              <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => decline(proposal.quoteId)}>Non merci</Button>
            </div>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    </section>
  );
}
