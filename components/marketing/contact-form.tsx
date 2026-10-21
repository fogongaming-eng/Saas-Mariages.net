'use client';

import { useActionState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { sendContactMessage, type ContactState } from '@/app/(marketing)/contact-action';

export function ContactForm() {
  const [state, action] = useActionState<ContactState, FormData>(sendContactMessage, {});
  if (state.ok) {
    return (
      <div className="flex items-start gap-3 rounded-lg border bg-card p-6" role="status">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        <div><p className="font-medium">Message envoyé.</p><p className="text-muted-foreground mt-1 text-sm">Nous vous répondons par e-mail, en général dans la journée.</p></div>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2"><Label htmlFor="contact-name">Votre nom</Label><Input id="contact-name" name="name" required minLength={2} maxLength={100} autoComplete="name" /></div>
        <div className="space-y-2"><Label htmlFor="contact-email">Adresse e-mail</Label><Input id="contact-email" name="email" type="email" required maxLength={255} autoComplete="email" /></div>
      </div>
      <div className="space-y-2"><Label htmlFor="contact-message">Message</Label><Textarea id="contact-message" name="message" required minLength={10} maxLength={4000} rows={5} placeholder="Votre métier, votre question…" /></div>
      <div className="hidden" aria-hidden="true"><label>Site web <input name="site" tabIndex={-1} autoComplete="off" /></label></div>
      {state.error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>}
      <SubmitButton size="lg" pendingLabel="Envoi…">Envoyer</SubmitButton>
    </form>
  );
}
