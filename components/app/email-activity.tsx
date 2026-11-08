'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { EmailOverview } from '@/components/app/email-overview';
import { Button } from '@/components/ui/button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { activityLayout, type ActivityMonth } from '@/lib/mailbox/activity-layout';
import type { MailActivity } from '@/lib/mailbox/activity';
import { buildHeatmap, type HeatCell } from '@/lib/mailbox/heatmap';
import { cn } from '@/lib/utils';
import styles from './email-activity.module.css';

export type CategoryStat = { key: string; label: string; gmailLabel: string; count: number; href: string };
export type DecisionStat = { key: 'regle' | 'ia' | 'verifier'; label: string; count: number; href: string | null };

type Mode = 'calendar' | 'bars';

// Rampe séquentielle d'une seule teinte (le blanc doux de la charte sur le graphite) : contraste du premier palier ≥ 2:1
// sur la surface, écarts de clarté visibles entre paliers.
const LEVEL_FILL = [
  'var(--muted)',
  'color-mix(in srgb, var(--primary) 25%, var(--card))',
  'color-mix(in srgb, var(--primary) 45%, var(--card))',
  'color-mix(in srgb, var(--primary) 70%, var(--card))',
  'var(--primary)',
];
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const FADE_MS = 150;

const longDay = (day: string, year = true) => new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC',
}).format(new Date(`${day}T00:00:00Z`));
const plural = (count: number, one: string, many: string) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`;
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** « samedi 7 novembre 2026 : 12 e-mails (Publicités 10, Demandes 2) », et la même phrase pour un mois. */
function describers(labels: Record<string, string>) {
  const sentence = (title: string, total: number, byCategory: Record<string, number>) => {
    const detail = Object.entries(byCategory).filter(([, value]) => value > 0).sort((a, b) => b[1] - a[1])
      .map(([key, value]) => `${labels[key] ?? key} ${value}`);
    return `${title} : ${total ? plural(total, 'e-mail', 'e-mails') : 'aucun e-mail'}${detail.length ? ` (${detail.join(', ')})` : ''}`;
  };
  return {
    day: (cell: HeatCell) => sentence(longDay(cell.day), cell.total, cell.byCategory),
    month: (month: ActivityMonth) => sentence(month.name, month.total, month.byCategory),
  };
}

/**
 * Cadre « Activité » : le calendrier de l'année (une case par jour, plus claire quand il y a plus d'e-mails) ou, en un clic,
 * les barres des douze mois, faites des mêmes cases. Survol : le détail ; clic sur un jour : sa fenêtre.
 */
export function EmailActivity({ activity, categories, decisions, total }: {
  activity: MailActivity;
  categories: CategoryStat[];
  decisions: DecisionStat[];
  total: number;
}) {
  const map = useMemo(() => buildHeatmap(activity.days, activity.today), [activity]);
  const layout = useMemo(() => activityLayout(map), [map]);
  const labels = useMemo(() => Object.fromEntries(categories.map((stat) => [stat.key, stat.label])), [categories]);
  const cells = useMemo(() => map.weeks.flatMap((week) => week.cells).filter((cell) => !cell.before && !cell.future), [map]);
  const describe = useMemo(() => describers(labels), [labels]);
  const scroller = useRef<HTMLDivElement>(null);
  const fade = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [choice, setChoice] = useState<Mode>('calendar');
  const [mode, setMode] = useState<Mode>('calendar');
  const [fading, setFading] = useState(false);
  const [scroll, setScroll] = useState(0);
  const [hoverDay, setHoverDay] = useState<HeatCell | null>(null);
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [day, setDay] = useState<HeatCell | null>(null);
  const [overview, setOverview] = useState(false);

  // Sur petit écran, le calendrier défile : les semaines récentes sont affichées d'emblée.
  useEffect(() => { const node = scroller.current; if (node) node.scrollLeft = node.scrollWidth; }, []);
  useEffect(() => () => { if (fade.current) clearTimeout(fade.current); }, []);
  // Vue Statistiques : les barres occupent la partie visible du cadre, même après une rotation de l'écran.
  useEffect(() => {
    const node = scroller.current;
    if (mode !== 'bars' || !node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setScroll(node.scrollLeft));
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode]);

  const show = (next: Mode) => {
    if (next === choice) return;
    setChoice(next);
    setPinned(null);
    setHoverMonth(null);
    setHoverDay(null);
    if (next === 'bars') setScroll(scroller.current?.scrollLeft ?? 0);
    if (fade.current) clearTimeout(fade.current);
    fade.current = null;
    if (!reducedMotion()) {
      setFading(false);
      setMode(next);
      return;
    }
    setFading(true);
    fade.current = setTimeout(() => { fade.current = null; setMode(next); setFading(false); }, FADE_MS);
  };

  const active = hoverMonth ?? pinned;
  const info = mode === 'bars'
    ? (active !== null ? describe.month(layout.months[active]!) : 'Survolez un mois pour son détail.')
    : (hoverDay ? describe.day(hoverDay) : 'Survolez un jour pour son détail, cliquez pour l’ouvrir.');
  // Les 300 cases ne se redessinent qu'au changement de vue, pas à chaque survol.
  const days = useMemo(() => cells.map((cell) => {
    const at = layout.calendar[cell.day]!;
    const bar = layout.bars[cell.day]!;
    return (
      <button
        key={cell.day}
        type="button"
        data-day={cell.day}
        data-top={bar.top ? '' : undefined}
        tabIndex={mode === 'bars' ? -1 : undefined}
        aria-label={describe.day(cell)}
        onClick={() => setDay(cell)}
        onMouseEnter={() => setHoverDay(cell)}
        onMouseLeave={() => setHoverDay(null)}
        onFocus={() => setHoverDay(cell)}
        onBlur={() => setHoverDay(null)}
        className={styles.cell}
        style={{ '--c': at.column, '--r': at.row, '--m': bar.month, '--y0': bar.start, '--h': bar.size, '--fill': LEVEL_FILL[cell.level] } as CSSProperties}
      />
    );
  }), [cells, layout, mode, describe]);
  const dayCategories = day ? categories.map((stat) => ({ stat, count: day.byCategory[stat.key] ?? 0 })).filter((item) => item.count > 0) : [];

  return (
    <section aria-labelledby="mail-activity-title" className="bg-card mb-6 rounded-xl border p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="mail-activity-title" className="font-medium">Activité</h2>
          <p className="text-muted-foreground text-sm">
            {map.total ? `${plural(map.total, 'e-mail reçu', 'e-mails reçus')} en douze mois` : 'Aucun e-mail reçu en douze mois'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Affichage de l’activité" className="bg-muted flex rounded-lg p-0.5">
            {(['calendar', 'bars'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={choice === value}
                onClick={() => show(value)}
                className={cn(
                  'focus-visible:ring-ring rounded-md px-3 py-1 text-sm outline-none transition-colors duration-150 focus-visible:ring-2',
                  choice === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {value === 'calendar' ? 'Calendrier' : 'Statistiques'}
              </button>
            ))}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setOverview(true)}>Voir plus</Button>
        </div>
      </div>

      <figure aria-label="Activité des douze derniers mois" data-mode={mode} data-fading={fading ? '' : undefined} className={styles.figure}>
        <div ref={scroller} className={styles.scroller}>
          <div className={styles.canvas} style={{ '--weeks': map.weeks.length, '--scroll': `${scroll}px` } as CSSProperties}>
            <div className={styles.weekdays} aria-hidden>
              {WEEKDAYS.map((name, index) => <span key={name}>{index % 2 === 0 ? name : ''}</span>)}
            </div>
            {map.months.map((month, index) => (
              <span key={month.key} className={styles.month} style={{ '--c': month.column, '--m': index } as CSSProperties} aria-hidden>
                <span>{month.label}</span>
              </span>
            ))}
            <div role="group" aria-label="Calendrier des e-mails reçus, une case par jour" aria-hidden={mode === 'bars' || undefined}>
              {days}
            </div>
            {mode === 'bars' && (
              <div role="group" aria-label="E-mails reçus par mois">
                {layout.months.map((month, index) => (
                  <button
                    key={month.key}
                    type="button"
                    aria-label={describe.month(month)}
                    aria-pressed={pinned === index}
                    data-dim={active !== null && active !== index ? '' : undefined}
                    onClick={() => setPinned(pinned === index ? null : index)}
                    onMouseEnter={() => setHoverMonth(index)}
                    onMouseLeave={() => setHoverMonth(null)}
                    onFocus={() => setHoverMonth(index)}
                    onBlur={() => setHoverMonth(null)}
                    className={styles.hit}
                    style={{ '--m': index } as CSSProperties}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </figure>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-muted-foreground min-h-4" aria-live="polite">{info}</p>
        {mode === 'calendar' && (
          <span className="text-muted-foreground flex items-center gap-1" aria-hidden>
            Moins {LEVEL_FILL.map((fill) => <span key={fill} className="inline-block size-[11px] rounded-[3px]" style={{ background: fill }} />)} Plus
          </span>
        )}
      </div>

      <TactileDialog open={day !== null} onOpenChange={(open) => { if (!open) setDay(null); }}>
        <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-md space-y-4 rounded-2xl p-5 sm:p-6">
          {day && (
            <>
              <TactileDialogHeader>
                <TactileDialogTitle>{capitalize(longDay(day.day, false))}</TactileDialogTitle>
                <TactileDialogDescription>
                  {day.total ? `${plural(day.total, 'e-mail reçu', 'e-mails reçus')} ce jour-là.` : 'Aucun e-mail reçu ce jour-là.'}
                </TactileDialogDescription>
              </TactileDialogHeader>
              {dayCategories.length > 0 && (
                <ul className="space-y-2" aria-label="Par catégorie">
                  {dayCategories.map(({ stat, count }) => (
                    <li key={stat.key} className="flex items-center gap-3 text-sm">
                      <span className="w-28 shrink-0 truncate">{stat.label}</span>
                      <span className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                        <span className="bg-primary block h-full rounded-full" style={{ width: `${Math.round((count / day.total) * 100)}%` }} />
                      </span>
                      <span className="w-8 text-right tabular-nums">{count}</span>
                    </li>
                  ))}
                </ul>
              )}
              {day.total > 0 && (
                <Button asChild className="w-full sm:w-auto">
                  <Link href={`/dashboard/emails?jour=${day.day}`} onClick={() => setDay(null)}>Voir les e-mails de ce jour</Link>
                </Button>
              )}
            </>
          )}
        </TactileDialogContent>
      </TactileDialog>

      <EmailOverview open={overview} onOpenChange={setOverview} activity={activity} categories={categories} decisions={decisions} total={total} />
    </section>
  );
}
