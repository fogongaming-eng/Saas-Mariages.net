'use client';

import { useActionState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/submit-button';
import { addLeadToCalendarAction } from './actions';

export function AddToCalendarForm({ leadId, linked }: { leadId: number; linked: boolean }) {
  const [state, action] = useActionState(addLeadToCalendarAction, {});
  return (
    <div className="space-y-1">
      <form action={action}>
        <input type="hidden" name="leadId" value={leadId} />
        <SubmitButton size="sm" variant="outline"><CalendarPlus /> {linked ? 'Mettre à jour Google Agenda' : 'Ajouter à Google Agenda'}</SubmitButton>
      </form>
      {state.error && <p role="alert" className="text-destructive text-xs">{state.error}</p>}
      {state.success && <p role="status" className="text-success text-xs">{state.success}</p>}
      {state.url && <Button asChild size="sm" variant="link" className="h-auto p-0"><a href={state.url} target="_blank" rel="noreferrer">Ouvrir l’événement Google</a></Button>}
    </div>
  );
}
