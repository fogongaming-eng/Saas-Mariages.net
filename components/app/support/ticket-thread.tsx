'use client';

import { useActionState, useEffect, useRef, useTransition } from 'react';
import { CheckCircle2, LifeBuoy, Sparkles, UserRound } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { closeTicketAction, replyTicketAction } from '@/app/(app)/dashboard/aide/actions';
import { STATUS_VARIANTS } from '@/components/app/support/help-center';
import type { SupportStatus } from '@/lib/db/schema';
import { cn } from '@/lib/utils';

type Message = { id: number; author: 'utilisateur' | 'support' | 'assistant'; body: string; createdAt: string };

const AUTHORS = {
  utilisateur: { label: 'Vous', icon: UserRound },
  support: { label: 'Équipe Aumatly', icon: LifeBuoy },
  assistant: { label: 'Assistant Aumatly', icon: Sparkles },
} as const;

/** La conversation d'une demande d'assistance, avec son état, la réponse du prestataire et « C'est réglé ». */
export function TicketThread({ ticket, messages }: { ticket: { id: number; status: SupportStatus }; messages: Message[] }) {
  const [state, action] = useActionState(replyTicketAction, {});
  const [closing, startClosing] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.success) form.current?.reset(); }, [state]);
  const status = STATUS_VARIANTS[ticket.status];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={status.variant}>{status.label}</Badge>
        {ticket.status !== 'resolu' && (
          <Button type="button" variant="ghost" size="sm" disabled={closing} onClick={() => startClosing(async () => { await closeTicketAction(ticket.id); })}>
            <CheckCircle2 /> C’est réglé
          </Button>
        )}
      </div>
      <ol className="space-y-3" aria-label="Conversation">
        {messages.map((message) => {
          const author = AUTHORS[message.author];
          const Icon = author.icon;
          return (
            <li key={message.id} className={cn('rounded-2xl border px-4 py-3', message.author === 'utilisateur' ? 'bg-muted/40' : 'bg-card')}>
              <p className="text-muted-foreground mb-1 flex items-center gap-2 text-xs">
                <Icon className="size-3.5" aria-hidden /> {author.label} · {new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(message.createdAt))}
              </p>
              <p className="text-sm leading-relaxed whitespace-pre-line">{message.body}</p>
            </li>
          );
        })}
      </ol>
      <form ref={form} action={action} className="space-y-2">
        <input type="hidden" name="ticketId" value={ticket.id} />
        <Label htmlFor="assistance-reponse">{ticket.status === 'resolu' ? 'Rouvrir avec un message' : 'Votre réponse'}</Label>
        <Textarea id="assistance-reponse" name="message" required maxLength={5000} rows={3} />
        {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
        {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
        <SubmitButton pendingLabel="Envoi…">Envoyer</SubmitButton>
      </form>
    </div>
  );
}
