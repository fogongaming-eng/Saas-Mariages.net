'use client';

import * as React from 'react';
import { useActionState } from 'react';
import { Plus } from 'lucide-react';
import { TactileButton } from '@/components/ui/tactile-button';
import {
  TactileDialog,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogFooter,
  TactileDialogClose,
} from '@/components/ui/tactile-dialog';
import { createContractAction, type ContractActionState } from '@/app/(app)/dashboard/contrats/actions';

type LeadOption = { id: number; coupleName: string };
type QuoteOption = { id: number; leadId: number; totalCents: number; status: string };

export function NewContractDialog({ leads, quotes }: { leads: LeadOption[]; quotes: QuoteOption[] }) {
  const [open, setOpen] = React.useState(false);
  const [leadId, setLeadId] = React.useState('');
  const [state, action] = useActionState(createContractAction, {} as ContractActionState);
  // Seuls les devis du couple choisi sont proposés.
  const leadQuotes = quotes.filter((quote) => String(quote.leadId) === leadId);
  React.useEffect(() => {
    if (state.success) setOpen(false);
  }, [state.success]);

  return (
    <>
      <TactileButton
        variant="accent"
        accent="green"
        onClick={() => setOpen(true)}
        className="flex items-center gap-3 py-2 px-4 rounded-2xl"
      >
        <Plus className="h-5 w-5" /> Nouveau contrat
      </TactileButton>

      <TactileDialog open={open} onOpenChange={setOpen}>
        <TactileDialogContent
          accent="green"
          className="bg-background rounded-2xl p-10 max-w-md w-full space-y-8"
        >
          <TactileDialogHeader className="space-y-3">
            <TactileDialogTitle className="text-foreground text-2xl font-semibold">
              Nouveau contrat
            </TactileDialogTitle>
            <TactileDialogDescription className="text-muted-foreground text-base">
              Le couple a accepté un devis : la demande passe « signée » avec son montant.
            </TactileDialogDescription>
          </TactileDialogHeader>

          <form action={action} className="space-y-8">
            <label className="block">
              <span className="block text-sm font-medium text-foreground mb-2">
                Demande / couple
              </span>
              <select
                name="leadId"
                required
                value={leadId}
                onChange={(event) => setLeadId(event.target.value)}
                className="w-full rounded-2xl border border-border bg-card px-5 py-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:border-primary"
              >
                <option value="">Choisir…</option>
                {leads.map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.coupleName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-foreground mb-2">
                Devis
              </span>
              <select
                name="quoteId"
                required
                className="w-full rounded-2xl border border-border bg-card px-5 py-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:border-primary"
              >
                <option value="">Choisir…</option>
                {leadQuotes.map((quote) => (
                  <option key={quote.id} value={quote.id}>
                    #{quote.id} ·{' '}
                    {(quote.totalCents / 100).toLocaleString('fr-FR', {
                      style: 'currency',
                      currency: 'EUR',
                    })}{' '}
                    · {quote.status === 'BROUILLON' ? 'préparé' : quote.status.toLowerCase()}
                  </option>
                ))}
              </select>
            </label>

            {state.error && (
              <p className="text-destructive text-sm">{state.error}</p>
            )}
            {state.success && (
              <p className="text-success text-sm">{state.success}</p>
            )}

            <TactileDialogFooter className="flex justify-end space-x-4">
              <TactileDialogClose asChild>
                <TactileButton variant="quiet" className="rounded-full px-6 py-2">
                  Annuler
                </TactileButton>
              </TactileDialogClose>
              <TactileButton variant="accent" accent="green" type="submit" className="rounded-full px-6 py-2">
                Enregistrer la signature
              </TactileButton>
            </TactileDialogFooter>
          </form>
        </TactileDialogContent>
      </TactileDialog>
    </>
  );
}
