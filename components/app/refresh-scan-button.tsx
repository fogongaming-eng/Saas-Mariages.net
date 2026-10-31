'use client';

import { useActionState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import {
  refreshMailboxScanAction,
  type RefreshScanState,
} from '@/app/(app)/dashboard/automatisations/actions';

export function RefreshScanButton({
  label = 'Rafraîchir le scan',
}: {
  label?: string;
}) {
  const [state, action] = useActionState<RefreshScanState, FormData>(
    refreshMailboxScanAction,
    {}
  );

  return (
    <div className="p-8 bg-card rounded-3xl space-y-6">
      <form action={action} className="flex items-center gap-3">
        <SubmitButton
          variant="outline"
          size="sm"
          pendingLabel="Scan en cours…"
          className="rounded-full border border-border bg-background text-foreground hover:bg-muted"
        >
          <RefreshCw className="h-4 w-4" /> {label}
        </SubmitButton>
      </form>

      {state.error && (
        <p className="text-muted-foreground text-sm" role="alert">
          {state.error}
        </p>
      )}

      {state.success && (
        <p className="text-primary-foreground text-sm" role="status">
          {state.success}
        </p>
      )}
    </div>
  );
}
