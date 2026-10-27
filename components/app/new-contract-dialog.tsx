'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { Plus } from 'lucide-react';
import { TactileButton } from '@/components/ui/tactile-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogHeader, TactileDialogTitle, TactileDialogDescription, TactileDialogFooter, TactileDialogClose,
} from '@/components/ui/tactile-dialog';
import { createContractAction, type ContractActionState } from '@/app/(app)/dashboard/contrats/actions';

type LeadOption = { id: number; coupleName: string };
type QuoteOption = { id: number; leadId: number; totalCents: number; status: string };

export function NewContractDialog({ leads, quotes }: { leads: LeadOption[]; quotes: QuoteOption[] }) {
  const [open, setOpen] = React.useState(false);
  const [state, action] = useActionState(createContractAction, {});
  React.useEffect(() => { if (state.success) setOpen(false); }, [state.success]);
  return (
    <>
      <TactileButton variant="accent" accent="green" onClick={() => setOpen(true)}>
        <Plus /> + Nouveau contrat
      </TactileButton>
      <TactileDialog open={open} onOpenChange={setOpen}>
        <TactileDialogContent accent="green">
          <TactileDialogHeader>
            <TactileDialogTitle>Nouveau contrat</TactileDialogTitle>
            <TactileDialogDescription>Associez un devis signé à un contrat.</TactileDialogDescription>
          </TactileDialogHeader>
          <form action={action} className="space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Demande / couple</span>
              <select name="leadId" className="w-full rounded-md border px-3 py-2 text-sm" required>
                <option value="">Choisir…</option>
                {leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.coupleName}</option>)}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">Devis</span>
              <select name="quoteId" className="w-full rounded-md border px-3 py-2 text-sm" required>
                <option value="">Choisir…</option>
                {quotes.map((quote) => <option key={quote.id} value={quote.id}>#{quote.id} · {(quote.totalCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} · {quote.status}</option>)}
              </select>
            </label>
            {state.error && <p className="text-destructive text-sm">{state.error}</p>}
            {state.success && <p className="text-success text-sm">{state.success}</p>}
            <TactileDialogFooter>
              <TactileDialogClose asChild><TactileButton variant="quiet">Annuler</TactileButton></TactileDialogClose>
              <TactileButton variant="accent" accent="green" type="submit">Créer le contrat</TactileButton>
            </TactileDialogFooter>
          </form>
        </TactileDialogContent>
      </TactileDialog>
    </>
  );
}
