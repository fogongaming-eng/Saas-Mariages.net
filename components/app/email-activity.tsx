'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { buildHeatmap, type HeatCell } from '@/lib/mailbox/heatmap';
import type { MailActivity } from '@/lib/mailbox/activity';
import { cn } from '@/lib/utils';

// Rampe séquentielle d'une seule teinte (le blanc doux de la charte sur le graphite), validée : contraste du premier
// palier ≥ 2:1 sur la surface, écarts de clarté visibles entre paliers.
const LEVEL_FILL = [
  'var(--muted)',
  'color-mix(in srgb, var(--primary) 25%, var(--card))',
  'color-mix(in srgb, var(--primary) 45%, var(--card))',
  'color-mix(in srgb, var(--primary) 70%, var(--card))',
  'var(--primary)',
];
const CELL = 11;
const GAP = 3;
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const FULL_WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const MONTH_NAMES = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

const longDay = (day: string) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
const plural = (count: number, one: string, many: string) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`;

/** Remplissage animé à l'ouverture (instantané si le système demande moins d'animations). */
function useGrown(active = true) {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    if (!active) { setGrown(false); return; }
    const frame = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(frame);
  }, [active]);
  return grown;
}

/** Compteur qui monte jusqu'à sa valeur. */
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

/** Barres d'une seule série : fines, arrondies au bout, posées sur la ligne de base, avec info-bulle au survol. */
function Bars({ bars, grown, title, unit }: { bars: Bar[]; grown: boolean; title: string; unit: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((bar) => bar.value));
  const active = bars.find((bar) => bar.key === hover);
  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-col gap-0.5 text-sm font-medium sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
        {title}
        <span className="text-muted-foreground min-h-4 text-xs font-normal" aria-live="polite">{active ? `${active.label} : ${plural(active.value, unit, `${unit}s`)}${active.detail ? ` · ${active.detail}` : ''}` : ''}</span>
      </figcaption>
      <div className="flex h-28 items-end gap-[2px] border-b border-[var(--tactile-sep)]" role="group" aria-label={title}>
        {bars.map((bar) => (
          <button
            key={bar.key}
            type="button"
            aria-label={`${bar.label} : ${plural(bar.value, unit, `${unit}s`)}${bar.detail ? `, ${bar.detail}` : ''}`}
            onMouseEnter={() => setHover(bar.key)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(bar.key)}
            onBlur={() => setHover(null)}
            className="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
          >
            <span
              className={cn('bg-primary/80 group-hover:bg-primary group-focus-visible:bg-primary block w-full rounded-t-[4px] transition-[height,background-color] duration-700 ease-out motion-reduce:transition-none', hover && hover !== bar.key && 'opacity-60')}
              style={{ height: grown ? `${bar.value ? Math.max(3, (bar.value / max) * 100) : 0}%` : '0%' }}
            />
          </button>
        ))}
      </div>
      <div className="text-muted-foreground flex gap-[2px] text-[10px]" aria-hidden>
        {bars.map((bar, index) => bars.length > 12
          // Graduations espacées (toutes les six barres) : écrites en entier, sans être coupées par la largeur d'une barre.
          ? <span key={bar.key} className="relative min-w-0 flex-1">{index % 6 === 0 && <span className="absolute left-0 whitespace-nowrap">{bar.short}</span>}</span>
          : <span key={bar.key} className="min-w-0 flex-1 truncate text-center">{bar.short}</span>)}
      </div>
    </figure>
  );
}

/**
 * Calendrier d'activité de la boîte, façon GitHub : une case par jour sur un an, plus elle est claire, plus il y a eu
 * d'e-mails. Survol : le détail du jour ; clic : le jour ouvert. « Statistiques détaillées » : chiffres clés, mois, jours
 * de la semaine et heures, animés.
 */
export function EmailActivity({ activity, categoryLabels, onDay }: {
  activity: MailActivity;
  categoryLabels: Record<string, string>;
  onDay: (cell: HeatCell) => void;
}) {
  const map = useMemo(() => buildHeatmap(activity.days, activity.today), [activity]);
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<HeatCell | null>(null);
  const [details, setDetails] = useState(false);
  const [table, setTable] = useState(false);
  const shown = useGrown();
  const grown = useGrown(details);
  // Sur petit écran, le calendrier défile : les semaines récentes sont affichées d'emblée.
  useEffect(() => { const node = scroller.current; if (node) node.scrollLeft = node.scrollWidth; }, []);

  const describe = (cell: HeatCell) => {
    const parts = Object.entries(cell.byCategory).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1])
      .map(([key, value]) => `${categoryLabels[key] ?? key} ${value}`);
    return `${longDay(cell.day)} : ${cell.total ? plural(cell.total, 'e-mail', 'e-mails') : 'aucun e-mail'}${parts.length ? ` (${parts.join(', ')})` : ''}`;
  };

  const demands = activity.days.reduce((sum, day) => sum + (day.byCategory.demande ?? 0), 0);
  const months: Bar[] = activity.months.map((month) => {
    const index = Number(month.month.slice(5, 7)) - 1;
    const top = Object.entries(month.byCategory).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([key, value]) => `${categoryLabels[key] ?? key} ${value}`).join(', ');
    return { key: month.month, label: `${MONTH_NAMES[index]} ${month.month.slice(0, 4)}`, short: SHORT_MONTHS[index]!, value: month.total, detail: top || undefined };
  });
  const weekdays: Bar[] = activity.weekdays.map((value, index) => ({ key: `j${index}`, label: FULL_WEEKDAYS[index]!, short: WEEKDAYS[index]!, value }));
  const hours: Bar[] = activity.hours.map((value, index) => ({ key: `h${index}`, label: `De ${index} h à ${index + 1} h`, short: `${index} h`, value }));
  const busiestWeekday = activity.weekdays.indexOf(Math.max(...activity.weekdays));
  const busiestHour = activity.hours.indexOf(Math.max(...activity.hours));
  const width = map.weeks.length * (CELL + GAP);

  return (
    <section aria-labelledby="mail-activity-title" className="bg-card mb-8 rounded-lg border p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id="mail-activity-title" className="font-medium">Activité de l’année · {plural(map.total, 'e-mail reçu', 'e-mails reçus')}</h2>
          <p className="text-muted-foreground text-xs">
            {map.activeDays ? `${plural(map.activeDays, 'jour', 'jours')} avec du courrier` : 'Aucun e-mail sur la période'}
            {map.busiest ? ` · le plus chargé : ${longDay(map.busiest.day)} (${map.busiest.total})` : ''}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setDetails(true)}><BarChart3 /> Statistiques détaillées</Button>
      </div>

      <div className="relative">
        <div ref={scroller} className="overflow-x-auto pb-1">
          <div className="relative" style={{ width: width + 28, minWidth: '100%' }}>
            <div className="text-muted-foreground relative mb-1 h-4 text-[10px]" aria-hidden>
              {map.months.map((month) => <span key={`${month.label}-${month.column}`} className="absolute" style={{ left: 28 + month.column * (CELL + GAP) }}>{month.label}</span>)}
            </div>
            <div className="flex">
              <div className="text-muted-foreground bg-card sticky left-0 z-10 flex w-7 shrink-0 flex-col text-[10px]" style={{ gap: GAP }} aria-hidden>
                {WEEKDAYS.map((day, index) => <span key={day} style={{ height: CELL, lineHeight: `${CELL}px` }}>{index % 2 === 0 ? day : ''}</span>)}
              </div>
              <div className="flex" style={{ gap: GAP }} role="group" aria-label="Calendrier des e-mails reçus, une case par jour">
                {map.weeks.map((week, column) => (
                  <div key={week.start} className="flex flex-col" style={{ gap: GAP }}>
                    {week.cells.map((cell) => cell.future ? <span key={cell.day} style={{ width: CELL, height: CELL }} aria-hidden /> : (
                      <button
                        key={cell.day}
                        type="button"
                        aria-label={describe(cell)}
                        onClick={() => onDay(cell)}
                        onMouseEnter={() => setHover(cell)}
                        onMouseLeave={() => setHover(null)}
                        onFocus={() => setHover(cell)}
                        onBlur={() => setHover(null)}
                        className="focus-visible:ring-ring rounded-[3px] outline-none transition-[transform,opacity] duration-500 hover:scale-125 focus-visible:ring-2 motion-reduce:transition-none"
                        style={{ width: CELL, height: CELL, background: LEVEL_FILL[cell.level], opacity: shown ? 1 : 0, transitionDelay: shown ? `${column * 6}ms` : '0ms' }}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-muted-foreground min-h-4" aria-live="polite">{hover ? describe(hover) : 'Survolez un jour pour son détail, cliquez pour l’ouvrir.'}</p>
          <span className="text-muted-foreground flex items-center gap-1" aria-hidden>
            Moins {LEVEL_FILL.map((fill) => <span key={fill} className="inline-block rounded-[3px]" style={{ width: CELL, height: CELL, background: fill }} />)} Plus
          </span>
        </div>
      </div>

      <TactileDialog open={details} onOpenChange={setDetails}>
        <TactileDialogContent className="bg-card w-[calc(100vw-1rem)] max-w-3xl space-y-5 rounded-2xl p-4 sm:p-6">
          <TactileDialogHeader>
            <TactileDialogTitle>Statistiques détaillées</TactileDialogTitle>
            <TactileDialogDescription>Les e-mails reçus sur les douze derniers mois, à l’heure de Paris.</TactileDialogDescription>
          </TactileDialogHeader>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'E-mails reçus', value: map.total, decimals: 0 },
              { label: 'Par jour avec courrier', value: map.activeDays ? map.total / map.activeDays : 0, decimals: 1 },
              { label: 'Demandes reçues', value: demands, decimals: 0 },
              { label: 'Record en un jour', value: map.busiest?.total ?? 0, decimals: 0 },
            ].map((figure) => (
              <div key={figure.label} className="rounded-xl border px-3 py-2">
                <dt className="text-muted-foreground text-xs">{figure.label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{details ? <CountUp value={figure.value} decimals={figure.decimals} /> : 0}</dd>
              </div>
            ))}
          </dl>
          <Bars bars={months} grown={grown} title="Par mois" unit="e-mail" />
          <div className="grid gap-5 sm:grid-cols-2">
            <Bars bars={weekdays} grown={grown} title={`Par jour de la semaine${map.total ? ` · surtout le ${FULL_WEEKDAYS[busiestWeekday]!.toLowerCase()}` : ''}`} unit="e-mail" />
            <Bars bars={hours} grown={grown} title={`Par heure${map.total ? ` · pic vers ${busiestHour} h` : ''}`} unit="e-mail" />
          </div>
          <div>
            <Button type="button" variant="ghost" size="sm" onClick={() => setTable(!table)} aria-expanded={table}><Table2 /> {table ? 'Masquer les chiffres' : 'Voir les chiffres en tableau'}</Button>
            {table && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">E-mails reçus par mois</caption>
                  <thead><tr className="text-muted-foreground text-left text-xs"><th className="py-1 pr-3 font-normal">Mois</th><th className="py-1 pr-3 text-right font-normal">E-mails</th><th className="py-1 font-normal">Surtout</th></tr></thead>
                  <tbody>
                    {months.map((month) => (
                      <tr key={month.key} className="border-t border-[var(--tactile-sep)]">
                        <td className="py-1 pr-3 first-letter:uppercase">{month.label}</td>
                        <td className="py-1 pr-3 text-right tabular-nums">{month.value}</td>
                        <td className="text-muted-foreground py-1">{month.detail ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TactileDialogContent>
      </TactileDialog>
    </section>
  );
}
