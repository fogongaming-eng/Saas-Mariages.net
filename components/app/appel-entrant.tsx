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
  caller: { leadId: number; name: string; label: string } | null;
};

/**
 * Quand un téléphone relié sonne, l'espace web ouvert sur l'ordinateur affiche l'appel : le numéro, le nom du client
 * en gris et « Voir plus ». Rien n'est affiché tant qu'aucun appel réel n'a été signalé. Vérifié toutes les 4 secondes,
 * seulement quand l'onglet est visible. La première vérification part de l'heure du serveur au rendu de la page (`since`),
 * jamais de l'horloge de l'ordinateur : en avance de quelques secondes, ou page hydratée après l'appel, elle faisait
 * manquer l'appel qui sonne juste après l'ouverture.
 */
export function IncomingCall({ since: serverNow }: { since: string }) {
  const [call, setCall] = useState<Call | null>(null);
  const [ended, setEnded] = useState(false);
  const since = useRef(serverNow);
  const dismissed = useRef(new Set<number>());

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
        // Du plus récent au plus ancien.
        const ring = data.calls.find((item) => item.state === 'sonne');
        const end = data.calls.find((item) => item.state === 'termine');
        if (ring && !dismissed.current.has(ring.id)) {
          setCall(ring);
          setEnded(Boolean(end && end.number === ring.number && end.id > ring.id));
        } else if (end) {
          setCall((current) => {
            if (current && current.number === end.number) setEnded(true);
            return current;
          });
        }
      } catch {
        // Hors ligne : nouvel essai au prochain passage.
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
  const close = () => { dismissed.current.add(call.id); setCall(null); };
  const more = call.caller ? `/dashboard/demandes/${call.caller.leadId}` : `/dashboard/demandes/nouvelle?mode=manuel`;

  return (
    <div role="status" aria-live="polite" aria-label="Appel entrant" className="bg-card fixed right-4 bottom-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${ended ? 'bg-muted text-muted-foreground' : 'bg-muted text-foreground animate-pulse'}`}><PhoneIncoming className="size-5" aria-hidden /></span>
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
        <button type="button" onClick={close} aria-label="Fermer l’alerte d’appel" className="text-muted-foreground hover:text-foreground rounded-md p-1"><X className="size-4" /></button>
      </div>
      <Button asChild size="sm" className="mt-3 w-full" onClick={close}><Link href={more}>{call.caller ? 'Voir plus' : 'Créer la demande'}</Link></Button>
    </div>
  );
}
