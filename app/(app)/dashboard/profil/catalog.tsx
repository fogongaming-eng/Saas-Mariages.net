'use client';

import { useActionState, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import { ConfirmButton } from '@/components/confirm-button';
import { deletePriceItemAction, savePriceItemAction, type DevisState } from '../devis-actions';

type Item = { id: number; name: string; description: string | null; unit: string; priceCents: number; vatRate: number };
const UNITS = ['forfait', 'heure', 'jour', 'personne', 'unité'];
const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

function ItemForm({ item, onDone }: { item?: Item; onDone: () => void }) {
  const [state, action] = useActionState<DevisState, FormData>(savePriceItemAction, {});
  useEffect(() => { if (state.success) onDone(); }, [state, onDone]);
  return (
    <div className="@container">
    <form action={action} className="bg-muted/40 grid gap-3 rounded-xl border p-4 @sm:grid-cols-3 @xl:grid-cols-6">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="space-y-1.5 @sm:col-span-3"><Label htmlFor={`n-${item?.id ?? 'new'}`}>Prestation</Label><Input id={`n-${item?.id ?? 'new'}`} name="name" defaultValue={item?.name} placeholder="Formule Signature" required maxLength={160} /></div>
      <div className="space-y-1.5"><Label htmlFor={`p-${item?.id ?? 'new'}`}>Prix HT (€)</Label><Input id={`p-${item?.id ?? 'new'}`} name="price" inputMode="decimal" defaultValue={item ? String(item.priceCents / 100).replace('.', ',') : ''} placeholder="1600" required /></div>
      <div className="space-y-1.5">
        <Label htmlFor={`u-${item?.id ?? 'new'}`}>Unité</Label>
        <select id={`u-${item?.id ?? 'new'}`} name="unit" defaultValue={item?.unit ?? 'forfait'} className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm">{UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`v-${item?.id ?? 'new'}`}>TVA</Label>
        <select id={`v-${item?.id ?? 'new'}`} name="vat" defaultValue={String((item?.vatRate ?? 2000) / 100)} className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm">{['20', '10', '5.5', '0'].map((rate) => <option key={rate} value={rate}>{rate.replace('.', ',')} %</option>)}</select>
      </div>
      <div className="space-y-1.5 @sm:col-span-3 @xl:col-span-6"><Label htmlFor={`d-${item?.id ?? 'new'}`}>Description (facultatif)</Label><Input id={`d-${item?.id ?? 'new'}`} name="description" defaultValue={item?.description ?? ''} placeholder="Préparatifs, cérémonie, cocktail et soirée jusqu’à la première danse" maxLength={2000} /></div>
      {state.error && <p className="text-destructive text-sm @sm:col-span-3 @xl:col-span-6" role="alert">{state.error}</p>}
      <div className="flex gap-2 @sm:col-span-3 @xl:col-span-6">
        <SubmitButton size="sm">Enregistrer</SubmitButton>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>Annuler</Button>
      </div>
    </form>
    </div>
  );
}

/** Catalogue de tarifs : la seule source des prix des devis. */
export function Catalog({ items, canEdit }: { items: Item[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  return (
    <div className="space-y-4">
      {items.length === 0 && editing !== 'new' && (
        <p className="text-muted-foreground text-sm">Ajoutez vos prestations avec leur prix : Aumatly s’en sert pour préparer vos devis. L’IA choisit les prestations, jamais les prix.</p>
      )}
      {items.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {items.map((item) => editing === item.id ? (
            <li key={item.id} className="p-2"><ItemForm item={item} onDone={() => setEditing(null)} /></li>
          ) : (
            <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <p className="text-muted-foreground truncate text-xs">{euros(item.priceCents)} HT / {item.unit} · TVA {(item.vatRate / 100).toLocaleString('fr-FR')} %{item.description ? ` · ${item.description}` : ''}</p>
              </div>
              {canEdit && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button type="button" variant="ghost" size="icon" aria-label={`Modifier ${item.name}`} onClick={() => setEditing(item.id)}><Pencil /></Button>
                  <form action={deletePriceItemAction}><input type="hidden" name="id" value={item.id} /><ConfirmButton label="" ariaLabel={`Supprimer ${item.name}`} confirmLabel="Supprimer" icon={<Trash2 />} /></form>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (editing === 'new'
        ? <ItemForm onDone={() => setEditing(null)} />
        : <Button type="button" variant="outline" size="sm" onClick={() => setEditing('new')}><Plus /> Ajouter une prestation</Button>)}
    </div>
  );
}
