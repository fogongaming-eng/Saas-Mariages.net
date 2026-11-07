'use client';

/**
 * Guide de mise en place : quelques bulles qui arrivent l'une après l'autre, en bas à droite,
 * pour rendre Aumatly opérationnel. Une seule étape proposée à la fois ; « Plus tard » réduit le guide
 * en une pastille, qui se rouvre d'elle-même quand une étape vient d'être faite.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, FileText, Inbox, Sparkles, X } from 'lucide-react';
import { BrandMark } from '@/components/brand';
import { BrandIcon } from '@/components/brand-icon';
import { Button } from '@/components/ui/button';
import type { SetupStep } from '@/lib/onboarding';
import { cn } from '@/lib/utils';

type Memory = { minimized: boolean; skipped: string[]; seenDone: number; finished: boolean };
const EMPTY: Memory = { minimized: false, skipped: [], seenDone: 0, finished: false };

function readMemory(key: string): Memory | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Memory>) } : null;
  } catch {
    return null;
  }
}

function writeMemory(key: string, memory: Memory) {
  try {
    window.localStorage.setItem(key, JSON.stringify(memory));
  } catch {
    // Stockage indisponible (navigation privée) : le guide fonctionne, il ne se souvient simplement pas.
  }
}

const STEP_ICONS = { profil: FileText, reception: Inbox, essai: Sparkles } as const;

function StepIcon({ step, className }: { step: SetupStep; className?: string }) {
  if (step.brand) return <BrandIcon kind={step.brand} className={cn('size-9 rounded-lg', className)} />;
  const Icon = STEP_ICONS[step.id as keyof typeof STEP_ICONS] ?? Sparkles;
  return (
    <span aria-hidden="true" className={cn('bg-secondary text-primary inline-flex size-9 shrink-0 items-center justify-center rounded-lg', className)}>
      <Icon className="size-4" />
    </span>
  );
}

/** Les liaisons (route d'API Google) demandent une navigation complète ; le reste reste dans l'application. */
function StepLink({ step, ...props }: { step: SetupStep } & Omit<React.ComponentProps<'a'>, 'href'>) {
  return step.external ? <a href={step.href} {...props} /> : <Link href={step.href} {...props} />;
}

function ProgressRing({ value, total }: { value: number; total: number }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 24 24" className="size-6 -rotate-90" aria-hidden="true">
      <circle cx="12" cy="12" r={r} fill="none" strokeWidth="3" className="stroke-primary-foreground/25" />
      <circle cx="12" cy="12" r={r} fill="none" strokeWidth="3" strokeLinecap="round" className="stroke-primary-foreground transition-[stroke-dashoffset] duration-700"
        strokeDasharray={c} strokeDashoffset={c * (1 - value / Math.max(1, total))} />
    </svg>
  );
}

function Typing() {
  return (
    <div className="bg-muted inline-flex items-center gap-1 rounded-lg rounded-bl-md px-3.5 py-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className="bg-muted-foreground/60 size-1.5 animate-bounce rounded-full motion-reduce:animate-none" style={{ animationDelay: `${i * 140}ms` }} />
      ))}
    </div>
  );
}

function Bubble({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none bg-muted text-foreground max-w-[92%] rounded-lg rounded-bl-md px-3.5 py-2.5 text-sm leading-relaxed duration-300', className)}>
      {children}
    </div>
  );
}

