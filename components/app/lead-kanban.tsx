'use client';

import { useTransition, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { formatWeddingDate } from '@/lib/leads/render';
import { STATUS_META } from '@/components/app/lead-status';
import { LEAD_STATUSES, type Lead, type LeadStatus } from '@/lib/db/schema';
import { updateLeadStatus } from '@/app/(app)/dashboard/actions';
import { cn } from '@/lib/utils';

const STAGES: { key: LeadStatus; label: string; borderColor: string }[] = [
  { key: 'nouveau', label: 'Nouveau', borderColor: '#438BFF' },
  { key: 'repondu', label: 'Répondu', borderColor: '#875BFF' },
  { key: 'rdv', label: 'Rendez-vous', borderColor: '#F59E0B' },
  { key: 'devis', label: 'Devis', borderColor: '#22D3EE' },
  { key: 'gagne', label: 'Signé', borderColor: '#10B981' },
  { key: 'perdu', label: 'Perdu', borderColor: '#71717A' },
];

export function LeadKanban({ leads }: { leads: Lead[] }) {
  const router = useRouter();
  const [items, setItems] = useState(leads);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();

  function changeStatus(leadId: number, newStatus: string) {
    setItems((previous) => previous.map((lead) => (lead.id === leadId ? { ...lead, status: newStatus as LeadStatus } : lead)));
    setPendingId(leadId);
    startTransition(async () => {
      await updateLeadStatus(String(leadId), newStatus);
      router.refresh();
      setPendingId(null);
    });
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
      {STAGES.map((stage) => {
        const stageLeads = items.filter((lead) => lead.status === stage.key);
        return (
          <div key={stage.key} className="rounded-lg border bg-card p-3">
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-semibold">{stage.label}</h4>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{stageLeads.length}</span>
            </div>
            <div className="space-y-2">
              {stageLeads.map((lead) => (
                <div key={lead.id} className={cn('rounded-md border bg-background p-2 text-sm', pendingId === lead.id && 'opacity-60')}>
                  <Link href={`/dashboard/couples/${lead.id}`} className="font-medium hover:underline">{lead.coupleName}</Link>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatWeddingDate(lead.weddingDate) || 'Date à confirmer'}
                    {lead.location ? ` · ${lead.location}` : ''}
                  </p>
                  {lead.guests ? <p className="text-xs text-muted-foreground">{lead.guests} invités</p> : null}
                  <select
                    aria-label={`Statut de ${lead.coupleName}`}
                    value={lead.status}
                    disabled={isPending && pendingId === lead.id}
                    onChange={(event) => changeStatus(lead.id, event.target.value)}
                    className="mt-2 w-full rounded-md border bg-background px-2 py-1 text-xs"
                  >
                    {LEAD_STATUSES.map((status) => (
                      <option key={status} value={status}>{STATUS_META[status].label}</option>
                    ))}
                  </select>
                </div>
              ))}
              {stageLeads.length === 0 && <p className="text-xs text-muted-foreground">Aucune demande</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}