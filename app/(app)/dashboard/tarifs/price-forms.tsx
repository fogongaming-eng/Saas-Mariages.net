'use client';

import { useActionState } from 'react';
import { TactileButton } from '@/components/ui/tactile-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SubmitButton } from '@/components/submit-button';
import { deletePriceItemAction, importPriceSheetAction, savePriceItemAction, type PriceActionState } from './actions';

function Notice({ state }: { state: PriceActionState }) {
  return <>{state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}{state.success && <p role="status" className="text-success text-sm">{state.success}</p>}</>;
}

export function PriceForm({ item, canEdit }: {
  item?: { id: number; name: string; description: string | null; priceCents: number; unit: string; vatRate: number };
  canEdit: boolean;
}) {
  const [state, action] = useActionState(savePriceItemAction, {});
  return (
    <form action={action} className="grid gap-3 rounded-lg border border-[var(--tactile-sep)] bg-[var(--tactile-l2)] p-4 sm:grid-cols-2 lg:grid-cols-6">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`name-${item?.id ?? 'new'}`}>Prestation</Label><Input id={`name-${item?.id ?? 'new'}`} name="name" defaultValue={item?.name} required maxLength={160} disabled={!canEdit} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`description-${item?.id ?? 'new'}`}>Description</Label><Input id={`description-${item?.id ?? 'new'}`} name="description" defaultValue={item?.description ?? ''} maxLength={500} disabled={!canEdit} /></div>
      <div className="space-y-1.5"><Label htmlFor={`price-${item?.id ?? 'new'}`}>Prix HT (€)</Label><Input id={`price-${item?.id ?? 'new'}`} name="priceEuros" type="number" min="0" step="0.01" defaultValue={item ? (item.priceCents / 100).toFixed(2) : ''} required disabled={!canEdit} /></div>
      <div className="space-y-1.5"><Label htmlFor={`unit-${item?.id ?? 'new'}`}>Unité</Label><Input id={`unit-${item?.id ?? 'new'}`} name="unit" defaultValue={item?.unit ?? 'forfait'} required maxLength={40} disabled={!canEdit} /></div>
      <div className="space-y-1.5"><Label htmlFor={`vat-${item?.id ?? 'new'}`}>TVA (%)</Label><Input id={`vat-${item?.id ?? 'new'}`} name="vatRate" type="number" min="0" max="100" step="1" defaultValue={item?.vatRate ?? 20} required disabled={!canEdit} /></div>
      <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-5">
        <Notice state={state} />
        <SubmitButton disabled={!canEdit}>{item ? 'Enregistrer' : 'Ajouter au catalogue'}</SubmitButton>
        {item && canEdit && <button formAction={deletePriceItemAction} className="text-destructive px-2 text-sm hover:underline">Retirer</button>}
      </div>
    </form>
  );
}

export function ImportPricesButton({ canEdit }: { canEdit: boolean }) {
  const [state, action] = useActionState(importPriceSheetAction, {});
  return <form action={action} className="flex flex-wrap items-center gap-3">
    <TactileButton type="submit" variant="secondary" disabled={!canEdit}>Importer depuis Google Sheets</TactileButton>
    <Notice state={state} />
  </form>;
}
