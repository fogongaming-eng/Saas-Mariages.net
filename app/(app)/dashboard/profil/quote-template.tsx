'use client';

import { useActionState } from 'react';
import { Download, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FilePickerButton } from '@/components/file-picker';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { ConfirmButton } from '@/components/confirm-button';
import { deleteTemplateAction, saveQuoteSettingsAction, uploadTemplateAction, type DevisState } from '../devis-actions';

type Template = { name: string; filename: string; fields: string[]; createdAt: string } | null;
type Settings = { quoteValidityDays: number; quoteDepositPercent: number; quotePrefix: string; quoteMentions: string };

/** Modèle Word du prestataire (sa mise en page) et réglages des devis. */
export function QuoteTemplate({ template, settings, tags, canEdit }: { template: Template; settings: Settings; tags: { tag: string; label: string }[]; canEdit: boolean }) {
  const [state, action, uploading] = useActionState<DevisState, FormData>(uploadTemplateAction, {});
  const [saved, save] = useActionState<DevisState, FormData>(saveQuoteSettingsAction, {});
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        {template ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileText className="text-primary size-5 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{template.filename}</p>
                <p className="text-muted-foreground text-xs">{template.fields.length} balises : {template.fields.slice(0, 6).join(', ')}{template.fields.length > 6 ? '…' : ''}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button asChild variant="ghost" size="sm"><a href="/api/devis/modele"><Download /> Télécharger</a></Button>
              {canEdit && <form action={deleteTemplateAction}><ConfirmButton label="Retirer" confirmLabel="Confirmer" /></form>}
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">Sans modèle, Aumatly utilise une mise en page sobre à vos couleurs. Pour garder la vôtre, déposez votre devis Word habituel avec des balises comme <code className="bg-muted rounded px-1">{'{{nom_couple}}'}</code> ou <code className="bg-muted rounded px-1">{'{{total_ttc}}'}</code>.</p>
        )}
        {canEdit && (
          <form action={action} className="flex flex-wrap items-center gap-2">
            <FilePickerButton name="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" label={template ? 'Remplacer le modèle' : 'Déposer mon modèle Word'} pending={uploading} pendingLabel="Analyse du modèle…" autoSubmit />
            <Button asChild variant="link" size="sm"><a href="/api/devis/modele-exemple"><Download /> Modèle d’exemple</a></Button>
          </form>
        )}
        {state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}
        {state.success && <p className="text-success text-sm" role="status">{state.success}</p>}
        <details className="text-sm">
          <summary className="text-primary cursor-pointer">Voir toutes les balises disponibles</summary>
          <ul className="text-muted-foreground mt-2 grid gap-1 sm:grid-cols-2">
            {tags.map((tag) => <li key={tag.tag}><code className="bg-muted rounded px-1 text-foreground">{`{{${tag.tag}}}`}</code> {tag.label}</li>)}
          </ul>
        </details>
      </div>

      <form action={save} className="grid gap-3 border-t pt-5 sm:grid-cols-3">
        <div className="space-y-1.5"><Label htmlFor="quoteValidityDays">Validité (jours)</Label><Input id="quoteValidityDays" name="quoteValidityDays" type="number" min={1} max={365} defaultValue={settings.quoteValidityDays} disabled={!canEdit} /></div>
        <div className="space-y-1.5"><Label htmlFor="quoteDepositPercent">Acompte (%)</Label><Input id="quoteDepositPercent" name="quoteDepositPercent" type="number" min={0} max={100} defaultValue={settings.quoteDepositPercent} disabled={!canEdit} /></div>
        <div className="space-y-1.5"><Label htmlFor="quotePrefix">Préfixe des numéros</Label><Input id="quotePrefix" name="quotePrefix" defaultValue={settings.quotePrefix} maxLength={8} disabled={!canEdit} /></div>
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="quoteMentions">Mentions imprimées sur vos devis</Label>
          <Textarea id="quoteMentions" name="quoteMentions" rows={3} defaultValue={settings.quoteMentions} maxLength={2000} disabled={!canEdit} placeholder={'Atelier Lumière — 12 rue des Lilas, 69002 Lyon — SIRET 123 456 789 00012 — TVA FR12 123456789\nAcompte de 30 % à la signature, solde 8 jours avant la date.'} />
          <p className="text-muted-foreground text-xs">Obligatoires sur un devis : identité de l’entreprise, adresse, SIRET (et n° de TVA si vous la facturez), conditions de paiement.</p>
        </div>
        {saved.error && <p className="text-destructive text-sm sm:col-span-3">{saved.error}</p>}
        {saved.success && <p className="text-success text-sm sm:col-span-3">{saved.success}</p>}
        {canEdit && <div className="sm:col-span-3"><SubmitButton variant="outline" size="sm">Enregistrer les réglages</SubmitButton></div>}
      </form>
    </div>
  );
}
