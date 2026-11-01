'use client';

import Link from 'next/link';
import { Popover } from 'radix-ui';
import { ArrowRight, Moon, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type PlanLimit = { label: string; used: number; max: number | null; hint?: string };
export type PlanSummary = {
  name: string;
  /** Prix mensuel affiché (0 = gratuit). */
  priceEur: number;
  note: string;
  limits: PlanLimit[];
  /** Offre la plus complète déjà active : rien à proposer de plus. */
  top: boolean;
};

const percent = (limit: PlanLimit) => (limit.max ? Math.min(100, Math.round((limit.used / limit.max) * 100)) : 0);

/**
 * Entrée de l'abonnement, en haut à droite. En attendant Omi (la mascotte, endormie tant qu'on ne la touche pas), une
 * pastille montre l'offre en cours ; au clic, ses limites et où en est le mois, puis le lien vers les offres.
 */
export function PlanButton({ plan }: { plan: PlanSummary }) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={`Abonnement : offre ${plan.name}. Voir les limites et les offres`}
          className="group bg-card hover:bg-muted/60 focus-visible:ring-ring data-[state=open]:border-primary/60 flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <span className="bg-muted relative flex size-7 items-center justify-center rounded-full" aria-hidden>
            {/* Endormie : respiration lente. Réveillée au clic : elle s'illumine. */}
            <Moon className="text-muted-foreground size-4 transition-all duration-300 group-data-[state=open]:scale-0 group-data-[state=open]:opacity-0 motion-safe:animate-pulse" />
            <Sparkles className="text-primary absolute size-4 scale-0 opacity-0 transition-all duration-300 group-data-[state=open]:scale-100 group-data-[state=open]:opacity-100" />
          </span>
          <span className="font-medium">Abonnement</span>
          <span className="text-muted-foreground">· {plan.name}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={8}
          className="bg-card text-foreground data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 z-50 w-[min(22rem,calc(100vw-2rem))] space-y-4 rounded-2xl border p-4 shadow-2xl"
        >
          <div>
            <p className="text-muted-foreground text-xs">Votre offre</p>
            <p className="flex items-baseline justify-between gap-2">
              <span className="text-lg font-semibold">{plan.name}</span>
              <span className="text-sm font-medium">{plan.priceEur === 0 ? 'Gratuite' : `${plan.priceEur} € / mois`}</span>
            </p>
            <p className="text-muted-foreground mt-1 text-xs">{plan.note}</p>
          </div>
          <ul className="space-y-3" aria-label="Limites de l’offre">
            {plan.limits.map((limit) => (
              <li key={limit.label} className="space-y-1.5">
                <p className="flex justify-between gap-2 text-sm">
                  <span>{limit.label}</span>
                  <span className="tabular-nums">{limit.used}{limit.max === null ? '' : ` / ${limit.max}`}{limit.max === null && <span className="text-muted-foreground"> · illimité</span>}</span>
                </p>
                {limit.max !== null && (
                  <div className="bg-muted h-1.5 overflow-hidden rounded-full" aria-hidden>
                    <div className={cn('h-full rounded-full', percent(limit) >= 90 ? 'bg-warning' : 'bg-primary')} style={{ width: `${percent(limit)}%` }} />
                  </div>
                )}
                {limit.hint && <p className="text-muted-foreground text-xs">{limit.hint}</p>}
              </li>
            ))}
          </ul>
          <Popover.Close asChild>
            <Button asChild className="w-full">
              <Link href="/dashboard/abonnement">{plan.top ? 'Gérer mon abonnement' : 'Voir les offres'} <ArrowRight /></Link>
            </Button>
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
