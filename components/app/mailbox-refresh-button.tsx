'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { refreshMailboxAction, type RefreshState } from '@/app/(app)/dashboard/emails/refresh-action';

const POLL_MS = 3000;
const MAX_POLLS = 20;

/**
 * « Actualiser » le tri Gmail. Le tri reste automatique ; après un clic, la page se recharge toutes les 3 secondes
 * jusqu'à ce que le « dernier passage » change (au plus une minute).
 */
export function MailboxRefreshButton({ lastSyncAt, className }: { lastSyncAt: string | null; className?: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<RefreshState, FormData>(refreshMailboxAction, {});
  const [waiting, setWaiting] = useState(false);
  const startedFrom = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setWaiting(false);
  };

  useEffect(() => {
    if (state.tone !== 'ok' || !state.at) return;
    startedFrom.current = lastSyncAt;
    setWaiting(true);
    let polls = 0;
    timer.current = setInterval(() => {
      polls += 1;
      router.refresh();
      if (polls >= MAX_POLLS) stop();
    }, POLL_MS);
    return () => { if (timer.current) clearInterval(timer.current); };
    // Seul un nouveau clic relance l'attente.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.at]);

  useEffect(() => {
    if (waiting && lastSyncAt && lastSyncAt !== startedFrom.current) stop();
  }, [lastSyncAt, waiting]);

  const busy = pending || waiting;
  return (
    <form action={action} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <Button type="submit" variant="outline" disabled={busy} aria-busy={busy}>
        <RefreshCw className={cn(busy && 'animate-spin')} aria-hidden="true" />
        {busy ? 'Actualisation…' : 'Actualiser'}
      </Button>
      <span role="status" aria-live="polite" className={cn('text-sm', state.tone === 'warning' ? 'text-amber-600' : 'text-muted-foreground')}>
        {waiting ? 'Tri en cours, la page se met à jour toute seule.' : state.text}
      </span>
    </form>
  );
}
