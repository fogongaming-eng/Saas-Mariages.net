'use client';

import { Loader2 } from 'lucide-react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';

/** Bouton d'envoi qui affiche l'attente pendant une action serveur. */
export function SubmitButton({ children, pendingLabel = 'Un instant…', ...props }: React.ComponentProps<typeof Button> & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" {...props} disabled={pending || props.disabled}>
      {pending ? <><Loader2 className="animate-spin" />{pendingLabel}</> : children}
    </Button>
  );
}
