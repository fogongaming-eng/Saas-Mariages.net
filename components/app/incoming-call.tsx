'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { PhoneIncoming, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Call = {
  id: number;
  state: 'sonne' | 'decroche' | 'termine';
  number: string;
  display: string;
  at: string;
  caller: { leadId: number; name: string; label: string; url: string } | null;
};

/**
 * Quand le téléphone relié sonne, l'espace web ouvert sur l'ordinateur affiche l'appel : le numéro,
 * le nom du couple en gris et « Voir plus ». Vérifié toutes les 4 secondes, seulement onglet visible.
 */
export function IncomingCall() {
  const [call, setCall] = useState<Call | null>(null);
  const [ended, setEnded] = useState(false);
  const since = useRef(new Date().toISOString());
  const dismissed = useRef(new Set<string>());

  useEffect(() => {
    let stopped = false;
    async function poll() {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch(`/api/appels/direct?depuis=${encodeURIComponent(since.current)}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = (await response.json()) as { calls: Call[]; now: string };
        since.current = data.now;
        if (stopped || data.calls.length === 0) return;
        // Les événements arrivent du plus récent au plus ancien.
        const ring = data.calls.find((item) => item.state === 'sonne');
        const end = data.calls.find((item) => item.state === 'termine');
        if (ring && !dismissed.current.has(`${ring.number}-${ring.id}`)) {
          setCall(ring);
          setEnded(Boolean(end && end.number === ring.number && end.id > ring.id));
          if ('Notification' in window && Notification.permission === 'granted' && document.hidden === false) {
            new Notification(ring.caller ? `Appel de ${ring.caller.name}` : 'Appel entrant', { body: [ring.display, ring.caller?.label].filter(Boolean).join(' · '), tag: `appel-${ring.id}` });
          }
        } else if (end) {
          setCall((current) => {
            if (current && current.number === end.number) setEnded(true);
            return current;
          });
        }
      } catch {
        // hors ligne : on réessaie au prochain passage
      }
    }
    const timer = setInterval(poll, 4000);
    document.addEventListener('visibilitychange', poll);
    return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', poll); };
  }, []);

  useEffect(() => {
    if (!ended) return;
    const timer = setTimeout(() => setCall(null), 15000);
    return () => clearTimeout(timer);
  }, [ended, call]);

  if (!call) return null;
  const close = () => { dismissed.current.add(`${call.number}-${call.id}`); setCall(null); };
  const more = call.caller ? `/dashboard/demandes/${call.caller.leadId}` : `/dashboard/appel?numero=${encodeURIComponent(call.number)}`;

  return (
    <div role="status" aria-live="polite" className="bg-card fixed right-4 bottom-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${ended ? 'bg-muted text-muted-foreground' : 'bg-primary/10 text-primary animate-pulse'}`}><PhoneIncoming className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">{ended ? 'Appel terminé' : 'Appel entrant sur votre téléphone'}</p>
          <p className="text-lg font-semibold tabular-nums">{call.display}</p>
          {call.caller ? (
            <>
              <p className="text-muted-foreground truncate">{call.caller.name}</p>
              <p className="text-muted-foreground truncate text-xs">{call.caller.label}</p>
            </>
          ) : <p className="text-muted-foreground text-sm">Numéro inconnu dans vos demandes</p>}
        </div>
        <button type="button" onClick={close} aria-label="Fermer" className="text-muted-foreground hover:text-foreground rounded-md p-1"><X className="size-4" /></button>
      </div>
      <Button asChild size="sm" className="mt-3 w-full" onClick={close}><Link href={more}>{call.caller ? 'Voir plus' : 'Créer ou chercher la demande'}</Link></Button>
    </div>
  );
}
