'use client';

import Link from 'next/link';
import { useActionState, useEffect, useMemo, useState, useTransition } from 'react';
import { Download, FileText, Loader2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/submit-button';
import type { QuoteLine } from '@/lib/db/schema';
import { computeTotals, euros, parseEuros, vatLabel } from '@/lib/quotes/money';
import { createQuoteAction, suggestQuoteAction, type DevisState } from '../../devis-actions';

type Item = { id: number; name: string; description: string | null; unit: string; priceCents: number; vatRate: number };
type QuoteSummary = { id: number; number: string; ttcCents: number; status: 'pret' | 'envoye'; createdAt: string };

/** Devis : l'IA propose les prestations, le prestataire ajuste, le code calcule, Word est rempli. */
export function QuoteComposer({ leadId, items, defaults, quotes, aiReady }: {
  leadId: number; items: Item[]; defaults: { validityDays: number; depositPercent: number }; quotes: QuoteSummary[]; aiReady: boolean;
}) {
  const [lines, setLines] = useState<QuoteLine[] | null>(null);
  const [discount, setDiscount] = useState('');
  const [deposit, setDeposit] = useState(String(defaults.depositPercent));
  const [validity, setValidity] = useState(String(defaults.validityDays));
  const [pending, start] = useTransition();
  const [state, action] = useActionState<DevisState & { quoteId?: number }, FormData>(createQuoteAction, {});

  useEffect(() => { if (state.quoteId) setLines(null); }, [state.quoteId]);
  const discountCents = parseEuros(discount || '0') ?? 0;
  const depositPercent = Math.min(100, Math.max(0, Number(deposit) || 0));
  const totals = useMemo(() => computeTotals(lines ?? [], discountCents, depositPercent), [lines, discountCents, depositPercent]);

  const prepare = () => start(async () => {
    const result = await suggestQuoteAction(leadId);
    setLines(result.lines);
  });
  const update = (index: number, patch: Partial<QuoteLine>) => setLines((current) => current!.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const remove = (index: number) => setLines((current) => current!.filter((_, i) => i !== index));
  const addItem = (id: number) => {
    const item = items.find((entry) => entry.id === id);
    if (item) setLines((current) => [...(current ?? []), { itemId: item.id, name: item.name, description: item.description, unit: item.unit, quantity: 1, unitPriceCents: item.priceCents, vatRate: item.vatRate }]);
  };
  const addFree = () => setLines((current) => [...(current ?? []), { itemId: null, name: '', description: null, unit: 'forfait', quantity: 1, unitPriceCents: 0, vatRate: 2000 }]);
  const payload = JSON.stringify({ lines: lines ?? [], discountCents, depositPercent, validityDays: Number(validity) || defaults.validityDays });
  const invalid = !lines?.length || lines.some((line) => !line.name.trim() || !(line.quantity > 0));

  return (
    <div className="space-y-5">
      {quotes.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {quotes.map((quote) => (
            <li key={quote.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <FileText className="text-primary size-4 shrink-0" />
                <span className="truncate font-medium">{quote.number}</span>
                <span className="text-muted-foreground">{euros(quote.ttcCents)} TTC</span>
                <Badge variant={quote.status === 'envoye' ? 'success' : 'secondary'}>{quote.status === 'envoye' ? 'Envoyé' : 'Prêt'}</Badge>
              </span>
              <Button asChild variant="ghost" size="sm"><a href={`/api/devis/${quote.id}`}><Download /> Word</a></Button>
            </li>
          ))}
        </ul>
      )}

      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">Pour préparer des devis, ajoutez d’abord vos prestations et leurs prix dans <Link href="/dashboard/profil" className="text-primary underline">Mon activité → Tarifs des devis</Link>.</p>
      ) : lines === null ? (
        <Button type="button" onClick={prepare} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Sparkles />} {quotes.length ? 'Préparer un nouveau devis' : 'Préparer le devis'}
        </Button>
      ) : (
        <form action={action} className="space-y-4">
          <input type="hidden" name="leadId" value={leadId} />
          <input type="hidden" name="payload" value={payload} />
          {aiReady && <p className="text-muted-foreground text-xs">Prestations proposées d’après la demande : vérifiez-les. Les prix viennent de votre catalogue.</p>}
          <ul className="@container space-y-2">
            {lines.map((line, index) => (
              <li key={index} className={`grid gap-2 rounded-xl border p-3 @lg:grid-cols-[minmax(0,1fr)_90px_120px_auto] @lg:items-end ${line.itemId === null ? 'border-warning/50 bg-warning/5' : ''}`}>
                <div className="space-y-1">
                  <Label className="text-xs">Prestation{line.itemId === null && <span className="text-warning"> · hors catalogue, prix à saisir</span>}</Label>
                  <Input aria-label="Prestation" value={line.name} onChange={(event) => update(index, { name: event.target.value })} maxLength={160} required />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Quantité</Label>
                  <Input aria-label="Quantité" type="number" min={0.01} step="any" value={line.quantity} onChange={(event) => update(index, { quantity: Number(event.target.value) })} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Prix unit. HT</Label>
                  {line.itemId === null
                    ? <Input aria-label="Prix unitaire HT" inputMode="decimal" defaultValue={line.unitPriceCents ? String(line.unitPriceCents / 100).replace('.', ',') : ''} onChange={(event) => update(index, { unitPriceCents: parseEuros(event.target.value) ?? 0 })} placeholder="0,00" />
                    : <p className="flex h-9 items-center text-sm">{euros(line.unitPriceCents)} <span className="text-muted-foreground ml-1 text-xs">/ {line.unit}</span></p>}
                </div>
                <div className="flex items-center justify-between gap-2 @lg:justify-end">
                  <span className="text-sm font-medium tabular-nums">{euros(Math.round(line.quantity * line.unitPriceCents))}</span>
                  <Button type="button" variant="ghost" size="icon" aria-label="Retirer la ligne" onClick={() => remove(index)}><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Ajouter une prestation du catalogue" className="border-input bg-background h-9 rounded-md border px-2 text-sm" value="" onChange={(event) => { addItem(Number(event.target.value)); event.target.value = ''; }}>
              <option value="">+ Ajouter une prestation…</option>
              {items.map((item) => <option key={item.id} value={item.id}>{item.name} — {euros(item.priceCents)}</option>)}
            </select>
            <Button type="button" variant="ghost" size="sm" onClick={addFree}><Plus /> Ligne libre</Button>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1"><Label htmlFor="q-discount" className="text-xs">Remise HT (€)</Label><Input id="q-discount" inputMode="decimal" value={discount} onChange={(event) => setDiscount(event.target.value)} placeholder="0" /></div>
            <div className="space-y-1"><Label htmlFor="q-deposit" className="text-xs">Acompte (%)</Label><Input id="q-deposit" type="number" min={0} max={100} value={deposit} onChange={(event) => setDeposit(event.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="q-validity" className="text-xs">Validité (jours)</Label><Input id="q-validity" type="number" min={1} max={365} value={validity} onChange={(event) => setValidity(event.target.value)} /></div>
          </div>

          <dl className="bg-muted/40 space-y-1 rounded-xl p-4 text-sm">
            <div className="flex justify-between"><dt>Total HT</dt><dd className="tabular-nums">{euros(totals.htCents)}</dd></div>
            {totals.discountCents > 0 && <div className="flex justify-between"><dt>Remise</dt><dd className="tabular-nums">− {euros(totals.discountCents)}</dd></div>}
            {totals.byRate.map((rate) => <div key={rate.vatRate} className="text-muted-foreground flex justify-between"><dt>TVA {vatLabel(rate.vatRate)}</dt><dd className="tabular-nums">{euros(rate.vatCents)}</dd></div>)}
            <div className="flex justify-between border-t pt-1 font-semibold"><dt>Total TTC</dt><dd className="tabular-nums">{euros(totals.ttcCents)}</dd></div>
            {totals.depositCents > 0 && <div className="text-muted-foreground flex justify-between"><dt>Acompte ({depositPercent} %)</dt><dd className="tabular-nums">{euros(totals.depositCents)}</dd></div>}
          </dl>

          {state.error && <p className="text-destructive text-sm" role="alert">{state.error}</p>}
          <div className="flex flex-wrap gap-2">
            <SubmitButton disabled={invalid} pendingLabel="Génération…"><FileText /> Générer le devis Word</SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setLines(null)}>Annuler</Button>
          </div>
        </form>
      )}
      {state.success && <p className="text-success text-sm">{state.success}{state.quoteId && <> <a className="underline" href={`/api/devis/${state.quoteId}`}>Télécharger</a></>}</p>}
    </div>
  );
}
