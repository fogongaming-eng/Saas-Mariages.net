'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ChevronLeft, ChevronRight, MapPin } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { addDays, addMonths, fromKey, localTodayKey, mondayOf, monthGrid } from '@/lib/agenda-dates';
import { cn } from '@/lib/utils';

export type AgendaItem = {
  label: string;
  kind: 'mariage' | 'reserve' | 'google';
  href?: string;
  location?: string | null;
  googleUrl?: string | null;
};
export type AgendaView = 'mois' | 'semaine' | 'jour';

type Props = {
  monthKey: string; // "YYYY-MM" : mois chargé par le serveur
  initialView: AgendaView;
  initialDate: string; // "YYYY-MM-DD"
  items: Record<string, AgendaItem[]>; // éléments par jour, couvrant toute la grille du mois
  conflictDates: string[];
  showGoogle: boolean;
};

/*
 * Palette : les mêmes couleurs que components/ui/card.tsx (fond #131316, bordure #242429, texte #f5f5f5,
 * texte discret #a1a1aa). Elles sont écrites directement ici, car les variables de globals.css décrivent
 * un thème clair que le site n'affiche pas.
 */
const VIEWS: { id: AgendaView; label: string; shortcut: string }[] = [
  { id: 'mois', label: 'Mois', shortcut: 'M' },
  { id: 'semaine', label: 'Semaine', shortcut: 'W' },
  { id: 'jour', label: 'Jour', shortcut: 'D' },
];
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const KIND_STYLE: Record<AgendaItem['kind'], string> = {
  mariage: 'bg-[#438BFF]/15 text-[#9DC0FF]',
  reserve: 'bg-amber-500/15 text-amber-300',
  google: 'bg-white/10 text-[#e4e4e7]',
};
const KIND_LABEL: Record<AgendaItem['kind'], string> = {
  mariage: 'Demande Aumatly',
  reserve: 'Date bloquée',
  google: 'Google Agenda',
};
const CONFLICT = 'bg-orange-500/15 ring-2 ring-inset ring-orange-500/60';

const BTN =
  'inline-flex h-8 items-center justify-center rounded-md border border-[#2e2e35] px-3 text-sm text-[#f5f5f5] transition-colors hover:bg-[#1f1f24] focus-visible:outline-2 focus-visible:outline-[#438BFF]';
const BTN_ICON =
  'inline-flex size-8 items-center justify-center rounded-md border border-[#2e2e35] text-[#f5f5f5] transition-colors hover:bg-[#1f1f24] focus-visible:outline-2 focus-visible:outline-[#438BFF]';
const BTN_ACTIVE = 'border-[#f5f5f5] bg-[#f5f5f5] text-[#131316] hover:bg-[#f5f5f5]';

