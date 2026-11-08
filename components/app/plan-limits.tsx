import { cn } from '@/lib/utils';

export type PlanLimit = { label: string; used: number; max: number | null; hint?: string };

const percent = (limit: PlanLimit) => (limit.max ? Math.min(100, Math.round((limit.used / limit.max) * 100)) : 0);

/** Les limites de l'offre et où en est le mois : tout vient des compteurs de l'équipe. */
export function PlanLimits({ limits }: { limits: PlanLimit[] }) {
  return (
    <ul className="space-y-4" aria-label="Limites de l’offre">
      {limits.map((limit) => (
        <li key={limit.label} className="space-y-1.5">
          <p className="flex justify-between gap-3 text-sm">
            <span className="text-muted-foreground">{limit.label}</span>
            <span className="font-medium tabular-nums">
              {limit.max === null ? (
                <>
                  {limit.used}
                  <span className="text-muted-foreground font-normal">, illimité</span>
                </>
              ) : (
                `${limit.used} / ${limit.max}`
              )}
            </span>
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
  );
}
