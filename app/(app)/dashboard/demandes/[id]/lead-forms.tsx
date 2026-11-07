'use client';

import { useActionState, useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Mail, Repeat, Send, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { STATUS_META } from '@/components/app/lead-status';
import { LEAD_STATUSES, type Lead, type LeadMessage, type Template } from '@/lib/db/schema';
import {
  addReceivedMessageAction, applyTemplateAction, discardDraftAction, generateDraftAction, sendDraftAction, updateLeadAction, updateStatusAction,
  type FormState,
} from '../../actions';

function Feedback({ state }: { state: FormState }) {
  if (state.error) return (
    <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">
      {state.error} {state.quota && <Link href="/dashboard/abonnement" className="font-medium underline">Voir les forfaits</Link>}
    </p>
  );
  if (state.success) return <p className="bg-success/10 text-success rounded-lg px-3 py-2.5 text-sm" role="status">{state.success}</p>;
  return null;
}

export function AiPanel({ leadId, templates, aiReady, mode, hasDraft }: { leadId: number; templates: Template[]; aiReady: boolean; mode: 'reponse' | 'relance'; hasDraft: boolean }) {
  const [state, action] = useActionState(generateDraftAction, {});
  const [templateState, templateAction] = useActionState(applyTemplateAction, {});
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="leadId" value={leadId} />
        <Input name="instruction" maxLength={500} placeholder="Consigne facultative : « propose un appel jeudi », « mentionne la formule Signature »…" disabled={!aiReady} />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton disabled={!aiReady} pendingLabel="Rédaction…">
            {mode === 'relance' ? <Repeat /> : <Sparkles />}
            {hasDraft ? 'Réécrire avec l’IA' : mode === 'relance' ? 'Rédiger la relance' : 'Rédiger la réponse'}
          </SubmitButton>
          <p className="text-muted-foreground text-xs">
            {mode === 'relance' ? 'Le client n’a pas répondu à votre dernier message : l’IA prépare une relance.' : 'L’IA prépare une réponse à leur dernier message.'}
          </p>
        </div>
        {!aiReady && <p className="text-muted-foreground text-xs">L’IA de rédaction n’est pas disponible pour le moment : appliquez un modèle de réponse ci-dessous ou écrivez votre réponse.</p>}
        <Feedback state={state} />
        {state.checks && state.checks.length > 0 && (
          <div className="bg-accent/60 rounded-lg p-3 text-sm">
            <p className="text-accent-foreground mb-1 font-medium">À vérifier avant l’envoi</p>
            <ul className="text-accent-foreground list-disc space-y-0.5 pl-5">{state.checks.map((check) => <li key={check}>{check}</li>)}</ul>
          </div>
        )}
      </form>
      {templates.length > 0 && (
        <form action={templateAction} className="flex flex-col gap-2 border-t pt-4 sm:flex-row">
          <input type="hidden" name="leadId" value={leadId} />
          <div className="flex-1"><Select name="templateId" aria-label="Modèle">{templates.map((template) => <option key={template.id} value={template.id}>{template.name}{template.kind === 'relance' ? ' (relance)' : ''}</option>)}</Select></div>
          <SubmitButton variant="outline"><FileText /> Utiliser ce modèle</SubmitButton>
        </form>
      )}
      <Feedback state={templateState} />
    </div>
  );
}

