'use client';

import { useActionState } from 'react';
import { Trash2 } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  createGoogleCalendarEventAction,
  deleteGoogleCalendarEventAction,
  updateGoogleCalendarEventAction,
  type CalendarActionState,
} from '@/app/(app)/dashboard/agenda/actions';

type Destination = { id: number; email: string };
type Event = { id: string; destinationId: number; summary: string; day: string; location: string | null };

function ActionNotice({ state }: { state: CalendarActionState }) {
  return (
    <div aria-live="polite" className="space-y-1 text-xs">
      {state.error && <p role="alert" className="text-destructive">{state.error}</p>}
      {state.success && <p role="status" className="text-success">{state.success}</p>}
    </div>
  );
}

export function CreateGoogleCalendarEventForm({ destinations, day, requestKey }: { destinations: Destination[]; day: string; requestKey: string }) {
  const [state, action] = useActionState(createGoogleCalendarEventAction, {});
  if (!destinations.length) return <p className="text-muted-foreground text-sm">Connectez Google Agenda pour créer et synchroniser des événements.</p>;

  return (
    <form action={action} className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px_220px_auto] md:items-end">
      <input type="hidden" name="requestKey" value={requestKey} />
      <div className="space-y-1.5"><Label htmlFor="calendar-event-title">Titre</Label><Input id="calendar-event-title" name="summary" maxLength={200} required placeholder="Rendez-vous client" /></div>
      <div className="space-y-1.5"><Label htmlFor="calendar-event-day">Date</Label><Input id="calendar-event-day" name="day" type="date" defaultValue={day} required /></div>
      <div className="space-y-1.5"><Label htmlFor="calendar-event-location">Lieu</Label><Input id="calendar-event-location" name="location" maxLength={200} placeholder="Facultatif" /></div>
      <div className="space-y-1.5"><Label htmlFor="calendar-event-account">Compte Google</Label><select id="calendar-event-account" name="destinationId" required className="border-input h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm">{destinations.map((destination) => <option key={destination.id} value={destination.id}>{destination.email}</option>)}</select></div>
      <SubmitButton><span>Créer</span></SubmitButton>
      <div className="md:col-span-full"><ActionNotice state={state} />{state.url && <a className="text-primary text-xs underline" href={state.url} target="_blank" rel="noreferrer">Ouvrir dans Google Agenda</a>}</div>
    </form>
  );
}

export function GoogleCalendarEventEditor({ event }: { event: Event }) {
  const [updateState, updateAction] = useActionState(updateGoogleCalendarEventAction, {});
  const [deleteState, deleteAction] = useActionState(deleteGoogleCalendarEventAction, {});
  const key = event.id.replace(/[^a-zA-Z0-9_-]/g, '-');

  return (
    <div className="grid min-w-0 gap-3 rounded-md border p-3 md:grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)_auto_auto] md:items-end">
      <form action={updateAction} className="contents">
        <input type="hidden" name="eventId" value={event.id} />
        <input type="hidden" name="destinationId" value={event.destinationId} />
        <div className="space-y-1.5"><Label htmlFor={`event-title-${key}`}>Titre</Label><Input id={`event-title-${key}`} name="summary" defaultValue={event.summary} maxLength={200} required /></div>
        <div className="space-y-1.5"><Label htmlFor={`event-day-${key}`}>Date</Label><Input id={`event-day-${key}`} name="day" type="date" defaultValue={event.day} required /></div>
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