const fmt = (key: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' }).format(fromKey(key));

function Item({ item, compact = false }: { item: AgendaItem; compact?: boolean }) {
  const className = cn(
    'block min-w-0 rounded',
    KIND_STYLE[item.kind],
    compact ? 'truncate px-1 py-0.5 text-[10px] sm:text-xs' : 'px-3 py-2 text-sm',
  );
  const content = compact ? (
    item.label
  ) : (
    <>
      <span className="block truncate font-medium">{item.label}</span>
      <span className="mt-0.5 flex items-center gap-1 text-xs opacity-80">
        {item.location ? (
          <>
            <MapPin className="size-3 shrink-0" />
            <span className="truncate">{item.location}</span>
          </>
        ) : (
          KIND_LABEL[item.kind]
        )}
      </span>
    </>
  );
  if (item.href) {
    return (
      <Link href={item.href} title={item.label} className={className}>
        {content}
      </Link>
    );
  }
  if (item.googleUrl) {
    return (
      <a href={item.googleUrl} target="_blank" rel="noreferrer" title={item.label} className={className}>
        {content}
      </a>
    );
  }
  return (
    <span title={item.label} className={className}>
      {content}
    </span>
  );
}

export function AgendaCalendar({ monthKey, initialView, initialDate, items, conflictDates, showGoogle }: Props) {
  const router = useRouter();
  const [view, setView] = useState<AgendaView>(initialView);
  const [cursor, setCursor] = useState(initialDate);
  const [today, setToday] = useState<string | null>(null);
  const conflicts = useMemo(() => new Set(conflictDates), [conflictDates]);

  // "Aujourd’hui" calculé côté navigateur après le premier rendu : évite l’écart d’hydratation et le décalage UTC.
  useEffect(() => {
    setToday(localTodayKey());
  }, []);

  // Dans le mois chargé : changement instantané côté client. Hors du mois : le serveur recharge les données.
  const go = useCallback(
    (date: string, nextView: AgendaView) => {
      if (date.slice(0, 7) === monthKey) {
        setCursor(date);
        setView(nextView);
        return;
      }
      router.push(`/dashboard/agenda?mois=${date.slice(0, 7)}&vue=${nextView}&date=${date}`);
    },
    [monthKey, router],
  );

  const step = useCallback(
    (direction: 1 | -1) => {
      const next = view === 'mois' ? addMonths(cursor, direction) : addDays(cursor, (view === 'semaine' ? 7 : 1) * direction);
      go(next, view);
    },
    [view, cursor, go],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const key = event.key.toLowerCase();
      if (key === 't') go(localTodayKey(), view);
      else if (key === 'm') go(cursor, 'mois');
      else if (key === 'w') go(cursor, 'semaine');
      else if (key === 'd') go(cursor, 'jour');
      else if (event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [go, step, view, cursor]);

  const title = useMemo(() => {
    if (view === 'mois') return fmt(`${monthKey}-01`, { month: 'long', year: 'numeric' });
    if (view === 'jour') return fmt(cursor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const monday = mondayOf(cursor);
    return `${fmt(monday, { day: 'numeric', month: 'short' })} – ${fmt(addDays(monday, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }, [view, cursor, monthKey]);

  const dayNumber = (key: string) => Number(key.slice(8));
  const itemsOf = (key: string) => items[key] ?? [];

  const monthCells = useMemo(() => {
    const { gridStart, cellCount } = monthGrid(monthKey);
    return Array.from({ length: cellCount }, (_, index) => addDays(gridStart, index));
  }, [monthKey]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(mondayOf(cursor), index)), [cursor]);

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={BTN} title="Raccourci : T" onClick={() => go(today ?? localTodayKey(), view)}>
            Aujourd’hui
          </button>
          <button type="button" className={BTN_ICON} aria-label="Précédent" onClick={() => step(-1)}>
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" className={BTN_ICON} aria-label="Suivant" onClick={() => step(1)}>
            <ChevronRight className="size-4" />
          </button>
          <h2 className="ml-1 text-lg font-semibold capitalize text-[#f5f5f5]">{title}</h2>
        </div>
        <div role="group" aria-label="Changer de vue" className="flex gap-1">
          {VIEWS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={view === option.id}
              title={`Raccourci : ${option.shortcut}`}
              onClick={() => go(cursor, option.id)}
              className={cn(BTN, view === option.id && BTN_ACTIVE)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {view === 'mois' && (
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-[#242429] bg-[#242429]">
            {WEEKDAYS.map((day) => (
              <div key={day} className="bg-[#1a1a1f] px-1 py-2 text-center text-xs font-medium text-[#a1a1aa] sm:px-2">
                {day}
              </div>
            ))}
            {monthCells.map((key) => {
              const events = itemsOf(key);
              const inMonth = key.slice(0, 7) === monthKey;
              return (
                <div
                  key={key}
                  className={cn(
                    'min-h-24 min-w-0 p-1 sm:min-h-32 sm:p-2',
                    inMonth ? 'bg-[#131316] text-[#f5f5f5]' : 'bg-[#0e0e11] text-[#6b6b73]',
                    conflicts.has(key) && CONFLICT,
                  )}
                >
                  <div className="mb-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => go(key, 'jour')}
                      aria-label={`Voir le ${fmt(key, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                      className={cn(
                        'size-6 rounded-full text-xs tabular-nums transition-colors hover:bg-[#2a2a30]',
                        today === key && 'bg-[#f5f5f5] font-semibold text-[#131316] hover:bg-[#f5f5f5]',
                      )}
                    >
                      {dayNumber(key)}
                    </button>
                  </div>
                  <ul className="space-y-1">
                    {events.slice(0, 2).map((event, index) => (
                      <li key={`${event.kind}-${index}`} className="min-w-0">
                        <Item item={event} compact />
                      </li>
                    ))}
                    {events.length > 2 && (
                      <li>
                        <button type="button" onClick={() => go(key, 'jour')} className="px-1 text-[10px] text-[#a1a1aa] hover:underline">
                          +{events.length - 2} autres
                        </button>
                      </li>
                    )}
                  </ul>
                </div>
              );
            })}
          </div>
        )}

        {view === 'semaine' && (
          <div className="grid gap-px overflow-hidden rounded-lg border border-[#242429] bg-[#242429] md:grid-cols-7">
            {weekDays.map((key) => {
              const events = itemsOf(key);
              return (
                <section key={key} className={cn('min-h-32 min-w-0 bg-[#131316] p-2 text-[#f5f5f5]', conflicts.has(key) && CONFLICT)}>
                  <button type="button" onClick={() => go(key, 'jour')} className="flex w-full items-baseline gap-1.5 text-left">
                    <span className="text-xs text-[#a1a1aa]">{fmt(key, { weekday: 'short' })}</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 text-sm font-semibold tabular-nums',
                        today === key && 'bg-[#f5f5f5] text-[#131316]',
                      )}
                    >
                      {dayNumber(key)}
                    </span>
                  </button>
                  {events.length ? (
                    <ul className="mt-2 space-y-1.5">
                      {events.map((event, index) => (
                        <li key={`${event.kind}-${index}`} className="min-w-0">
                          <Item item={event} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-[#a1a1aa]">Rien de prévu</p>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {view === 'jour' && (
          <div className="space-y-3">
            {conflicts.has(cursor) && (
              <p
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-orange-500/60 bg-orange-500/15 px-3 py-2 text-sm text-orange-200"
              >
                <AlertTriangle className="size-4 shrink-0" />
                Conflit détecté sur cette date.
              </p>
            )}
            {itemsOf(cursor).length ? (
              <ul className="space-y-2">
                {itemsOf(cursor).map((event, index) => (
                  <li key={`${event.kind}-${index}`}>
                    <Item item={event} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-lg border border-dashed border-[#2e2e35] px-4 py-10 text-center text-sm text-[#a1a1aa]">
                Rien de prévu ce jour.
              </p>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className={cn('rounded px-2 py-1', KIND_STYLE.mariage)}>{KIND_LABEL.mariage}</span>
          <span className={cn('rounded px-2 py-1', KIND_STYLE.reserve)}>{KIND_LABEL.reserve}</span>
          {showGoogle && <span className={cn('rounded px-2 py-1', KIND_STYLE.google)}>{KIND_LABEL.google}</span>}
        </div>
        <p className="mt-3 hidden text-xs text-[#a1a1aa] sm:block">
          Raccourcis : T aujourd’hui, M mois, W semaine, D jour, flèches gauche et droite pour naviguer.
        </p>
      </CardContent>
    </Card>
  );
}
