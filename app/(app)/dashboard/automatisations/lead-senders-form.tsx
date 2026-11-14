'use client';

import { useActionState } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { saveLeadSendersAction, type FormState } from '../actions';

/** Autres sources de demandes (Zankyou, formulaire du site, une entreprise partenaire…), en plus de Mariages.net. */
export function LeadSendersForm({ senders, canEdit }: { senders: string[]; canEdit: boolean }) {
  const [state, action] = useActionState<FormState, FormData>(saveLeadSendersAction, {});
  return (
    <form action={action} className="space-y-3 rounded-lg border bg-card p-3 sm:p-4">
      <div className="space-y-1.5">
        <Label htmlFor="senders">Un domaine (exemple.fr) ou une adresse par ligne</Label>
        <Textarea id="senders" name="senders" rows={3} defaultValue={senders.join('\n')} placeholder={'zankyou.fr\nformulaire@mon-site.fr'} disabled={!canEdit} aria-describedby="senders-detail" />
        <p id="senders-detail" className="text-muted-foreground text-xs">Leurs e-mails sont classés en « Demandes » et ajoutés à Aumatly.</p>
      </div>
      {state.error && <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>}
      {state.success && <p className="bg-success/10 text-success rounded-lg px-3 py-2.5 text-sm" role="status">{state.success}</p>}
      {canEdit && <SubmitButton size="sm" variant="outline">Enregistrer</SubmitButton>}
    </form>
  );
}