export function DraftComposer({ leadId, draft, canSendDirect, hasEmail, mariages }: { leadId: number; draft: LeadMessage; canSendDirect: boolean; hasEmail: boolean; mariages?: { status: string | null; note: string | null } | null }) {
  const [state, action] = useActionState(sendDraftAction, {});
  useEffect(() => { if (state.mailto) window.location.href = state.mailto; }, [state.mailto]);
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="leadId" value={leadId} />
        <Input name="subject" defaultValue={draft.subject ?? ''} aria-label="Objet" className="font-medium" />
        <Textarea name="body" defaultValue={draft.body} rows={14} aria-label="Message" className="leading-relaxed" />
        <Feedback state={state} />
        <div className="flex flex-wrap gap-2">
          {mariages && <SubmitButton name="via" value="mariages" pendingLabel="Validation…" disabled={mariages.status === 'en_cours'}><Send /> Valider et envoyer sur Mariages.net</SubmitButton>}
          {canSendDirect && hasEmail && <SubmitButton name="via" value="aumatly" variant={mariages ? 'outline' : 'default'} pendingLabel="Envoi…"><Send /> Envoyer par e-mail</SubmitButton>}
          <SubmitButton name="via" value="manuel" variant={(canSendDirect && hasEmail) || mariages ? 'outline' : 'default'}><Mail /> {hasEmail ? 'Ouvrir dans ma messagerie' : 'Marquer comme envoyé'}</SubmitButton>
        </div>
        {mariages?.note && <p className="text-muted-foreground text-xs" role="status">{mariages.note}</p>}
      </form>
      <form action={discardDraftAction}>
        <input type="hidden" name="leadId" value={leadId} />
        <button type="submit" className="text-muted-foreground hover:text-destructive inline-flex items-center gap-1.5 text-xs"><Trash2 className="size-3.5" /> Supprimer le brouillon</button>
      </form>
    </div>
  );
}

export function ReceivedForm({ leadId }: { leadId: number }) {
  const [state, action] = useActionState(addReceivedMessageAction, {});
  const [open, setOpen] = useState(false);
  if (!open) return <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>+ Ajouter une réponse du client</Button>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <Textarea name="body" rows={5} placeholder="Collez la réponse reçue du client" required />
      <Feedback state={state} />
      <div className="flex gap-2"><SubmitButton size="sm">Ajouter</SubmitButton><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button></div>
    </form>
  );
}

export function StatusForm({ lead }: { lead: Lead }) {
  const [state, action] = useActionState(updateStatusAction, {});
  const [status, setStatus] = useState(lead.status);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="leadId" value={lead.id} />
      <Select name="status" value={status} onChange={(event) => setStatus(event.target.value as Lead['status'])} aria-label="Statut">
        {LEAD_STATUSES.map((value) => <option key={value} value={value}>{STATUS_META[value].label}</option>)}
      </Select>
      {status === 'gagne' && <div className="space-y-2"><Label htmlFor="signedAmount">Montant signé (€)</Label><Input id="signedAmount" name="signedAmount" inputMode="numeric" defaultValue={lead.signedAmount ?? ''} /></div>}
      <Feedback state={state} />
      <SubmitButton size="sm" variant="outline" className="w-full">Mettre à jour</SubmitButton>
    </form>
  );
}

export function LeadInfoForm({ lead }: { lead: Lead }) {
  const [state, action] = useActionState(updateLeadAction, {});
  const field = (name: keyof Lead, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5"><Label htmlFor={name} className="text-muted-foreground text-xs">{label}</Label><Input id={name} name={name} defaultValue={(lead[name] as string | number | null) ?? ''} {...props} /></div>
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="leadId" value={lead.id} />
      {field('coupleName', 'Client', { required: true })}
      {field('email', 'E-mail', { type: 'email' })}
      {field('phone', 'Téléphone', { type: 'tel' })}
      {field('weddingDate', 'Date du mariage', { type: 'date' })}
      {field('location', 'Lieu')}
      <div className="grid grid-cols-2 gap-3">{field('guests', 'Invités', { inputMode: 'numeric' })}{field('budget', 'Budget (€)', { inputMode: 'numeric' })}</div>
      <div className="space-y-1.5"><Label htmlFor="notes" className="text-muted-foreground text-xs">Notes internes</Label><Textarea id="notes" name="notes" rows={3} defaultValue={lead.notes ?? ''} /></div>
      <Feedback state={state} />
      <SubmitButton size="sm" variant="outline" className="w-full">Enregistrer</SubmitButton>
    </form>
  );
}
