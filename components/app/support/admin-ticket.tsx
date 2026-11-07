'use client';

import { useActionState, useEffect, useRef } from 'react';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { adminReplyAction, adminStatusAction } from '@/app/(app)/dashboard/fondateur/support/actions';
import type { SupportStatus } from '@/lib/db/schema';

type Message = { id: number; author: 'utilisateur' | 'support' | 'assistant'; body: string; createdAt: string };
const AUTHORS = { utilisateur: 'Prestataire', support: 'Équipe Aumatly', assistant: 'Assistant Aumatly' } as const;
const STATUS_OPTIONS: [SupportStatus, string][] = [
  ['nouveau', 'Nouveau'], ['en_attente', 'En attente'], ['en_cours', 'En cours'], ['attente_utilisateur', 'En attente de l’utilisateur'], ['resolu', 'Résolu'],
];

/** Une demande vue depuis l'espace fondateur : conversation, état, réponse. */
export function AdminTicket({ ticket, messages }: {
  ticket: { id: number; subject: string; status: SupportStatus; team: string; email: string | null; page: string | null };
  messages: Message[];
}) {
  const [state, action] = useActionState(adminReplyAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.success) form.current?.reset(); }, [state]);
  return (
    <section aria-label={`Demande n° ${ticket.id}`} className="min-w-0 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{ticket.subject}</h2>
        <p className="text-muted-foreground text-xs break-words">N° {ticket.id} · {ticket.team}{ticket.email ? ` · ${ticket.email}` : ''}{ticket.page ? ` · depuis ${ticket.page}` : ''}</p>
      </div>
      <form action={adminStatusAction} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="ticketId" value={ticket.id} />
        <div className="space-y-1">
          <Label htmlFor={`etat-${ticket.id}`} className="text-xs">État</Label>
          <Select id={`etat-${ticket.id}`} name="status" defaultValue={ticket.status}>{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
        </div>
        <SubmitButton variant="outline" size="sm" pendingLabel="…">Changer l’état</SubmitButton>
      </form>
      <ol className="space-y-3" aria-label="Conversation">
        {messages.map((message) => (
          <li key={message.id} className={`rounded-2xl border px-4 py-3 ${message.author === 'support' ? 'bg-muted/40' : 'bg-card'}`}>
            <p className="text-muted-foreground mb-1 text-xs">{AUTHORS[message.author]} · {new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(message.createdAt))}</p>
            <p className="text-sm whitespace-pre-line">{message.body}</p>
          </li>
        ))}
      </ol>
      <form ref={form} action={action} className="space-y-2">
        <input type="hidden" name="ticketId" value={ticket.id} />
        <Label htmlFor={`reponse-${ticket.id}`}>Répondre</Label>
        <Textarea id={`reponse-${ticket.id}`} name="message" required rows={4} maxLength={5000} />
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`apres-${ticket.id}`} className="text-xs">Puis passer à</Label>
            <Select id={`apres-${ticket.id}`} name="status" defaultValue="attente_utilisateur">{STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
          </div>
          <SubmitButton pendingLabel="Envoi…">Envoyer la réponse</SubmitButton>
        </div>
        {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
        {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
      </form>
    </section>
  );
}
