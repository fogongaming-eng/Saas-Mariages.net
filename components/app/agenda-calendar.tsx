'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, MapPin } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

const VIEWS: { id: AgendaView; label: string; shortcut: string }[] = [
  { id: 'mois', label: 'Mois', shortcut: 'M' },
  { id: 'semaine', label: 'Semaine', shortcut: 'W' },
  { id: 'jour', label: 'Jour', shortcut: 'D' },
];
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const KIND_STYLE: Record<AgendaItem['kind'], string> = {
  mariage: 'bg-primary/10 text-primary',
  reserve: 'bg-warning/15 text-warning',
  google: 'bg-muted text-foreground',
};
const KIND_LABEL: Record<AgendaItem['kind'], string> = {
  mariage: 'Demande Aumatly',
  reserve: 'Date bloquée',
  google: 'Google Agenda',
};
const CONFLICT = 'bg-orange-500/15 ring-2 ring-inset ring-orange-500/60';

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

  // "Aujourd'hui" calculé côté navigateur après le premier rendu : évite l'écart d'hydratation et le décalage UTC.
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
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" title="Raccourci : T" onClick={() => go(today ?? localTodayKey(), view)}>
            Aujourd’hui
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Précédent" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          <Button type="button" size="icon" variant="outline" aria-label="Suivant" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
          <h2 className="ml-1 text-lg font-semibold capitalize">{title}</h2>
        </div>
        <div role="group" aria-label="Changer de vue" className="flex gap-1">
          {VIEWS.map((option) => (
            <Button
              key={option.id}
              type="button"
              size="sm"
              variant={view === option.id ? 'default' : 'outline'}
              aria-pressed={view === option.id}
              title={`Raccourci : ${option.shortcut}`}
              onClick={() => go(cursor, option.id)}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {view === 'mois' && (
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border">
            {WEEKDAYS.map((day) => (
              <div key={day} className="bg-muted px-1 py-2 text-center text-xs font-medium sm:px-2">
                {day}
              </div>
            ))}
            {monthCells.map((key) => {
              const events = itemsOf(key);
              const inMonth = key.slice(0, 7) === monthKey;
              return (
                <div key={key} className={cn('min-h-24 min-w-0 bg-card p-1 sm:min-h-32 sm:p-2', !inMonth && 'bg-muted/30 text-muted-foreground', conflicts.has(key) && CONFLICT)}>
                  <div className="mb-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => go(key, 'jour')}
                      aria-label={`Voir le ${fmt(key, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                      className={cn('size-6 rounded-full text-xs tabular-nums hover:bg-muted', today === key && 'bg-primary text-primary-foreground hover:bg-primary')}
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
                        <button type="button" onClick={() => go(key, 'jour')} className="text-muted-foreground px-1 text-[10px] hover:underline">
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
          <div className="grid gap-px overflow-hidden rounded-lg border bg-border md:grid-cols-7">
            {weekDays.map((key) => {
              const events = itemsOf(key);
              return (
                <section key={key} className={cn('min-h-32 min-w-0 bg-card p-2', conflicts.has(key) && CONFLICT)}>
                  <button type="button" onClick={() => go(key, 'jour')} className="flex w-full items-baseline gap-1.5 text-left">
                    <span className="text-muted-foreground text-xs">{fmt(key, { weekday: 'short' })}</span>
                    <span className={cn('rounded-full px-1.5 text-sm font-semibold tabular-nums', today === key && 'bg-primary text-primary-foreground')}>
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
                    <p className="text-muted-foreground mt-2 text-xs">Rien de prévu</p>
                  )}
                </section>
              );
            })}
          </div>
        )}

        {view === 'jour' && (
          <div className="space-y-3">
            {conflicts.has(cursor) && (
              <p role="alert" className="flex items-center gap-2 rounded-lg border border-orange-500/60 bg-orange-500/15 px-3 py-2 text-sm">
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
              <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">Rien de prévu ce jour.</p>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-3 text-xs">
          <Badge variant="secondary">
            <CalendarDays /> Demande Aumatly
          </Badge>
          <Badge variant="warning">Date bloquée</Badge>
          {showGoogle && (
            <Badge variant="muted">
              <ExternalLink /> Google Agenda
            </Badge>
          )}
        </div>
        <p className="text-muted-foreground mt-3 hidden text-xs sm:block">Raccourcis : T aujourd’hui, M mois, W semaine, D jour, flèches gauche et droite pour naviguer.</p>
      </CardContent>
    </Card>
  );
}
