'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Recharge les données de la page à intervalle régulier, le temps d'un travail de fond (2 minutes au plus). */
export function AutoRefresh({ everyMs = 4000, maxMs = 120_000 }: { everyMs?: number; maxMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > maxMs) clearInterval(timer);
      else router.refresh();
    }, everyMs);
    return () => clearInterval(timer);
  }, [router, everyMs, maxMs]);
  return null;
}
