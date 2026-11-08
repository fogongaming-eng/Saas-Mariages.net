'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  StickyNote,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { addDays, addMonths, fromKey, localTodayKey, mondayOf, monthGrid } from '@/lib/agenda-dates';
import { cn } from '@/lib/utils';

/* ───────────────────────────── Types publics ───────────────────────────── */

export type AgendaKind = 'mariage' | 'rdv' | 'reserve' | 'google' | 'production';

export type AgendaItem = {
  id?: string;
  label: string;
  kind: AgendaKind;
  href?: string;
  location?: string | null;
  googleUrl?: string | null;
  notes?: string | null;
  /** "HH:MM". Sans heure, l’élément s’affiche dans la bande « Journée ». */
  startTime?: string | null;
  endTime?: string | null;
};
export type AgendaView = 'mois' | 'semaine' | 'jour';

export type NewAgendaEvent = {
  title: string;
  kind: 'rdv' | 'mariage' | 'reserve';
  date: string; // "YYYY-MM-DD"
  startTime: string | null; // null = toute la journée
  endTime: string | null;
  location: string;
  notes: string;
  /** Clé d’idempotence : un double clic ou un nouvel essai ne crée jamais deux événements. */
  requestKey: string;
  /** Compte Google Agenda qui reçoit l’événement (sans objet pour une date bloquée). */
  destinationId: number | null;
};

export type AgendaCalendarAccount = { id: number; email: string };

type Props = {
  monthKey: string; // "YYYY-MM" : mois chargé par le serveur
  initialView: AgendaView;
  initialDate: string; // "YYYY-MM-DD"
  items: Record<string, AgendaItem[]>; // éléments par jour, couvrant toute la grille du mois
  conflictDates: string[];
  showGoogle: boolean;
  /** Comptes Google Agenda autorisés : un rendez-vous ou un mariage est écrit dans l’un d’eux. */
  calendars: AgendaCalendarAccount[];
  /**
   * Action serveur qui enregistre l’événement (Google Agenda, ou date bloquée dans Aumatly). Sans elle, la création
   * n’est pas proposée : rien n’est jamais gardé seulement dans le navigateur.
   */
  onCreate?: (event: NewAgendaEvent) => Promise<{ ok: boolean; error?: string }>;
};

/* ───────────────────────────── Constantes ───────────────────────────── */

/*
 * Palette : celle de components/ui/card.tsx (fond #131316, bordure #242429, texte #f5f5f5,
 * texte discret #a1a1aa), écrite directement ici car les variables de globals.css décrivent
 * un thème clair que le site n’affiche pas. Accent : le bleu #438BFF du halo de la carte.
 */
const START_H = 7;
const END_H = 23;
const HOUR_H = 56; // px par heure
const SNAP = 15; // minutes

const VIEWS: { id: AgendaView; label: string; shortcut: string }[] = [
  { id: 'mois', label: 'Mois', shortcut: 'M' },
  { id: 'semaine', label: 'Semaine', shortcut: 'W' },
  { id: 'jour', label: 'Jour', shortcut: 'D' },
];
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const KIND: Record<AgendaKind, { label: string; bar: string; bg: string; text: string }> = {
  mariage: { label: 'Mariage', bar: '#438BFF', bg: 'rgba(67,139,255,0.16)', text: '#A9C8FF' },
  rdv: { label: 'Rendez-vous', bar: '#A78BFA', bg: 'rgba(167,139,250,0.16)', text: '#D4C8FD' },
  reserve: { label: 'Date bloquée', bar: '#F59E0B', bg: 'rgba(245,158,11,0.16)', text: '#FCD34D' },
  google: { label: 'Google Agenda', bar: '#A1A1AA', bg: 'rgba(255,255,255,0.09)', text: '#E4E4E7' },
  // Tâches de production de l'équipe (recettes…) placées sur le planning.
  production: { label: 'Tâches', bar: '#65E6A0', bg: 'rgba(101,230,160,0.14)', text: '#B7F5D3' },
};
const CREATE_KINDS: NewAgendaEvent['kind'][] = ['rdv', 'mariage', 'reserve'];

const CONFLICT = 'bg-orange-500/10 ring-2 ring-inset ring-orange-500/50';
const BTN =
  'inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';
const BTN_ICON =
  'inline-flex size-8 items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring';
const INPUT =
  'w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-ring [color-scheme:dark]';

/* ───────────────────────────── Utilitaires ───────────────────────────── */

