'use client';

import { useActionState } from 'react';
import { ClipboardPaste, FileUp, Sparkles } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import { createLeadAction, importCsvAction, importEmailAction, type FormState } from '../../actions';

function Feedback({ state }: { state: FormState }) {
  if (state.error) return <p className="bg-destructive/10 text-destructive rounded-lg px-3 py-2.5 text-sm" role="alert">{state.error}</p>;
  if (state.success) return <p className="bg-success/10 text-success rounded-lg px-3 py-2.5 text-sm" role="status">{state.success}</p>;
  return null;
}

export function PasteEmailForm() {
  const [state, action] = useActionState(importEmailAction, {});
  return (
    <form action={action} className="space-y-4">
      <Textarea name="raw" required rows={12} placeholder={'Collez ici l’e-mail de demande reçu (Mariages.net ou message direct), en-têtes compris si possible.\n\nNom : Léa Martin\nE-mail : lea@exemple.fr\nDate du mariage : 14/06/2027\nMessage : Bonjour…'} />
      <Feedback state={state} />
      <SubmitButton pendingLabel="Lecture…"><Sparkles /> Lire et créer la demande</SubmitButton>
    </form>
  );
}

export function ManualLeadForm({ phone }: { phone?: string }) {
  const [state, action] = useActionState(createLeadAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="coupleName">Couple *</Label><Input id="coupleName" name="coupleName" required placeholder="Léa & Thomas" /></div>
      <div className="space-y-2"><Label htmlFor="email">E-mail</Label><Input id="email" name="email" type="email" /></div>
      <div className="space-y-2"><Label htmlFor="phone">Téléphone</Label><Input id="phone" name="phone" type="tel" defaultValue={phone} /></div>
      <div className="space-y-2"><Label htmlFor="weddingDate">Date du mariage</Label><Input id="weddingDate" name="weddingDate" type="date" /></div>
      <div className="space-y-2"><Label htmlFor="location">Lieu</Label><Input id="location" name="location" /></div>
      <div className="space-y-2"><Label htmlFor="guests">Invités</Label><Input id="guests" name="guests" inputMode="numeric" /></div>
      <div className="space-y-2"><Label htmlFor="budget">Budget (€)</Label><Input id="budget" name="budget" inputMode="numeric" /></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="message">Message du couple</Label><Textarea id="message" name="message" rows={6} /></div>
      <div className="sm:col-span-2 space-y-3"><Feedback state={state} /><SubmitButton>Créer la demande</SubmitButton></div>
    </form>
  );
}

export function CsvImportForm() {
  const [state, action] = useActionState(importCsvAction, {});
  return (
    <form action={action} className="space-y-4">
      <label className="hover:border-primary flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-sm">
        <FileUp className="text-primary size-6" />
        <span className="font-medium">Choisir un fichier CSV</span>
        <span className="text-muted-foreground text-xs">Export Excel de vos demandes Mariages.net, enregistré au format CSV.</span>
        <input type="file" name="file" accept=".csv,text/csv" required className="text-xs" />
      </label>
      <Feedback state={state} />
      <SubmitButton pendingLabel="Import…"><ClipboardPaste /> Importer</SubmitButton>
    </form>
  );
}
