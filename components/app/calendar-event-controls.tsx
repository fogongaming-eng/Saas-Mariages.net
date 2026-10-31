'use client';

import { useActionState } from 'react';
import { Trash2 } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  deleteGoogleCalendarEventAction,
  updateGoogleCalendarEventAction,
  type CalendarActionState,
} from '@/app/(app)/dashboard/agenda/actions';

type Event = {
  id: string; destinationId: number; summary: string; day: string; location: string | null;
  /** "HH:MM" pour un créneau ; vide pour un événement sur toute la journée. */
  startTime: string | null; endTime: string | null;
};

function ActionNotice({ state }: { state: CalendarActionState }) {
  return (
    <div aria-live="polite" className="space-y-1 text-xs">
      {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="text-success">{state.success}</p>}
    </div>
  );
}

export function GoogleCalendarEventEditor({ event }: { event: Event }) {
  const [updateState, updateAction] = useActionState(updateGoogleCalendarEventAction, {});
  const [deleteState, deleteAction] = useActionState(deleteGoogleCalendarEventAction, {});
  const key = event.id.replace(/[^a-zA-Z0-9_-]/g, '-');

  return (
    <div className="grid min-w-0 gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,1fr)_160px_110px_110px_minmax(0,1fr)_auto_auto] md:items-end">
      <form action={updateAction} className="contents">
        <input type="hidden" name="eventId" value={event.id} />
        <input type="hidden" name="destinationId" value={event.destinationId} />
        <div className="space-y-1.5"><Label htmlFor={`event-title-${key}`}>Titre</Label><Input id={`event-title-${key}`} name="summary" defaultValue={event.summary} maxLength={200} required /></div>
        <div className="space-y-1.5"><Label htmlFor={`event-day-${key}`}>Date</Label><Input id={`event-day-${key}`} name="day" type="date" defaultValue={event.day} required /></div>
        <div className="space-y-1.5"><Label htmlFor={`event-start-${key}`}>Début</Label><Input id={`event-start-${key}`} name="startTime" type="time" defaultValue={event.startTime ?? ''} /></div>
        <div className="space-y-1.5"><Label htmlFor={`event-end-${key}`}>Fin</Label><Input id={`event-end-${key}`} name="endTime" type="time" defaultValue={event.endTime ?? ''} /></div>
        <div className="space-y-1.5"><Label htmlFor={`event-location-${key}`}>Lieu</Label><Input id={`event-location-${key}`} name="location" defaultValue={event.location ?? ''} maxLength={200} /></div>
        <SubmitButton variant="outline">Enregistrer</SubmitButton>
      </form>
      <form action={deleteAction}>
        <input type="hidden" name="eventId" value={event.id} />
        <input type="hidden" name="destinationId" value={event.destinationId} />
        <Button type="submit" variant="outline" size="icon" title="Supprimer de Google Agenda" aria-label="Supprimer de Google Agenda"><Trash2 /></Button>
        <ActionNotice state={deleteState} />
      </form>
      <div className="md:col-span-full"><ActionNotice state={updateState} /></div>
    </div>
  );
}