const pad = (n: number) => String(n).padStart(2, '0');
const toTime = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
const toMin = (time?: string | null) => {
  if (!time) return null;
  const [h, m] = time.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
};
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const fmt = (key: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' }).format(fromKey(key));

const sortItems = (list: AgendaItem[]) => [...list].sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));
const itemKey = (item: AgendaItem, index: number) => item.id ?? `${item.kind}-${index}-${item.label}`;

type Timed = { item: AgendaItem; start: number; end: number };
type Placed = Timed & { col: number; cols: number };

/** Sépare les éléments « journée entière » des éléments horaires. */
function splitDay(list: AgendaItem[]) {
  const allDay: AgendaItem[] = [];
  const timed: Timed[] = [];
  for (const item of list) {
    const start = toMin(item.startTime);
    if (start === null) {
      allDay.push(item);
      continue;
    }
    const rawEnd = toMin(item.endTime);
    timed.push({ item, start, end: rawEnd !== null && rawEnd > start ? rawEnd : start + 60 });
  }
  timed.sort((a, b) => a.start - b.start || b.end - a.end);
  return { allDay, timed };
}

/** Place les événements qui se chevauchent côte à côte (une colonne par chevauchement). */
function placeTimed(timed: Timed[]): Placed[] {
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let clusterEnd = -1;
  let columnEnds: number[] = [];
  const flush = () => {
    for (const placed of cluster) placed.cols = columnEnds.length;
    out.push(...cluster);
    cluster = [];
    columnEnds = [];
    clusterEnd = -1;
  };
  for (const entry of timed) {
    if (cluster.length && entry.start >= clusterEnd) flush();
    let col = columnEnds.findIndex((end) => end <= entry.start);
    if (col === -1) {
      col = columnEnds.length;
      columnEnds.push(entry.end);
    } else {
      columnEnds[col] = entry.end;
    }
    cluster.push({ ...entry, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, entry.end);
  }
  flush();
  return out;
}

/* ───────────────────────────── Petits composants ───────────────────────────── */

function ItemChip({ item, index, onOpen }: { item: AgendaItem; index: number; onOpen: (item: AgendaItem) => void }) {
  const c = KIND[item.kind];
  return (
    <motion.button
      type="button"
      title={item.label}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(item);
      }}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay: Math.min(index, 6) * 0.025 }}
      whileHover={{ x: 2 }}
      whileTap={{ scale: 0.98 }}
      className="flex w-full min-w-0 items-center gap-1 rounded px-1.5 py-0.5 text-left text-[11px] leading-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ backgroundColor: c.bg, color: c.text }}
    >
      {item.startTime && <span className="shrink-0 tabular-nums opacity-70">{item.startTime}</span>}
      <span className="truncate">{item.label}</span>
    </motion.button>
  );
}

function TimedBlock({ placed, index, onOpen }: { placed: Placed; index: number; onOpen: (item: AgendaItem) => void }) {
  const c = KIND[placed.item.kind];
  const start = clamp(placed.start, START_H * 60, END_H * 60);
  const end = clamp(placed.end, START_H * 60, END_H * 60);
  const top = ((start - START_H * 60) / 60) * HOUR_H;
  const height = Math.max(((end - start) / 60) * HOUR_H - 2, 20);
  return (
    <motion.div
      role="button"
      tabIndex={0}
      title={placed.item.label}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(placed.item);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(placed.item);
        }
      }}
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 30, delay: Math.min(index, 8) * 0.03 }}
      whileHover={{ scale: 1.015, zIndex: 20 }}
      className="absolute cursor-pointer overflow-hidden rounded-md border-l-[3px] px-1.5 py-1 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{
        top,
        height,
        left: `calc(${(placed.col / placed.cols) * 100}% + 2px)`,
        width: `calc(${100 / placed.cols}% - 4px)`,
        backgroundColor: c.bg,
        color: c.text,
        borderLeftColor: c.bar,
      }}
    >
      <div className="truncate font-medium">{placed.item.label}</div>
      {height > 34 && (
        <div className="truncate text-[10px] tabular-nums opacity-75">
          {toTime(placed.start)} – {toTime(placed.end)}
        </div>
      )}
      {height > 52 && placed.item.location && (
        <div className="mt-0.5 flex items-center gap-1 truncate text-[10px] opacity-75">
          <MapPin className="size-3 shrink-0" />
          <span className="truncate">{placed.item.location}</span>
        </div>
      )}
    </motion.div>
  );
}

/* ───────────────────────────── Grille horaire (semaine et jour) ───────────────────────────── */

