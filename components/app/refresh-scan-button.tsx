'use client';

import { useActionState } from 'react';
import { RefreshCw } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { refreshMailboxScanAction, type RefreshScanState } from '@/app/(app)/dashboard/automatisations/actions';

export function RefreshScanButton({ label = 'Rafraîchir le scan' }: { label?: string }) {
  const [state, action] = useActionState<RefreshScanState, FormData>(refreshMailboxScanAction, {});

  return (
    <div className="space-y-2">
      <form action={action} className="inline-flex">
        <SubmitButton variant="outline" size="sm" pendingLabel="Scan en cours…">
          <RefreshCw /> {label}
        </SubmitButton>
      </form>
      {state.error && <p className="text-destructive text-xs" role="alert">{state.error}</p>}
      {state.success && <p className="text-success text-xs" role="status">{state.success}</p>}
    </div>
  );
}