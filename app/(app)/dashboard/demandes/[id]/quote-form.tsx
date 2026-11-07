'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import { createQuoteAction, type QuoteActionState } from './quote-actions';
import { formatVatRate } from '@/lib/quotes/vat';

type Extra = { name: string; priceCents: number };
type Price = {
  id: number; name: string; description: string | null; priceCents: number; unit: string; vatRate: number;
  category?: string | null; defaultQuantity?: number | null; variants?: Extra[]; options?: Extra[];
};

const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

function Notice({ state }: { state: QuoteActionState }) {
  return (
    <div className="space-y-1">
      {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
      {state.success && <p role="status" className="text-success text-sm">{state.success}</p>}
      {state.warning && <p role="status" className="text-warning text-sm">Le devis est enregistré, mais sa synchronisation Google Sheets a échoué : {state.warning}</p>}
    </div>
  );
}

export function QuoteForm({ leadId, prices }: { leadId: number; prices: Price[] }) {
  const [state, action] = useActionState(createQuoteAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="leadId" value={leadId} />
      {prices.length ? (
        <div className="divide-y rounded-lg border">
          {prices.map((price) => (
            <div key={price.id} className="space-y-2 px-3 py-3 text-sm">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px_90px] sm:items-center">
                <label className="flex min-w-0 items-start gap-2">
                  <input type="checkbox" name="itemId" value={price.id} className="mt-1 accent-primary" aria-label={price.name} />
                  <span className="min-w-0"><span className="block truncate font-medium">{price.name}</span>{price.description && <span className="text-muted-foreground block truncate text-xs">{price.description}</span>}<span className="text-muted-foreground text-xs">{euros(price.priceCents)} HT / {price.unit} · TVA {formatVatRate(price.vatRate)}</span></span>
                </label>
                <span className="space-y-1"><Label htmlFor={`quantity-${price.id}`} className="text-muted-foreground text-xs">Quantité</Label><Input id={`quantity-${price.id}`} name={`quantity-${price.id}`} type="number" min="1" max="1000" defaultValue={price.defaultQuantity ?? 1} /></span>
                <span className="text-muted-foreground text-xs">Prix de la bibliothèque</span>
              </div>
              {(price.variants?.length || price.options?.length) ? (
                <div className="ml-6 grid gap-2 sm:grid-cols-2">
                  {price.variants?.length ? (
                    <span className="space-y-1">
                      <Label htmlFor={`variant-${price.id}`} className="text-muted-foreground text-xs">Formule de « {price.name} »</Label>
                      <select id={`variant-${price.id}`} name={`variant-${price.id}`} defaultValue="" className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm">
                        <option value="">Prix de base — {euros(price.priceCents)} HT</option>
                        {price.variants.map((variant) => <option key={variant.name} value={variant.name}>{variant.name} — {euros(variant.priceCents)} HT</option>)}
                      </select>
                    </span>
                  ) : null}
                  {price.options?.length ? (
                    <fieldset className="space-y-1">
                      <legend className="text-muted-foreground text-xs">Options de « {price.name} »</legend>
                      {price.options.map((option) => (
                        <label key={option.name} className="flex items-center gap-2 text-xs">
                          <input type="checkbox" name={`option-${price.id}`} value={option.name} className="accent-primary" />
                          + {option.name} ({euros(option.priceCents)} HT / {price.unit})
                        </label>
                      ))}
                    </fieldset>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground rounded-md border border-dashed px-4 py-5 text-sm">Ajoutez d’abord vos prestations dans <Link href="/dashboard/tarifs" className="text-primary underline">la bibliothèque</Link>. Aucun prix ne sera inventé.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="discountPercent">Remise (%) · maximum 15 %</Label><Input id="discountPercent" name="discountPercent" type="number" min="0" max="15" step="1" defaultValue="0" disabled={!prices.length} /></div>
        <div className="space-y-1.5"><Label htmlFor="validityDays">Validité (jours)</Label><Input id="validityDays" name="validityDays" type="number" min="1" max="365" defaultValue="30" disabled={!prices.length} /></div>
      </div>
      <Notice state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton disabled={!prices.length}><FileText /> Préparer le devis Word</SubmitButton>
        {state.quoteId && <>
          <Button asChild variant="outline"><a href={`/api/quotes/${state.quoteId}/pdf`} target="_blank" rel="noreferrer"><Eye /> Aperçu</a></Button>
          <Button asChild variant="outline"><a href={`/api/quotes/${state.quoteId}/pdf?download=1`}><Download /> Télécharger PDF</a></Button>
          <Button asChild variant="outline"><a href={`/api/quotes/${state.quoteId}/download`}><Download /> Télécharger Word</a></Button>
        </>}
      </div>
      <p className="text-muted-foreground text-xs">Aumatly remplit le document avec les informations de cette demande et les prix de votre bibliothèque (formules et options comprises). Relisez-le avant de le transmettre : aucun message ne part automatiquement.</p>
    </form>
  );
}

const QUOTE_STATUS: Record<string, string> = { BROUILLON: 'À relire', ENVOYÉ: 'Envoyé', VU: 'Vu', SIGNÉ: 'Signé' };

export function QuoteHistory({ quotes, teamId }: { quotes: { id: number; createdAt: Date; totalCents: number; validUntil: string; status?: string }[]; teamId: number }) {
  if (!quotes.length) return null;
  return (
    <ul className="divide-y rounded-lg border">
      {quotes.map((quote) => (
        <li key={quote.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm">
          <span>DEV-{teamId}-{quote.id} · {(quote.totalCents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} TTC <Badge variant={quote.status === 'SIGNÉ' ? 'success' : 'muted'}>{QUOTE_STATUS[quote.status ?? 'BROUILLON'] ?? quote.status}</Badge></span>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline"><a href={`/api/quotes/${quote.id}/pdf`} target="_blank" rel="noreferrer"><Eye /> Aperçu</a></Button>
            <Button asChild size="sm" variant="outline"><a href={`/api/quotes/${quote.id}/pdf?download=1`}><Download /> PDF</a></Button>
            <Button asChild size="sm" variant="outline"><a href={`/api/quotes/${quote.id}/download`}><Download /> Word</a></Button>
          </div>
        </li>
      ))}
    </ul>
  );
}
