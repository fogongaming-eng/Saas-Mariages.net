'use client';

import { useEffect, useState, useSyncExternalStore, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { MoreHorizontal } from 'lucide-react';
import { formatWeddingDate } from '@/lib/leads/render';
import type { Lead, LeadStatus } from '@/lib/db/schema';
import { updateLeadStatus } from '@/app/(app)/dashboard/actions';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

const STAGES: { key: LeadStatus; label: string }[] = [
  { key: 'nouveau', label: 'Nouveau' },
  { key: 'repondu', label: 'Répondu' },
  { key: 'rdv', label: 'Rendez-vous' },
  { key: 'devis', label: 'Devis' },
  { key: 'gagne', label: 'Signé' },
  { key: 'perdu', label: 'Perdu' },
];

export type KanbanLead = Pick<Lead, 'id' | 'coupleName' | 'status' | 'weddingDate' | 'location' | 'guests'>;

const noop = () => () => {};

/** Le bouton « … » d'une carte : déplace la demande vers une autre étape (plus de liste déroulante native). */
function MoveMenu({ lead, disabled, onMove }: { lead: KanbanLead; disabled: boolean; onMove: (status: LeadStatus) => void }) {
  // Menu monté une fois la page chargée : les identifiants de Radix restent identiques au serveur et au navigateur.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const trigger = (
    <button
      type="button"
      aria-label={`Déplacer ${lead.coupleName}`}
      disabled={disabled}
      className="text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:ring-ring -mt-1 -mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
    >
      <MoreHorizontal aria-hidden className="size-4" />
    </button>
  );
  if (!mounted) return trigger;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={4}>
        <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">Déplacer vers</DropdownMenuLabel>
        {STAGES.filter((stage) => stage.key !== lead.status).map((stage) => (
          <DropdownMenuItem key={stage.key} onSelect={() => onMove(stage.key)}>
            {stage.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LeadKanban({ leads }: { leads: KanbanLead[] }) {
  const router = useRouter();
  const [items, setItems] = useState(leads);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  // Données rechargées par le serveur (autre onglet, autre membre de l'équipe) : la vue suit la base.
  useEffect(() => { setItems(leads); }, [leads]);

  function changeStatus(leadId: number, status: LeadStatus) {
    const previous = items;
    setItems((current) => current.map((lead) => (lead.id === leadId ? { ...lead, status } : lead)));
    setPendingId(leadId);
    setError(null);
    startTransition(async () => {
      const result = await updateLeadStatus(String(leadId), status).catch(() => ({ ok: false as const, error: 'Le statut n’a pas pu être enregistré.' }));
      if (!result.ok) {
        // Rien ne reste affiché qui ne soit pas enregistré.
        setItems(previous);
        setError(result.error);
      }
      router.refresh();
      setPendingId(null);
    });
  }

  return (
    <>
      {error && <p role="alert" className="text-destructive mb-3 text-sm">{error}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {STAGES.map((stage) => {
          const stageLeads = items.filter((lead) => lead.status === stage.key);
          return (
            <section key={stage.key} aria-label={stage.label} className="bg-card min-w-0 rounded-xl border p-3">
              <div className="mb-3 flex items-center justify-between px-1">
                <h3 className="text-sm font-medium">{stage.label}</h3>
                <span className="text-muted-foreground text-xs tabular-nums">{stageLeads.length}</span>
              </div>
              <ul className="space-y-2">
                {stageLeads.map((lead) => (
                  <li
                    key={lead.id}
                    className={cn('bg-background rounded-lg border p-3 transition-opacity duration-150', pendingId === lead.id && 'opacity-60')}
                  >
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <Link href={`/dashboard/clients/${lead.id}`} className="block truncate text-sm font-medium underline-offset-4 hover:underline">
                          {lead.coupleName}
                        </Link>
                        <p className="text-muted-foreground mt-0.5 truncate text-xs">
                          {formatWeddingDate(lead.weddingDate) || 'Date à confirmer'}
                          {lead.location ? `, ${lead.location}` : ''}
                        </p>
                        {lead.guests ? <p className="text-muted-foreground text-xs">{lead.guests} invités</p> : null}
                      </div>
                      <MoveMenu lead={lead} disabled={pendingId === lead.id} onMove={(status) => changeStatus(lead.id, status)} />
                    </div>
                  </li>
                ))}
                {stageLeads.length === 0 && <li className="text-subtle-foreground px-1 py-1 text-xs">Aucune demande</li>}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
