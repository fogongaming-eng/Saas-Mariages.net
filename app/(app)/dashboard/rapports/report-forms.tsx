'use client';

import { useActionState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { adoptSuggestedAction, generateReportAction, saveCriteriaAction } from './actions';

function Notice({ state }: { state: { error?: string; success?: string } }) {
  return <>{state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}{state.success && <p className="text-success text-sm">{state.success}</p>}</>;
}

export function GenerateButton() {
  const [state, action] = useActionState(generateReportAction, {});
  return <form action={action} className="flex items-center gap-3"><SubmitButton><Sparkles /> Générer le rapport maintenant</SubmitButton><Notice state={state} /></form>;
}

export function AdoptButton() {
  const [state, action] = useActionState(adoptSuggestedAction, {});
  return <form action={action} className="flex items-center gap-3"><Button type="submit" variant="outline" size="sm">Adopter les objectifs proposés par l’IA</Button><Notice state={state} /></form>;
}

export function CriteriaForm({ targets, notes, canEdit }: { targets: { medianResponseHours: number; answeredWithin24hPct: number; winRatePct: number; unansweredOver24h: number }; notes: string; canEdit: boolean }) {
  const [state, action] = useActionState(saveCriteriaAction, {});
  const field = (name: string, label: string, value: number, step = '1') => (
    <div className="space-y-2"><Label htmlFor={name}>{label}</Label><Input id={name} name={name} type="number" min={0} step={step} defaultValue={value} disabled={!canEdit} /></div>
  );
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {field('medianResponseHours', 'Délai médian de réponse à ne pas dépasser (h)', targets.medianResponseHours, '0.5')}
        {field('answeredWithin24hPct', 'Demandes traitées sous 24 h (% minimum)', targets.answeredWithin24hPct)}
        {field('winRatePct', 'Taux de signature (% minimum)', targets.winRatePct)}
        {field('unansweredOver24h', 'Demandes sans réponse > 24 h (maximum)', targets.unansweredOver24h)}
      </div>
      <div className="space-y-2">
        <Label htmlFor="notes">Consignes pour l’IA (facultatif)</Label>
        <Textarea id="notes" name="notes" rows={3} defaultValue={notes} disabled={!canEdit} placeholder="Ex. Je privilégie les mariages de plus de 100 invités ; une demande hors Rhône-Alpes n’est pas une priorité." />
      </div>
      <Notice state={state} />
      <SubmitButton disabled={!canEdit}>Enregistrer les critères</SubmitButton>
    </form>
  );
}