function TimeGrid({
  days,
  today,
  nowMin,
  conflicts,
  itemsOf,
  onOpen,
  onCompose,
  onPickDay,
}: {
  days: string[];
  today: string | null;
  nowMin: number | null;
  conflicts: Set<string>;
  itemsOf: (key: string) => AgendaItem[];
  onOpen: (item: AgendaItem, date: string) => void;
  onCompose: (date: string, start: number, end: number) => void;
  onPickDay: (date: string) => void;
}) {
  const [drag, setDrag] = useState<{ day: string; a: number; b: number } | null>(null);
  const hours = Array.from({ length: END_H - START_H }, (_, index) => START_H + index);
  const columns = `3.5rem repeat(${days.length}, minmax(0, 1fr))`;
  const gridHeight = (END_H - START_H) * HOUR_H;
  const lines = `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_H - 1}px, #242429 ${HOUR_H - 1}px, #242429 ${HOUR_H}px)`;

  const minuteAt = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return clamp(((event.clientY - rect.top) / HOUR_H) * 60 + START_H * 60, START_H * 60, END_H * 60);
  };
  // Un simple clic crée un créneau d’une heure ; un glissé crée le créneau couvert.
  const rangeOf = (a: number, b: number) => {
    let start = Math.floor(Math.min(a, b) / SNAP) * SNAP;
    let end = Math.ceil(Math.max(a, b) / SNAP) * SNAP;
    if (Math.abs(a - b) < SNAP) end = start + 60;
    end = Math.min(end, END_H * 60);
    if (end - start < SNAP) start = end - SNAP;
    return { start, end };
  };

  // Au premier affichage : défilement vers l’heure courante, sinon vers 8 h.
  const initScroll = (element: HTMLDivElement | null) => {
    if (!element || element.dataset.ready === '1') return;
    element.dataset.ready = '1';
    const target = today && days.includes(today) && nowMin !== null ? nowMin - 60 : 8 * 60;
    element.scrollTop = ((clamp(target, START_H * 60, END_H * 60) - START_H * 60) / 60) * HOUR_H;
  };

  return (
    <div className="overflow-x-auto">
      <div ref={initScroll} className="h-[min(640px,calc(100vh-21rem))] min-w-[640px] overflow-y-auto">
        {/* En-tête collant : jours puis bande « Journée » */}
        <div className="sticky top-0 z-20 border-b border-border bg-card">
          <div className="grid" style={{ gridTemplateColumns: columns }}>
            <div />
            {days.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => onPickDay(day)}
                className="group flex flex-col items-center gap-0.5 border-l border-border py-2 outline-none"
              >
                <span className="text-[11px] capitalize text-muted-foreground">{fmt(day, { weekday: 'short' })}</span>
                <span
                  className={cn(
                    'grid size-8 place-items-center rounded-full text-sm font-semibold tabular-nums transition-colors group-hover:bg-muted',
                    today === day && 'bg-ring text-foreground group-hover:bg-ring',
                  )}
                >
                  {Number(day.slice(8))}
                </span>
                {conflicts.has(day) && (
                  <span title="Conflit détecté" className="size-1.5 rounded-full bg-orange-400" />
                )}
              </button>
            ))}
          </div>
          <div className="grid border-t border-border" style={{ gridTemplateColumns: columns }}>
            <div className="px-1 py-1.5 text-right text-[10px] text-muted-foreground">Journée</div>
            {days.map((day) => {
              const { allDay } = splitDay(itemsOf(day));
              return (
                <div key={day} className="min-h-8 space-y-0.5 border-l border-border p-1">
                  {allDay.map((item, index) => (
                    <ItemChip key={itemKey(item, index)} item={item} index={index} onOpen={(i) => onOpen(i, day)} />
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        {/* Grille horaire */}
        <div className="grid" style={{ gridTemplateColumns: columns }}>
          <div className="relative" style={{ height: gridHeight }}>
            {hours.slice(1).map((hour) => (
              <span
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-muted-foreground"
                style={{ top: (hour - START_H) * HOUR_H }}
              >
                {pad(hour)}:00
              </span>
            ))}
          </div>

          {days.map((day) => {
            const placed = placeTimed(splitDay(itemsOf(day)).timed);
            const ghost = drag?.day === day ? rangeOf(drag.a, drag.b) : null;
            const showNow = today === day && nowMin !== null && nowMin >= START_H * 60 && nowMin <= END_H * 60;
            return (
              <div
                key={day}
                className={cn(
                  'relative cursor-crosshair touch-pan-y select-none border-l border-border',
                  today === day && 'bg-muted/40',
                  conflicts.has(day) && 'bg-orange-500/[0.05]',
                )}
                style={{ height: gridHeight, backgroundImage: lines }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const minute = minuteAt(event);
                  setDrag({ day, a: minute, b: minute });
                }}
                onPointerMove={(event) => {
                  if (drag?.day === day) setDrag({ ...drag, b: minuteAt(event) });
                }}
                onPointerUp={() => {
                  if (drag?.day !== day) return;
                  const { start, end } = rangeOf(drag.a, drag.b);
                  setDrag(null);
                  onCompose(day, start, end);
                }}
                onPointerCancel={() => setDrag(null)}
              >
                {showNow && nowMin !== null && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 flex items-center"
                    style={{ top: ((nowMin - START_H * 60) / 60) * HOUR_H }}
                  >
                    <motion.span
                      className="-ml-1 size-2.5 rounded-full bg-rose-500"
                      animate={{ scale: [1, 1.5, 1] }}
                      transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    />
                    <span className="h-px flex-1 bg-rose-500" />
                  </div>
                )}

                {ghost && (
                  <div
                    className="pointer-events-none absolute inset-x-1 z-10 rounded-md border border-dashed border-ring bg-ring/15 px-1.5 py-1 text-[11px] text-foreground"
                    style={{
                      top: ((ghost.start - START_H * 60) / 60) * HOUR_H,
                      height: ((ghost.end - ghost.start) / 60) * HOUR_H - 2,
                    }}
                  >
                    {toTime(ghost.start)} – {toTime(ghost.end)}
                  </div>
                )}

                {placed.map((entry, index) => (
                  <TimedBlock key={itemKey(entry.item, index)} placed={entry} index={index} onOpen={(i) => onOpen(i, day)} />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────────── Mini-calendrier ───────────────────────────── */

function MiniMonth({
  cursor,
  today,
  itemsOf,
  onPick,
  onNav,
}: {
  cursor: string;
  today: string | null;
  itemsOf: (key: string) => AgendaItem[];
  onPick: (key: string) => void;
  onNav: (direction: 1 | -1) => void;
}) {
  const month = cursor.slice(0, 7);
  const cells = useMemo(() => {
    const { gridStart, cellCount } = monthGrid(month);
    return Array.from({ length: cellCount }, (_, index) => addDays(gridStart, index));
  }, [month]);
  return (
    <div className="w-60 shrink-0">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-medium capitalize text-foreground">{fmt(`${month}-01`, { month: 'long', year: 'numeric' })}</span>
        <div className="flex gap-1">
          <button type="button" aria-label="Mois précédent" onClick={() => onNav(-1)} className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronLeft className="size-4" />
          </button>
          <button type="button" aria-label="Mois suivant" onClick={() => onNav(1)} className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground">
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[10px] text-muted-foreground">
        {WEEKDAYS.map((day) => (
          <span key={day} className="py-1">
            {day[0]}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {cells.map((key) => {
          const kinds = Array.from(new Set(itemsOf(key).map((item) => item.kind))).slice(0, 3);
          const selected = key === cursor;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(key)}
              aria-label={fmt(key, { weekday: 'long', day: 'numeric', month: 'long' })}
              aria-current={selected ? 'date' : undefined}
              className={cn(
                'relative grid h-8 place-items-center rounded-full text-xs tabular-nums outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                key.slice(0, 7) === month ? 'text-foreground' : 'text-muted-foreground',
                today === key && !selected && 'font-semibold text-ring',
              )}
            >
              {selected && (
                <motion.span
                  layoutId="mini-selected"
                  className="absolute inset-0.5 rounded-full bg-primary"
                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                />
              )}
              <span className={cn('relative', selected && 'font-semibold text-primary-foreground')}>{Number(key.slice(8))}</span>
              {kinds.length > 0 && (
                <span className="absolute bottom-0.5 flex gap-0.5">
                  {kinds.map((kind) => (
                    <span key={kind} className="size-[3px] rounded-full" style={{ backgroundColor: KIND[kind].bar }} />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────────── Modale de création ───────────────────────────── */

type Composer = { date: string; start: number; end: number };

function ComposeModal({
  initial,
  calendars,
  onClose,
  onSubmit,
}: {
  initial: Composer;
  calendars: AgendaCalendarAccount[];
  onClose: () => void;
  onSubmit: (event: NewAgendaEvent) => Promise<string | null>;
}) {
  const kinds = calendars.length ? CREATE_KINDS : (['reserve'] as NewAgendaEvent['kind'][]);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<NewAgendaEvent['kind']>(kinds[0]!);
  const [requestKey] = useState(() => crypto.randomUUID());
  const [destinationId, setDestinationId] = useState<number | null>(calendars[0]?.id ?? null);
  const [date, setDate] = useState(initial.date);
  const [allDay, setAllDay] = useState(!calendars.length);
  const [start, setStart] = useState(toTime(initial.start));
  const [end, setEnd] = useState(toTime(initial.end));
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pickKind = (next: NewAgendaEvent['kind']) => {
    setKind(next);
    if (next === 'reserve') setAllDay(true);
    else if (kind === 'reserve') setAllDay(false);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return setError('Donnez un titre à l’événement.');
    if (!date) return setError('Choisissez une date.');
    const s = toMin(start);
    const e = toMin(end);
    if (!allDay && (s === null || e === null || e <= s)) return setError('L’heure de fin doit être après l’heure de début.');
    setError(null);
    setSaving(true);
    const failure = await onSubmit({
      title: title.trim(),
      kind,
      date,
      startTime: allDay ? null : start,
      endTime: allDay ? null : end,
      location: location.trim(),
      notes: notes.trim(),
      requestKey,
      destinationId: kind === 'reserve' ? null : destinationId,
    });
    setSaving(false);
    if (failure) setError(failure);
    else onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-4 sm:items-center">
      <motion.div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.form
        role="dialog"
        aria-modal="true"
        aria-label="Nouvel événement"
        onSubmit={submit}
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        className="relative w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-5 text-foreground shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">Nouvel événement</h3>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>

        <input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre (ex. Rendez-vous Camille et Alexandre)" className={cn(INPUT, 'text-base')} />

        <div role="group" aria-label="Type d’événement" className="flex gap-1 rounded-lg border border-border bg-card p-1">
          {kinds.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => pickKind(option)}
              className={cn('relative flex-1 rounded-md px-3 py-1.5 text-sm transition-colors', kind === option ? 'text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {kind === option && (
                <motion.span
                  layoutId="kind-pill"
                  className="absolute inset-0 rounded-md"
                  style={{ backgroundColor: KIND[option].bg, boxShadow: `inset 0 0 0 1px ${KIND[option].bar}` }}
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                />
              )}
              <span className="relative">{KIND[option].label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
          <label className="col-span-2 space-y-1 text-xs text-muted-foreground sm:col-span-1">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            Début
            <input type="time" step={SNAP * 60} value={start} disabled={allDay} onChange={(e) => setStart(e.target.value)} className={cn(INPUT, allDay && 'opacity-40')} />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">
            Fin
            <input type="time" step={SNAP * 60} value={end} disabled={allDay} onChange={(e) => setEnd(e.target.value)} className={cn(INPUT, allDay && 'opacity-40')} />
          </label>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="size-4 accent-ring" />
          Toute la journée
        </label>

        <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Lieu" className={INPUT} />
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" rows={3} className={cn(INPUT, 'resize-none')} />

        <AnimatePresence>
          {error && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="rounded-lg border border-orange-500/50 bg-orange-500/10 px-3 py-2 text-sm text-orange-200"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        {kind !== 'reserve' && calendars.length > 1 && (
          <label className="block space-y-1 text-xs text-muted-foreground">
            Compte Google Agenda
            <select value={destinationId ?? ''} onChange={(e) => setDestinationId(Number(e.target.value))} className={INPUT}>
              {calendars.map((calendar) => <option key={calendar.id} value={calendar.id}>{calendar.email}</option>)}
            </select>
          </label>
        )}
        <p className="text-xs text-muted-foreground">
          {kind === 'reserve'
            ? 'La date est bloquée dans Aumatly : elle n’est plus proposée aux clients.'
            : `L’événement est écrit dans Google Agenda${calendars.length === 1 ? ` (${calendars[0]!.email})` : ''}.`}
          {!calendars.length && <> Pour créer des rendez-vous, <Link href="/dashboard/automatisations" className="underline">connectez Google Agenda</Link>.</>}
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className={BTN}>
            Annuler
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Créer
          </button>
        </div>
      </motion.form>
    </div>,
    document.body,
  );
}

/* ───────────────────────────── Tiroir de détail ───────────────────────────── */

function DetailDrawer({
  selection,
  onClose,
}: {
  selection: { item: AgendaItem; date: string };
  onClose: () => void;
}) {
  const { item, date } = selection;
  const c = KIND[item.kind];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[100]">
      <motion.div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
      />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={item.label}
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', stiffness: 360, damping: 36 }}
        className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col border-l border-border bg-card p-5 text-foreground shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="rounded-full px-2.5 py-1 text-xs font-medium" style={{ backgroundColor: c.bg, color: c.text }}>
            {c.label}
          </span>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-4" />
          </button>
        </div>

        <h3 className="mt-4 text-xl font-semibold leading-snug">{item.label}</h3>

        <dl className="mt-5 space-y-3 text-sm text-foreground">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
            <dd className="capitalize">{fmt(date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</dd>
          </div>
          <div className="flex items-center gap-2.5">
            <Clock className="size-4 shrink-0 text-muted-foreground" />
            <dd>{item.startTime ? `${item.startTime}${item.endTime ? ` – ${item.endTime}` : ''}` : 'Toute la journée'}</dd>
          </div>
          {item.location && (
            <div className="flex items-center gap-2.5">
              <MapPin className="size-4 shrink-0 text-muted-foreground" />
              <dd>{item.location}</dd>
            </div>
          )}
          {item.notes && (
            <div className="flex items-start gap-2.5">
              <StickyNote className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <dd className="whitespace-pre-wrap text-muted-foreground">{item.notes}</dd>
            </div>
          )}
        </dl>

        <div className="mt-auto flex flex-col gap-2 pt-6">
          {item.href && (
            <Link href={item.href} className={cn(BTN, 'w-full')}>
              {item.kind === 'production' ? 'Ouvrir la tâche' : 'Ouvrir la demande'}
            </Link>
          )}
          {item.googleUrl && (
            <a href={item.googleUrl} target="_blank" rel="noreferrer" className={cn(BTN, 'w-full')}>
              <ExternalLink className="size-4" />
              Ouvrir dans Google Agenda
            </a>
          )}
        </div>
      </motion.aside>
    </div>,
    document.body,
  );
}

/* ───────────────────────────── Calendrier ───────────────────────────── */

const slide = {
  enter: (direction: number) => ({ opacity: 0, x: direction * 32, scale: direction === 0 ? 0.985 : 1 }),
  center: { opacity: 1, x: 0, scale: 1 },
  exit: (direction: number) => ({ opacity: 0, x: direction * -32, scale: direction === 0 ? 0.985 : 1 }),
};

export function AgendaCalendar({ monthKey, initialView, initialDate, items, conflictDates, showGoogle, calendars, onCreate }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [view, setView] = useState<AgendaView>(initialView);
  const [cursor, setCursor] = useState(initialDate);
  const [direction, setDirection] = useState(0);
  const [today, setToday] = useState<string | null>(null);
  const [nowMin, setNowMin] = useState<number | null>(null);
  const [hidden, setHidden] = useState<Set<AgendaKind>>(new Set());
  const [composer, setComposer] = useState<Composer | null>(null);
  const [selected, setSelected] = useState<{ item: AgendaItem; date: string } | null>(null);
  const conflicts = useMemo(() => new Set(conflictDates), [conflictDates]);

  // « Aujourd’hui » et l’heure courante sont calculés côté navigateur : pas d’écart d’hydratation ni de décalage UTC.
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setToday(localTodayKey());
      setNowMin(now.getHours() * 60 + now.getMinutes());
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  // Le serveur a rechargé la page (autre mois, bouton retour) : on s’aligne sur l’adresse.
  useEffect(() => {
    setCursor(initialDate);
    setView(initialView);
  }, [initialDate, initialView, monthKey]);

  // Changement instantané côté client ; le serveur recharge les données seulement si on sort du mois chargé.
  const go = useCallback(
    (date: string, nextView: AgendaView, dir = 0) => {
      setDirection(dir);
      setCursor(date);
      setView(nextView);
      if (date.slice(0, 7) !== monthKey) {
        startTransition(() => router.push(`/dashboard/agenda?mois=${date.slice(0, 7)}&vue=${nextView}&date=${date}`));
      }
    },
    [monthKey, router],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      const next = view === 'mois' ? addMonths(cursor, dir) : addDays(cursor, (view === 'semaine' ? 7 : 1) * dir);
      go(next, view, dir);
    },
    [view, cursor, go],
  );

  const canCreate = Boolean(onCreate);
  const openComposer = useCallback(
    (date: string, start = 9 * 60, end = 10 * 60) => { if (canCreate) setComposer({ date, start, end }); },
    [canCreate],
  );
  const closeComposer = useCallback(() => setComposer(null), []);
  const closeSelected = useCallback(() => setSelected(null), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (composer || selected) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      const key = event.key.toLowerCase();
      if (key === 't') go(localTodayKey(), view);
      else if (key === 'm') go(cursor, 'mois');
      else if (key === 'w') go(cursor, 'semaine');
      else if (key === 'd') go(cursor, 'jour');
      else if (key === 'c') {
        event.preventDefault();
        openComposer(cursor);
      } else if (event.key === 'ArrowLeft') step(-1);
      else if (event.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [go, step, view, cursor, composer, selected, openComposer]);

  const itemsOf = useCallback(
    (key: string) => (items[key] ?? []).filter((item) => !hidden.has(item.kind)),
    [items, hidden],
  );

  // L’événement est enregistré à sa source (Google Agenda ou Aumatly), puis relu : jamais d’élément fictif.
  const create = useCallback(
    async (event: NewAgendaEvent): Promise<string | null> => {
      if (!onCreate) return 'La création d’événement n’est pas disponible.';
      try {
        const result = await onCreate(event);
        if (!result.ok) return result.error ?? 'Création impossible.';
      } catch {
        return 'Création impossible. Réessayez.';
      }
      startTransition(() => router.refresh());
      return null;
    },
    [onCreate, router],
  );

  const gridMonth = cursor.slice(0, 7);
  const monthCells = useMemo(() => {
    const { gridStart, cellCount } = monthGrid(gridMonth);
    return Array.from({ length: cellCount }, (_, index) => addDays(gridStart, index));
  }, [gridMonth]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(mondayOf(cursor), index)), [cursor]);

  const title = useMemo(() => {
    if (view === 'mois') return fmt(`${gridMonth}-01`, { month: 'long', year: 'numeric' });
    if (view === 'jour') return fmt(cursor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const monday = mondayOf(cursor);
    return `${fmt(monday, { day: 'numeric', month: 'short' })} – ${fmt(addDays(monday, 6), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }, [view, cursor, gridMonth]);

  const periodKey = view === 'mois' ? gridMonth : view === 'semaine' ? mondayOf(cursor) : cursor;
  const openItem = useCallback((item: AgendaItem, date: string) => setSelected({ item, date }), []);
  const pickDay = useCallback(
    (key: string) => go(key, 'jour', key > cursor ? 1 : key < cursor ? -1 : 0),
    [go, cursor],
  );
  const toggleKind = (kind: AgendaKind) =>
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  const filterKinds: AgendaKind[] = [...(showGoogle ? ['mariage', 'rdv', 'reserve', 'google'] as AgendaKind[] : ['mariage', 'rdv', 'reserve'] as AgendaKind[]), 'production'];

  return (
    <MotionConfig reducedMotion="user">
      <Card>
        <AnimatePresence>
          {isPending && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-x-0 top-0 z-30 h-0.5 overflow-hidden bg-muted"
            >
              <motion.div
                className="h-full w-1/3 bg-foreground/60"
                animate={{ x: ['-100%', '300%'] }}
                transition={{ duration: 1, repeat: Infinity, ease: 'easeInOut' }}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Barre d’outils */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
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
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={title}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.14 }}
                className="ml-1 text-lg font-semibold capitalize text-foreground"
              >
                {title}
              </motion.h2>
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-2">
            <div role="group" aria-label="Changer de vue" className="flex rounded-lg border border-border bg-card p-0.5">
              {VIEWS.map((option) => {
                const active = view === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    title={`Raccourci : ${option.shortcut}`}
                    onClick={() => go(cursor, option.id)}
                    className={cn('relative rounded-md px-3 py-1 text-sm transition-colors', active ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
                  >
                    {active && (
                      <motion.span
                        layoutId="view-pill"
                        className="absolute inset-0 rounded-md bg-primary"
                        transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                      />
                    )}
                    <span className="relative font-medium">{option.label}</span>
                  </button>
                );
              })}
            </div>
            {canCreate && (
              <motion.button
                type="button"
                title="Raccourci : C"
                whileTap={{ scale: 0.96 }}
                onClick={() => openComposer(cursor)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Plus className="size-4" />
                Nouvel événement
              </motion.button>
            )}
          </div>
        </div>

        {/* Filtres par type */}
        <div className="flex flex-wrap gap-2 border-b border-border px-4 py-2.5">
          {filterKinds.map((kind) => {
            const on = !hidden.has(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={on}
                onClick={() => toggleKind(kind)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors',
                  on ? 'border-transparent' : 'border-border text-muted-foreground hover:text-muted-foreground',
                )}
                style={on ? { backgroundColor: KIND[kind].bg, color: KIND[kind].text } : undefined}
              >
                <span className="grid size-3.5 place-items-center rounded-sm border" style={{ borderColor: KIND[kind].bar, backgroundColor: on ? KIND[kind].bar : 'transparent' }}>
                  <AnimatePresence initial={false}>
                    {on && (
                      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ duration: 0.12 }}>
                        <Check className="size-2.5 text-primary-foreground" strokeWidth={3} />
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                {KIND[kind].label}
              </button>
            );
          })}
        </div>

        <div className="flex">
          <div className="hidden border-r border-border p-4 lg:block">
            <MiniMonth cursor={cursor} today={today} itemsOf={itemsOf} onPick={pickDay} onNav={(dir) => go(addMonths(cursor, dir), view, dir)} />
          </div>

          <div className="min-w-0 flex-1">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={`${view}:${periodKey}`}
                custom={direction}
                variants={slide}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.16, ease: 'easeOut' }}
              >
                {view === 'mois' && (
                  <div className="grid grid-cols-7 gap-px bg-muted">
                    {WEEKDAYS.map((day) => (
                      <div key={day} className="bg-muted px-2 py-2 text-center text-xs font-medium text-muted-foreground">
                        {day}
                      </div>
                    ))}
                    {monthCells.map((key) => {
                      const list = sortItems(itemsOf(key));
                      const inMonth = key.slice(0, 7) === gridMonth;
                      return (
                        <div
                          key={key}
                          className={cn(
                            'group relative min-h-28 min-w-0 p-1.5',
                            inMonth ? 'bg-card text-foreground' : 'bg-card text-muted-foreground',
                            conflicts.has(key) && CONFLICT,
                          )}
                        >
                          <div className="mb-1 flex items-center justify-between">
                            {canCreate ? (
                              <button
                                type="button"
                                aria-label={`Créer un événement le ${fmt(key, { day: 'numeric', month: 'long' })}`}
                                onClick={() => openComposer(key)}
                                className="grid size-6 place-items-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
                              >
                                <Plus className="size-3.5" />
                              </button>
                            ) : <span />}
                            <button
                              type="button"
                              onClick={() => pickDay(key)}
                              aria-label={`Voir le ${fmt(key, { weekday: 'long', day: 'numeric', month: 'long' })}`}
                              className={cn(
                                'size-6 rounded-full text-xs tabular-nums transition-colors hover:bg-muted',
                                today === key && 'bg-ring font-semibold text-foreground hover:bg-ring',
                              )}
                            >
                              {Number(key.slice(8))}
                            </button>
                          </div>
                          <ul className="space-y-0.5">
                            {list.slice(0, 3).map((item, index) => (
                              <li key={itemKey(item, index)} className="min-w-0">
                                <ItemChip item={item} index={index} onOpen={(i) => openItem(i, key)} />
                              </li>
                            ))}
                            {list.length > 3 && (
                              <li>
                                <button type="button" onClick={() => pickDay(key)} className="px-1.5 text-[11px] text-muted-foreground hover:underline">
                                  +{list.length - 3} autres
                                </button>
                              </li>
                            )}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}

                {view !== 'mois' && (
                  <>
                    {view === 'jour' && conflicts.has(cursor) && (
                      <motion.p
                        role="alert"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="m-3 flex items-center gap-2 rounded-lg border border-orange-500/50 bg-orange-500/10 px-3 py-2 text-sm text-orange-200"
                      >
                        <AlertTriangle className="size-4 shrink-0" />
                        Conflit détecté sur cette date.
                      </motion.p>
                    )}
                    <TimeGrid
                      days={view === 'jour' ? [cursor] : weekDays}
                      today={today}
                      nowMin={nowMin}
                      conflicts={conflicts}
                      itemsOf={itemsOf}
                      onOpen={openItem}
                      onCompose={openComposer}
                      onPickDay={pickDay}
                    />
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <p className="hidden border-t border-border px-4 py-3 text-xs text-muted-foreground sm:block">
          {canCreate
            ? 'Raccourcis : T aujourd’hui, M mois, W semaine, D jour, C créer, flèches gauche et droite pour naviguer. Dans les vues Semaine et Jour, glissez sur la grille pour créer un créneau.'
            : 'Raccourcis : T aujourd’hui, M mois, W semaine, D jour, flèches gauche et droite pour naviguer.'}
        </p>
      </Card>

      <AnimatePresence>
        {composer && <ComposeModal key="composer" initial={composer} calendars={calendars} onClose={closeComposer} onSubmit={create} />}
      </AnimatePresence>
      <AnimatePresence>
        {selected && <DetailDrawer key="drawer" selection={selected} onClose={closeSelected} />}
      </AnimatePresence>
    </MotionConfig>
  );
}
