'use client';

import * as React from 'react';
import Link from 'next/link';
import { Bell, X } from 'lucide-react';
import { markTeamEventsReadAction, teamEventsAction } from '@/app/(app)/dashboard/taches/production-actions';
import type { TeamEvent } from '@/lib/production/service';
import { cn } from '@/lib/utils';

type Flux = { unread: number; open: () => Promise<TeamEvent[]> };
const FluxContext = React.createContext<Flux | null>(null);

/** Nom de l'évènement de page envoyé à chaque indication reçue : les pages concernées se rafraîchissent. */
export const TEAM_EVENT = 'aumatly:equipe';
/** Confirmation locale (ex. « prévue lundi 14 juin… ») affichée en bulle, même si le formulaire disparaît de la page. */
export const NOTICE_EVENT = 'aumatly:avis';

type Bubble = { id: string; title: string; body: string | null; href: string | null };

/** Affiche une confirmation en bulle (depuis n'importe quel formulaire). */
export function announce(title: string, body?: string) {
  window.dispatchEvent(new CustomEvent(NOTICE_EVENT, { detail: { title, body: body ?? null } }));
}

const taskHref = (event: Pick<TeamEvent, 'taskId'>) => event.taskId ? `/dashboard/agenda/taches?tache=${event.taskId}` : '/dashboard/agenda/taches';

/**
 * Indications de l'équipe en direct, sur chaque appareil du membre : un compteur sur la cloche, une petite bulle quand
 * une tâche arrive, et un signal pour que la page ouverte se mette à jour d'elle-même.
 */
export function TeamFluxProvider({ initialUnread, children }: { initialUnread: number; children: React.ReactNode }) {
  const [unread, setUnread] = React.useState(initialUnread);
  const [bubbles, setBubbles] = React.useState<Bubble[]>([]);

  React.useEffect(() => {
    let last: number | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const show = (bubble: Bubble) => {
      setBubbles((list) => [...list.filter((item) => item.id !== bubble.id).slice(-2), bubble]);
      timers.push(setTimeout(() => setBubbles((list) => list.filter((item) => item.id !== bubble.id)), 9_000));
    };
    const receive = (event: TeamEvent) => {
      setUnread((count) => count + 1);
      show({ id: `equipe-${event.id}`, title: event.title, body: event.body, href: taskHref(event) });
      window.dispatchEvent(new CustomEvent(TEAM_EVENT, { detail: event }));
    };
    let notices = 0;
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<{ title: string; body: string | null }>).detail;
      if (detail?.title) show({ id: `avis-${++notices}`, title: detail.title, body: detail.body, href: null });
    };
    window.addEventListener(NOTICE_EVENT, onNotice);
    // Toutes les 4 s quand la page est affichée (30 s en arrière-plan) : une requête courte, rien ne reste ouvert.
    const poll = async () => {
      if (stopped) return;
      try {
        const response = await fetch(last === null ? '/api/flux' : `/api/flux?apres=${last}`, { cache: 'no-store' });
        if (response.ok) {
          const body = (await response.json()) as { events: TeamEvent[]; last: number };
          if (last !== null) body.events.forEach(receive);
          last = body.last;
        }
      } catch {
        // Hors ligne un instant : nouvel essai au prochain tour.
      }
      if (!stopped) timer = setTimeout(poll, document.visibilityState === 'visible' ? 4_000 : 30_000);
    };
    const wake = () => {
      if (document.visibilityState !== 'visible' || stopped) return;
      if (timer) clearTimeout(timer);
      void poll();
    };
    void poll();
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timers.forEach(clearTimeout);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener(NOTICE_EVENT, onNotice);
    };
  }, []);

  const open = React.useCallback(async () => {
    const events = await teamEventsAction();
    if (events.some((event) => !event.read)) {
      await markTeamEventsReadAction();
      setUnread(0);
    }
    return events;
  }, []);

  return (
    <FluxContext.Provider value={{ unread, open }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2">
        {bubbles.map((event) => (
          <div key={event.id} role="status" className="bg-card pointer-events-auto rounded-xl border p-3 text-sm shadow-xl">
            <div className="flex items-start gap-2">
              <Bell className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{event.title}</p>
                {event.body && <p className="text-muted-foreground line-clamp-2 text-xs">{event.body}</p>}
                {event.href && <Link href={event.href} className="text-primary mt-1 inline-block text-xs font-medium underline-offset-4 hover:underline">Voir la tâche</Link>}
              </div>
              <button type="button" aria-label="Fermer" onClick={() => setBubbles((list) => list.filter((item) => item.id !== event.id))} className="text-muted-foreground hover:text-foreground rounded p-0.5"><X className="size-3.5" /></button>
            </div>
          </div>
        ))}
      </div>
    </FluxContext.Provider>
  );
}

const when = (value: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

/** La cloche : combien d'indications non lues, et la liste des dernières. */
export function FluxBell({ className }: { className?: string }) {
  const flux = React.useContext(FluxContext);
  const [events, setEvents] = React.useState<TeamEvent[] | null>(null);
  const [shown, setShown] = React.useState(false);
  const panel = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!shown) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !panel.current?.contains(event.target as Node)) setShown(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [shown]);

  if (!flux) return null;
  const unread = flux.unread;
  return (
    <div ref={panel} className={cn('relative', className)}>
      <button
        type="button"
        aria-label={unread ? `Indications de l’équipe : ${unread} nouvelle${unread > 1 ? 's' : ''}` : 'Indications de l’équipe'}
        aria-expanded={shown}
        onClick={async () => {
          const next = !shown;
          setShown(next);
          if (next) setEvents(await flux.open());
        }}
        className="hover:bg-muted relative flex size-9 items-center justify-center rounded-xl"
      >
        <Bell className="size-4" aria-hidden />
        {unread > 0 && (
          <span className="bg-primary text-primary-foreground absolute -top-0.5 -right-0.5 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 font-semibold tabular-nums">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {shown && (
        <div className="bg-card absolute right-0 z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border p-2 shadow-xl">
          <p className="text-muted-foreground px-2 py-1 text-xs font-medium">Équipe</p>
          {events === null ? (
            <p className="text-muted-foreground px-2 py-3 text-sm">Chargement…</p>
          ) : events.length === 0 ? (
            <p className="text-muted-foreground px-2 py-3 text-sm">Rien de nouveau. Les tâches qu’on vous envoie et les retours arrivent ici, en direct.</p>
          ) : (
            <ul className="max-h-80 overflow-y-auto">
              {events.map((event) => (
                <li key={event.id}>
                  <Link href={taskHref(event)} onClick={() => setShown(false)} className="hover:bg-muted block rounded-lg px-2 py-2">
                    <p className={cn('text-sm', !event.read && 'font-semibold')}>{event.title}</p>
                    {event.body && <p className="text-muted-foreground line-clamp-2 text-xs">{event.body}</p>}
                    <p className="text-muted-foreground mt-0.5 text-[11px]">{when(event.createdAt)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
