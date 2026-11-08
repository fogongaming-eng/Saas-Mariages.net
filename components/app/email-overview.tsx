'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import Link from 'next/link';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/app/stat-card';
import type { CategoryStat, DecisionStat } from '@/components/app/email-activity';
import { activityLayout } from '@/lib/mailbox/activity-layout';
import type { MailActivity } from '@/lib/mailbox/activity';
import { buildHeatmap } from '@/lib/mailbox/heatmap';
import { cn } from '@/lib/utils';

// Ce que veut dire chaque chiffre, en clair.
const CATEGORY_HELP: Record<string, string> = {
  demande: 'Les demandes de mariage reçues : Mariages.net, formulaires de votre site, e-mails directs. Chacune devient une fiche dans Demandes, avec une réponse préparée.',
  couple: 'Les échanges avec des clients déjà en contact : leurs réponses, leurs questions, leurs documents.',
  administratif: 'Factures, banque, impôts, assurances, fournisseurs : rangés à part pour ne pas encombrer votre journée.',
  publicite: 'Lettres d’information, promotions et notifications automatiques : écartées du travail du jour.',
  autre: 'Ce qui n’entre dans aucune catégorie. Un e-mail mal rangé se reclasse en un clic depuis sa fiche.',
};
const DECISION_HELP: Record<DecisionStat['key'], string> = {
  regle: 'Rangés par des règles sûres (expéditeur Mariages.net, adresses et domaines connus) : instantané, sans IA.',
  ia: 'Rangés par l’IA quand aucune règle ne suffisait. Chaque décision est tracée et peut être corrigée.',
  verifier: 'Rangés par défaut, ou dont le libellé n’est pas encore posé dans Gmail : un coup d’œil suffit, un clic les reclasse.',
};
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const FULL_WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

const plural = (count: number, one: string, many: string) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
const shortDay = (day: string) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** Remplissage animé à l'ouverture (instantané si le système demande moins d'animations). */
function useGrown(active: boolean) {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (!active) { setGrown(false); return; }
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return grown;
}

/** Compteur qui monte jusqu'à sa valeur à l'ouverture. */
function CountUp({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setShown(value); return; }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 700);
      setShown(value * (1 - (1 - progress) ** 3));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</>;
}

type Bar = { key: string; label: string; short: string; value: number; detail?: string };

/** Barres d'une seule série : fines, arrondies au bout, posées sur la ligne de base ; le survol donne le détail. */
function Bars({ bars, grown, title, insight }: { bars: Bar[]; grown: boolean; title: string; insight?: string }) {
  const id = useId();
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const describe = (bar: Bar) => `${bar.label} : ${plural(bar.value, 'e-mail', 'e-mails')}${bar.detail ? ` (${bar.detail})` : ''}`;
  const active = bars.find((bar) => bar.key === hover);
  return (
    <figure className="m-0 space-y-2" aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id={id} className="text-sm font-medium">{title}</h3>
        {insight && <p className="text-muted-foreground text-xs">{insight}</p>}
      </div>
      <div className="border-border flex h-32 items-end gap-[2px] border-b" role="group" aria-label={title}>
        {bars.map((bar) => (
          <button
            key={bar.key}
            type="button"
            aria-label={describe(bar)}
            onMouseEnter={() => setHover(bar.key)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(bar.key)}
            onBlur={() => setHover(null)}
            className="group flex h-full min-w-0 flex-1 items-end justify-center focus-visible:outline-none"
          >
            <span
              className={cn(
                'bg-primary/80 group-hover:bg-primary group-focus-visible:bg-primary block w-full max-w-8 rounded-t-[4px] transition-[height,background-color,opacity] duration-500 ease-out motion-reduce:transition-none',
                hover && hover !== bar.key && 'opacity-50',
              )}
              style={{ height: grown ? `${bar.value ? Math.max(3, (bar.value / max) * 100) : 0}%` : '0%' }}
            />
          </button>
        ))}
      </div>
      <div className="text-muted-foreground flex gap-[2px] text-[10px]" aria-hidden>
        {bars.map((bar, index) => bars.length > 12
          // Graduations espacées (toutes les six barres), écrites en entier.
          ? <span key={bar.key} className="relative min-w-0 flex-1">{index % 6 === 0 && <span className="absolute left-0 whitespace-nowrap">{bar.short}</span>}</span>
          : <span key={bar.key} className="min-w-0 flex-1 truncate text-center">{bar.short}</span>)}
      </div>
      <p className="text-muted-foreground min-h-4 text-xs" aria-live="polite">{active ? describe(active) : ''}</p>
    </figure>
  );
}

