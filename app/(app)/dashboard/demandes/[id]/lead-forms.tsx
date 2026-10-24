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

export function AiPanel({ leadId, templates, aiReady, followUpDue }: { leadId: number; templates: Template[]; aiReady: boolean; followUpDue: boolean }) {
  const [state, action] = useActionState(generateDraftAction, {});
  const [templateState, templateAction] = useActionState(applyTemplateAction, {});
  return (
    <div className="space-y-4">
      <form action={action} className="space-y-3">
        <input type="hidden" name="leadId" value={leadId} />
        <Input name="instruction" maxLength={500} placeholder="Consigne facultative : « propose un appel jeudi », « mentionne la formule Signature »…" disabled={!aiReady} />
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="mode" value="reponse" disabled={!aiReady} pendingLabel="Rédaction…"><Sparkles /> Rédiger une réponse</SubmitButton>
          <SubmitButton name="mode" value="relance" variant={followUpDue ? 'gold' : 'outline'} disabled={!aiReady} pendingLabel="Rédaction…"><Repeat /> Rédiger une relance</SubmitButton>
        </div>
        {!aiReady && (
          <p className="text-muted-foreground text-xs">
            {process.env.NODE_ENV === 'production'
              ? 'La rédaction par l’IA n’est pas encore activée : partez de l’un de vos modèles ci-dessous.'
              : 'IA non configurée : renseignez OLLAMA_MODEL, OPENROUTER_API_KEY ou ANTHROPIC_API_KEY dans .env, puis relancez.'}
          </p>
        )}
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

export function DraftComposer({ leadId, draft, canSendDirect, hasEmail, viaGmail = false, quote = null }: { leadId: number; draft: LeadMessage; canSendDirect: boolean; hasEmail: boolean; viaGmail?: boolean; quote?: { id: number; number: string } | null }) {
  const [state, action] = useActionState(sendDraftAction, {});
  useEffect(() => { if (state.mailto) window.location.href = state.mailto; }, [state.mailto]);
  return (
    <div className="space-y-3">
      <form action={action} className="space-y-3">
        <input type="hidden" name="leadId" value={leadId} />
        <Input name="subject" defaultValue={draft.subject ?? ''} aria-label="Objet" className="font-medium" />
        <Textarea name="body" defaultValue={draft.body} rows={14} aria-label="Message" className="leading-relaxed" />
        {quote && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="quoteId" value={quote.id} defaultChecked className="accent-primary size-4" />
            Joindre le devis {quote.number} (Word)
            {!canSendDirect && <span className="text-muted-foreground text-xs">— téléchargez-le et joignez-le dans votre messagerie</span>}
          </label>
        )}
        <Feedback state={state} />
        <div className="flex flex-wrap gap-2">
          {canSendDirect && hasEmail && <SubmitButton name="via" value="aumatly" pendingLabel="Envoi…"><Send /> {viaGmail ? 'Envoyer depuis mon Gmail' : 'Envoyer'}</SubmitButton>}
          <SubmitButton name="via" value="manuel" variant={canSendDirect && hasEmail ? 'outline' : 'default'}><Mail /> {hasEmail ? 'Ouvrir dans ma messagerie' : 'Marquer comme envoyé'}</SubmitButton>
        </div>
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
  if (!open) return <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>+ Ajouter une réponse du couple</Button>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="leadId" value={leadId} />
      <Textarea name="body" rows={5} placeholder="Collez la réponse reçue du couple" required />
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
      {field('coupleName', 'Couple', { required: true })}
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