export function SetupGuide({ teamId, firstName, steps, quiet = false }: {
  teamId: number; firstName: string | null; steps: SetupStep[];
  /** Une autre fenêtre de mise en place est ouverte (fiche à valider) : le guide reste en pastille. */
  quiet?: boolean;
}) {
  const key = `aumatly.mise-en-place.${teamId}`;
  const [memory, setMemory] = useState<Memory | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [showList, setShowList] = useState(false);
  const [firstVisit, setFirstVisit] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const [narrow, setNarrow] = useState(false);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 639px)');
    if (!query) return;
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  // Sur téléphone, le guide déplié couvrirait les boutons des formulaires : hors de l'accueil, il reste en pastille
  // tant que la personne ne l'ouvre pas sur cette page.
  const tucked = quiet || (narrow && pathname !== '/dashboard' && openedOn !== pathname);

  const doneCount = steps.filter((s) => s.done).length;
  const remaining = useMemo(() => steps.filter((s) => !s.done && !(memory?.skipped ?? []).includes(s.id)), [steps, memory?.skipped]);
  const current = remaining[0] ?? null;
  const justDone = memory !== null && doneCount > memory.seenDone;
  const lastDone = [...steps].reverse().find((s) => s.done);

  // Premier passage : le guide s'ouvre. Une étape vient d'être faite : il se rouvre pour féliciter et proposer la suite.
  useEffect(() => {
    const stored = readMemory(key);
    if (!stored) {
      // Premier passage : on accueille, on ne félicite pas pour des étapes faites avant l'arrivée du guide.
      setFirstVisit(true);
      setMemory({ ...EMPTY, seenDone: doneCount });
      return;
    }
    setMemory(doneCount > stored.seenDone ? { ...stored, minimized: false } : stored);
  }, [key, doneCount]);

  const update = useCallback((patch: Partial<Memory>) => {
    setMemory((previous) => {
      const next = { ...(previous ?? EMPTY), ...patch };
      writeMemory(key, next);
      return next;
    });
  }, [key]);

  const open = memory !== null && !memory.minimized && !memory.finished && !tucked;

  // Les bulles arrivent l'une après l'autre (instantanément si l'utilisateur a réduit les animations).
  useEffect(() => {
    if (!open) { setRevealed(0); return; }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setRevealed(3); return; }
    setRevealed(0);
    const timers = [setTimeout(() => setRevealed(1), 450), setTimeout(() => setRevealed(2), 1300), setTimeout(() => setRevealed(3), 2100)];
    return () => timers.forEach(clearTimeout);
  }, [open, current?.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') update({ minimized: true, seenDone: doneCount }); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, update, doneCount]);

  if (memory === null || memory.finished) return null;

  const minimize = () => update({ minimized: true, seenDone: doneCount });

  if (memory.minimized || tucked) {
    if (!current) return null;
    return (
      <button
        type="button"
        onClick={() => { setOpenedOn(pathname); if (memory.minimized) update({ minimized: false }); }}
        className="bg-primary text-primary-foreground animate-in fade-in zoom-in-95 fixed right-4 bottom-4 z-40 flex items-center gap-2.5 rounded-full py-2 pr-4 pl-2 text-sm font-medium shadow-lg transition-transform hover:scale-[1.02] motion-reduce:animate-none sm:right-6 sm:bottom-6"
        aria-label={`Reprendre la mise en place, ${doneCount} étapes sur ${steps.length} faites`}
      >
        <ProgressRing value={doneCount} total={steps.length} />
        Mise en place · {doneCount}/{steps.length}
      </button>
    );
  }

  const greeting = !current
    ? `Tout est prêt${firstName ? `, ${firstName}` : ''}. Aumatly est opérationnel : vos demandes arrivent seules et l’IA prépare chaque réponse, que vous validez.`
    : justDone && lastDone
      ? `Bravo, « ${lastDone.title.toLowerCase()} » : c’est fait.`
      : firstVisit
        ? doneCount === 0
          ? `Bonjour${firstName ? ` ${firstName}` : ''}, je vais vous aider à rendre Aumatly opérationnel.`
          : `Bonjour${firstName ? ` ${firstName}` : ''}, ${doneCount} étape${doneCount > 1 ? 's sont' : ' est'} déjà faite${doneCount > 1 ? 's' : ''}. Finissons la mise en place d’Aumatly.`
        : `Reprenons là où vous en étiez.`;
  const second = current
    ? remaining.length === 1 ? 'Plus qu’une étape.' : `Il reste ${remaining.length} étapes, environ ${remaining.length * 2} minutes.`
    : null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Mise en place d’Aumatly"
      className="bg-card text-card-foreground animate-in fade-in slide-in-from-bottom-4 fixed inset-x-4 bottom-4 z-40 overflow-hidden rounded-lg border shadow-xl duration-300 motion-reduce:animate-none sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-[370px]"
    >
      <div className="flex items-center gap-2.5 border-b px-4 py-3">
        <BrandMark className="size-7" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Mise en place</p>
          <p className="text-muted-foreground text-xs">{doneCount} sur {steps.length} étapes</p>
        </div>
        <Button variant="ghost" size="icon" className="size-8" onClick={current ? minimize : () => update({ finished: true, seenDone: doneCount })} aria-label={current ? 'Réduire le guide' : 'Fermer le guide'}>
          {current ? <ChevronDown /> : <X />}
        </Button>
      </div>

      <div className="max-h-[min(70dvh,520px)] space-y-2.5 overflow-y-auto px-4 py-4" aria-live="polite">
        {revealed >= 1 ? <Bubble>{greeting}</Bubble> : <Typing />}
        {second && (revealed >= 2 ? <Bubble>{second}</Bubble> : revealed === 1 ? <Typing /> : null)}

        {current && revealed >= 3 && (
          <div className="animate-in fade-in slide-in-from-bottom-2 bg-background rounded-lg border p-4 shadow-xs duration-300 motion-reduce:animate-none">
            <div className="flex items-start gap-3">
              <StepIcon step={current} />
              <div className="min-w-0">
                <p className="text-sm font-semibold">{current.title}</p>
                <p className="text-muted-foreground mt-1 text-[13px] leading-relaxed">{current.why}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button asChild size="sm">
                <StepLink step={current} onClick={minimize}>{current.cta}</StepLink>
              </Button>
              <Button variant="ghost" size="sm" onClick={minimize}>Plus tard</Button>
              {current.optional && (
                <button type="button" className="text-muted-foreground hover:text-foreground ml-auto text-xs underline-offset-4 hover:underline"
                  onClick={() => update({ skipped: [...memory.skipped, current.id] })}>
                  Passer
                </button>
              )}
            </div>
          </div>
        )}

        {!current && revealed >= 1 && (
          <Button size="sm" className="mt-1" onClick={() => update({ finished: true, seenDone: doneCount })}>C’est noté</Button>
        )}
      </div>

      <div className="border-t px-4 py-2.5">
        <div className="bg-muted h-1.5 overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
          <div className="bg-primary h-full rounded-full transition-[width] duration-700" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
        <button type="button" onClick={() => setShowList((v) => !v)} aria-expanded={showList}
          className="text-muted-foreground hover:text-foreground mt-2 flex w-full items-center justify-between text-xs">
          Toutes les étapes <ChevronDown className={cn('size-3.5 transition-transform', showList && 'rotate-180')} />
        </button>
        {showList && (
          <ol className="mt-2 space-y-1 pb-1">
            {steps.map((step) => {
              const skipped = memory.skipped.includes(step.id) && !step.done;
              return (
                <li key={step.id}>
                  <StepLink step={step} onClick={minimize} className="hover:bg-muted flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px]">
                    <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full border', step.done && 'bg-success border-success text-white')}>
                      {step.done && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className={cn('flex-1', step.done && 'text-muted-foreground line-through')}>{step.title}</span>
                    {skipped && <span className="text-muted-foreground text-[11px]">passée</span>}
                    {step.optional && !step.done && !skipped && <span className="text-muted-foreground text-[11px]">facultatif</span>}
                  </StepLink>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
