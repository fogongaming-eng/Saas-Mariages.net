'use client';

import { useTransition, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { formatWeddingDate } from '@/lib/leads/render';
import { STATUS_META } from '@/components/app/lead-status';
import { LEAD_STATUSES, type Lead, type LeadStatus } from '@/lib/db/schema';
import { updateLeadStatus } from '@/app/(app)/dashboard/actions';
import { cn } from '@/lib/utils';

const STAGES: { key: LeadStatus; label: string }[] = [
  { key: 'nouveau', label: 'Nouveau' },
  { key: 'repondu', label: 'Répondu' },
  { key: 'rdv', label: 'Rendez-vous' },
  { key: 'devis', label: 'Devis' },
  { key: 'gagne', label: 'Signé' },
  { key: 'perdu', label: 'Perdu' },
];

export function LeadKanban({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const [items, setItems] = useState(leads);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  function changeStatus(leadId: number, newStatus: string) {
    setItems((previous) =>
      previous.map((lead) =>
        lead.id === leadId ? { ...lead, status: newStatus as LeadStatus } : lead
      )
    );
    setPendingId(leadId);
    startTransition(async () => {
      await updateLeadStatus(String(leadId), newStatus);
      router.refresh();
      setPendingId(null);
    });
  }

  return (
    <div className="grid gap-8 md:grid-cols-2 xl:grid-cols-6">
      {STAGES.map((stage) => {
        const stageLeads = items.filter((lead) => lead.status === stage.key);
        return (
          <div
            key={stage.key}
            className="rounded-2xl border border-border bg-card p-6"
          >
            <div className="mb-6 flex items-center justify-between">
              <h4 className="text-lg font-semibold text-foreground">
                {stage.label}
              </h4>
              <span className="rounded-full bg-muted px-4 py-1 text-sm text-muted-foreground">
                {stageLeads.length}
              </span>
            </div>
            <div className="space-y-4">
              {stageLeads.map((lead) => (
                <div
                  key={lead.id}
                  className={cn(
                    'rounded-2xl border border-border bg-background p-4 text-sm',
                    pendingId === lead.id && 'opacity-60'
                  )}
                >
                  <Link
                    href={`/dashboard/couples/${lead.id}`}
                    className="font-medium text-foreground hover:underline"
                  >
                    {lead.coupleName}
                  </Link>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatWeddingDate(lead.weddingDate) || 'Date à confirmer'}
                    {lead.location ? ` · ${lead.location}` : ''}
                  </p>
                  {lead.guests ? (
                    <p className="text-xs text-muted-foreground">
                      {lead.guests} invités
                    </p>
                  ) : null}
                  <select
                    aria-label={`Statut de ${lead.coupleName}`}
                    value={lead.status}
                    disabled={isPending && pendingId === lead.id}
                    onChange={(event) => changeStatus(lead.id, event.target.value)}
                    className="mt-3 w-full rounded-full border border-border bg-muted px-3 py-1 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {LEAD_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_META[status].label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
              {stageLeads.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Aucune demande
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
