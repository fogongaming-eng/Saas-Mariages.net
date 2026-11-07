'use client';

import * as React from 'react';
import { useActionState } from 'react';
import Link from 'next/link';
import { CalendarClock, Mail, MapPin, Phone, Send, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { addFeedbackAction, type ProductionState } from '@/app/(app)/dashboard/taches/production-actions';
import type { TaskDetail } from '@/lib/production/service';
import { cn } from '@/lib/utils';

const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
export const longDay = (value: string | null) => value
  ? new Date(`${value}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
  : null;
export const moment = (value: string) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

/** Onglet « Client » d'une tâche : qui, quand, où, comment le joindre, et ce qu'il a demandé. */
export function TaskClientPanel({ client }: { client: TaskDetail['client'] }) {
  if (!client) return <p className="text-muted-foreground text-sm">Cette tâche n’est rattachée à aucun client.</p>;
  return (
    <div className="space-y-4 text-sm">
      <p className="text-lg font-semibold"><Link href={`/dashboard/demandes/${client.id}`} className="underline-offset-4 hover:underline">{client.coupleName}</Link></p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {client.weddingDate && <li className="flex items-center gap-2"><CalendarClock className="text-muted-foreground size-4 shrink-0" aria-hidden />Événement le {longDay(client.weddingDate)}</li>}
        {client.location && <li className="flex items-center gap-2"><MapPin className="text-muted-foreground size-4 shrink-0" aria-hidden />{client.location}</li>}
        {client.guests && <li className="flex items-center gap-2"><Users className="text-muted-foreground size-4 shrink-0" aria-hidden />{client.guests} invités</li>}
        {client.phone && <li className="flex items-center gap-2"><Phone className="text-muted-foreground size-4 shrink-0" aria-hidden /><a href={`tel:${client.phone}`} className="underline-offset-4 hover:underline">{client.phone}</a></li>}
        {client.email && <li className="flex min-w-0 items-center gap-2"><Mail className="text-muted-foreground size-4 shrink-0" aria-hidden /><span className="break-all">{client.email}</span></li>}
      </ul>
      {client.message && <div className="space-y-1"><p className="text-muted-foreground text-xs">Sa demande</p><p className="whitespace-pre-wrap">{client.message}</p></div>}
      {client.notes && <div className="space-y-1"><p className="text-muted-foreground text-xs">Notes</p><p className="whitespace-pre-wrap">{client.notes}</p></div>}
    </div>
  );
}

/** Onglet « Devis » : les lignes du devis rattaché (quantités et montants du catalogue, jamais de l'IA). */
export function TaskQuotePanel({ quote }: { quote: TaskDetail['quote'] }) {
  if (!quote) return <p className="text-muted-foreground text-sm">Aucun devis rattaché à cette tâche.</p>;
  return (
    <div className="space-y-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Devis n° {quote.id}</span>
        <Badge variant={quote.status === 'SIGNÉ' ? 'success' : 'muted'}>{quote.status === 'SIGNÉ' ? 'Signé' : quote.status.toLowerCase()}</Badge>
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[20rem] text-left text-sm">
          <thead className="text-muted-foreground text-xs"><tr><th className="py-1 pr-2 font-medium">Ligne</th><th className="py-1 pr-2 font-medium">Quantité</th><th className="py-1 text-right font-medium">Montant HT</th></tr></thead>
          <tbody className="divide-y">
            {quote.lines.map((line, index) => (
              <tr key={`${line.priceItemId}-${index}`}>
                <td className="py-1.5 pr-2">{line.name}</td>
                <td className="py-1.5 pr-2 whitespace-nowrap">{line.quantity} {line.unit}</td>
                <td className="py-1.5 text-right whitespace-nowrap">{euros(line.quantity * line.unitPriceCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-right">Total TTC : <span className="font-semibold">{euros(quote.totalCents)}</span></p>
    </div>
  );
}

/**
 * Discussion d'une tâche : chacun répond dans le même fil (la personne qui réalise, celle qui l'a envoyée…). Chaque
 * message arrive en direct chez les autres, sur tous leurs appareils.
 */
export function TaskThread({ taskId, feedback, me, onSent }: { taskId: number; feedback: TaskDetail['feedback']; me: number; onSent?: () => void }) {
  const form = React.useRef<HTMLFormElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const [state, action] = useActionState<ProductionState, FormData>(async (previous, formData) => {
    const result = await addFeedbackAction(previous, formData);
    if (!result.error) {
      form.current?.reset();
      onSent?.();
    }
    return result;
  }, {});
  React.useEffect(() => { (list.current?.lastElementChild as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' }); }, [feedback.length]);
  return (
    <div className="space-y-4">
      {feedback.length === 0
        ? <p className="text-muted-foreground text-sm">Aucun message. Une question, une quantité à confirmer, une erreur dans le devis : écrivez-le ici, la personne concernée le reçoit en direct.</p>
        : (
          <ul ref={list} className="max-h-[22rem] space-y-2 overflow-y-auto pr-1">
            {feedback.map((row) => (
              <li key={row.id} className={cn('max-w-[85%] rounded-xl px-3 py-2 text-sm', row.authorId === me ? 'bg-primary/10 ml-auto' : 'bg-muted')}>
                <p className="text-muted-foreground text-xs">{row.authorId === me ? 'Vous' : row.author} · {moment(row.createdAt)}</p>
                <p className="whitespace-pre-wrap break-words">{row.body}</p>
              </li>
            ))}
          </ul>
        )}
      <form ref={form} action={action} className="space-y-2">
        <input type="hidden" name="taskId" value={taskId} />
        <Label htmlFor={`message-${taskId}`} className="sr-only">Écrire un message</Label>
        <Textarea id={`message-${taskId}`} name="body" rows={2} maxLength={2000} placeholder="Écrire un message…" required />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton size="sm"><Send /> Envoyer</SubmitButton>
          {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
        </div>
      </form>
    </div>
  );
}