function Section({ title, caption, children }: { title: string; caption?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-border-subtle border-t pt-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={id} className="text-base font-medium">{title}</h2>
        {caption && <p className="text-muted-foreground text-xs">{caption}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * « Voir plus » : toutes les statistiques de la boîte en plein écran. Les douze mois (chiffres clés, mois, jours de la
 * semaine, heures, catégories, tableau), puis le tri de toute la boîte. Chaque catégorie mène à sa liste.
 */
export function EmailOverview({ open, onOpenChange, activity, categories, decisions, total }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activity: MailActivity;
  categories: CategoryStat[];
  decisions: DecisionStat[];
  total: number;
}) {
  const map = useMemo(() => buildHeatmap(activity.days, activity.today), [activity]);
  const layout = useMemo(() => activityLayout(map), [map]);
  const grown = useGrown(open);
  const labels = Object.fromEntries(categories.map((stat) => [stat.key, stat.label]));
  const top = (byCategory: Record<string, number>) => Object.entries(byCategory).filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 2).map(([key, value]) => `${labels[key] ?? key} ${value}`).join(', ');

  const months: Bar[] = layout.months.map((month) => ({ key: month.key, label: month.name, short: month.label, value: month.total, detail: top(month.byCategory) || undefined }));
  const weekdays: Bar[] = activity.weekdays.map((value, index) => ({ key: `j${index}`, label: FULL_WEEKDAYS[index]!.replace(/^./, (letter) => letter.toUpperCase()), short: WEEKDAYS[index]!, value }));
  const hours: Bar[] = activity.hours.map((value, index) => ({ key: `h${index}`, label: `De ${index} h à ${index + 1} h`, short: `${index} h`, value }));
  const busiestWeekday = activity.weekdays.indexOf(Math.max(...activity.weekdays));
  const busiestHour = activity.hours.indexOf(Math.max(...activity.hours));
  const period = layout.months.reduce((sum, month) => sum + month.total, 0);
  const byCategory = categories.map((stat) => ({ stat, count: layout.months.reduce((sum, month) => sum + (month.byCategory[stat.key] ?? 0), 0) }));
  const demands = byCategory.find((item) => item.stat.key === 'demande')?.count ?? 0;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="bg-background data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 fixed inset-0 z-50 overflow-y-auto outline-none duration-200"
        >
          <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
            <header className="mb-8 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <DialogPrimitive.Title className="text-xl font-semibold tracking-tight sm:text-2xl">Statistiques des e-mails</DialogPrimitive.Title>
                <DialogPrimitive.Description className="text-muted-foreground mt-1 text-sm">Les douze derniers mois, à l’heure de Paris.</DialogPrimitive.Description>
              </div>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="outline" size="sm" aria-label="Fermer"><X aria-hidden /><span className="hidden sm:inline">Fermer</span></Button>
              </DialogPrimitive.Close>
            </header>

            <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="E-mails reçus" value={open ? <CountUp value={map.total} /> : 0} />
              <StatCard label="Moyenne par jour" value={open ? <CountUp value={map.activeDays ? map.total / map.activeDays : 0} decimals={1} /> : 0} hint="les jours avec courrier" />
              <StatCard label="Demandes reçues" value={open ? <CountUp value={demands} /> : 0} />
              <StatCard label="Record en un jour" value={open ? <CountUp value={map.busiest?.total ?? 0} /> : 0} hint={map.busiest ? shortDay(map.busiest.day) : undefined} />
            </div>

            <div className="space-y-8">
              <Bars bars={months} grown={grown} title="Par mois" />
              <div className="grid gap-8 md:grid-cols-2">
                <Bars bars={weekdays} grown={grown} title="Par jour de la semaine" insight={map.total ? `Surtout le ${FULL_WEEKDAYS[busiestWeekday]}` : undefined} />
                <Bars bars={hours} grown={grown} title="Par heure" insight={map.total ? `Pic vers ${busiestHour} h` : undefined} />
              </div>

              <Section title="Par catégorie" caption="Sur les douze mois">
                <ul className="space-y-5">
                  {byCategory.map(({ stat, count }) => (
                    <li key={stat.key}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <span className="text-sm font-medium">{stat.label}</span>
                        <span className="flex items-baseline gap-3 text-sm">
                          <span className="tabular-nums">{count.toLocaleString('fr-FR')}</span>
                          <span className="text-muted-foreground w-12 text-right tabular-nums">{percent(count, period)} %</span>
                          <Link href={stat.href} onClick={() => onOpenChange(false)} aria-label={`Voir les e-mails : ${stat.label}`} className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline">
                            Voir les e-mails
                          </Link>
                        </span>
                      </div>
                      <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full" aria-hidden>
                        <div className="bg-primary/80 h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: grown ? `${percent(count, period)}%` : '0%' }} />
                      </div>
                      <p className="text-muted-foreground mt-2 max-w-prose text-xs leading-relaxed">
                        {CATEGORY_HELP[stat.key] ?? ''} Libellé Gmail : « {stat.gmailLabel} ».
                      </p>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Comment vos e-mails ont été triés" caption="Sur toute la boîte">
                <ul className="grid gap-3 md:grid-cols-3">
                  {decisions.map((stat) => (
                    <li key={stat.key} className="bg-card flex flex-col rounded-xl border p-4">
                      <span className="text-muted-foreground text-sm">{stat.label}</span>
                      <span className="mt-1 text-2xl font-semibold tabular-nums">
                        {stat.count.toLocaleString('fr-FR')}<span className="text-muted-foreground ml-1 text-sm font-normal">sur {total.toLocaleString('fr-FR')}</span>
                      </span>
                      <p className="text-muted-foreground mt-2 flex-1 text-xs leading-relaxed">{DECISION_HELP[stat.key]}</p>
                      {stat.href && stat.count > 0 && (
                        <Link href={stat.href} onClick={() => onOpenChange(false)} aria-label={`Voir les e-mails : ${stat.label}`} className="text-muted-foreground hover:text-foreground mt-3 text-xs underline-offset-4 hover:underline">
                          Voir les e-mails
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </Section>

              <Section title="Mois par mois">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-sm">
                    <caption className="sr-only">E-mails reçus par mois</caption>
                    <thead>
                      <tr className="text-muted-foreground text-left text-xs">
                        <th scope="col" className="py-2 pr-3 font-normal">Mois</th>
                        {categories.map((stat) => <th key={stat.key} scope="col" className="py-2 pr-3 text-right font-normal">{stat.label}</th>)}
                        <th scope="col" className="py-2 text-right font-normal">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {layout.months.map((month) => (
                        <tr key={month.key} className="border-border-subtle border-t">
                          <th scope="row" className="py-2 pr-3 text-left font-normal">{month.name}</th>
                          {categories.map((stat) => <td key={stat.key} className="py-2 pr-3 text-right tabular-nums">{month.byCategory[stat.key] ?? 0}</td>)}
                          <td className="py-2 text-right font-medium tabular-nums">{month.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
