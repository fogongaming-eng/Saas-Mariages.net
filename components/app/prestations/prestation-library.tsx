'use client';

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Clock, Copy, Layers, ListPlus, Paperclip, Pencil, Plus, ScrollText, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { duplicatePrestationAction, removePrestationAction, type PrestationActionState } from '@/app/(app)/dashboard/tarifs/actions';
import { formatVatRate } from '@/lib/quotes/vat';
import { cn } from '@/lib/utils';
import { PrestationDialog, type PrestationValue } from './prestation-dialog';

const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('fr-FR');
const UNCATEGORIZED = 'Sans catégorie';

export function durationText(minutes: number | null): string | null {
  if (!minutes) return null;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

/** « + Nouvelle prestation » : le bouton en tête de la bibliothèque (et ailleurs si besoin). */
export function NewPrestationButton({ categories, onSaved, label = 'Nouvelle prestation' }: { categories: string[]; onSaved?: (message: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"><Plus /> {label}</Button>
      {open && <PrestationDialog open onOpenChange={setOpen} categories={categories} onSaved={onSaved} />}
    </>
  );
}

function RemoveDialog({ item, onClose, onDone }: { item: PrestationValue; onClose: () => void; onDone: (message: string) => void }) {
  const [state, action] = useActionState(removePrestationAction, {});
  useEffect(() => { if (state.success) onDone(state.success); }, [state, onDone]);
  return (
    <TactileDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <TactileDialogContent role="alertdialog" className="bg-card w-[calc(100vw-2rem)] max-w-md space-y-4 rounded-2xl p-5 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>Retirer « {item.name} » ?</TactileDialogTitle>
          <TactileDialogDescription>Elle quitte la bibliothèque et ne sera plus proposée dans les devis. Les devis déjà faits la gardent telle qu’elle était.</TactileDialogDescription>
        </TactileDialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="id" value={item.id} />
          {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Annuler</Button>
            <SubmitButton variant="destructive" pendingLabel="Retrait…"><Trash2 /> Retirer</SubmitButton>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}

function PrestationCard({ item, canEdit, onEdit, onRemove, onDuplicated }: {
  item: PrestationValue; canEdit: boolean; onEdit: () => void; onRemove: () => void; onDuplicated: (state: PrestationActionState) => void;
}) {
  const [copying, startCopy] = useTransition();
  const duration = durationText(item.durationMinutes);
  const extras = [
    item.variants.length ? { icon: Layers, text: plural(item.variants.length, 'formule', 'formules'), title: item.variants.map((extra) => `${extra.name} : ${euros(extra.priceCents)} HT`).join('\n') } : null,
    item.options.length ? { icon: ListPlus, text: plural(item.options.length, 'option', 'options'), title: item.options.map((extra) => `${extra.name} : ${euros(extra.priceCents)} HT`).join('\n') } : null,
    item.conditions ? { icon: ScrollText, text: 'Conditions', title: item.conditions } : null,
    item.attachments.length ? { icon: Paperclip, text: plural(item.attachments.length, 'fichier', 'fichiers'), title: item.attachments.map((attachment) => attachment.name).join('\n') } : null,
  ].filter((extra): extra is NonNullable<typeof extra> => extra !== null);
  return (
    <li className="bg-card flex min-w-0 flex-col gap-3 rounded-2xl border p-4">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold" title={item.name}>{item.name}</h3>
          <p className="text-sm"><span className="font-medium">{euros(item.priceCents)} HT</span> <span className="text-muted-foreground">/ {item.unit} · TVA {formatVatRate(item.vatRate)}</span></p>
        </div>
        {item.defaultQuantity && item.defaultQuantity > 1 ? <Badge variant="muted">× {item.defaultQuantity}</Badge> : null}
      </div>
      {item.description && <p className="text-muted-foreground line-clamp-2 text-sm">{item.description}</p>}
      {(duration || extras.length > 0) && (
        <ul className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {duration && <li className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden /> {duration}</li>}
          {extras.map((extra) => <li key={extra.text} className="flex items-center gap-1" title={extra.title}><extra.icon className="size-3.5" aria-hidden /> {extra.text}</li>)}
        </ul>
      )}
      {canEdit && (
        <div className="mt-auto flex flex-wrap gap-1 border-t pt-3">
          <Button type="button" size="sm" variant="ghost" onClick={onEdit} aria-label={`Modifier ${item.name}`}><Pencil /> Modifier</Button>
          <Button type="button" size="sm" variant="ghost" disabled={copying} onClick={() => startCopy(async () => onDuplicated(await duplicatePrestationAction(item.id)))} aria-label={`Dupliquer ${item.name}`}><Copy /> {copying ? 'Copie…' : 'Dupliquer'}</Button>
          <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive ml-auto" onClick={onRemove} aria-label={`Retirer ${item.name}`}><Trash2 /> Retirer</Button>
        </div>
      )}
    </li>
  );
}

/**
 * La bibliothèque de prestations : « + Nouvelle prestation » en tête, recherche, catégories, et chaque prestation en
 * carte (prix, unité, TVA, durée, formules, options, conditions, fichiers) avec Modifier, Dupliquer, Retirer.
 */
export function PrestationLibrary({ items, categories, canEdit, actions }: {
  items: PrestationValue[]; categories: string[]; canEdit: boolean; actions?: React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [editing, setEditing] = useState<PrestationValue | null>(null);
  const [removing, setRemoving] = useState<PrestationValue | null>(null);
  const [notice, setNotice] = useState<PrestationActionState | null>(null);
  const found = useMemo(() => {
    const needle = fold(query.trim());
    return items.filter((item) => (!category || (item.category ?? UNCATEGORIZED) === category)
      && (!needle || fold(`${item.name} ${item.category ?? ''} ${item.description ?? ''}`).includes(needle)));
  }, [items, query, category]);
  const groups = useMemo(() => {
    const map = new Map<string, PrestationValue[]>();
    for (const item of found) {
      const key = item.category ?? UNCATEGORIZED;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()];
  }, [found]);
  const filters = [...categories, ...(items.some((item) => !item.category) ? [UNCATEGORIZED] : [])];
  // Une copie vient d'être créée : elle s'ouvre aussitôt (une seule fois), prête à être ajustée.
  const openedCopy = useRef<number | null>(null);
  useEffect(() => {
    if (!notice?.id || notice.error || !notice.success?.startsWith('Copie') || openedCopy.current === notice.id) return;
    const copy = items.find((item) => item.id === notice.id);
    if (!copy) return;
    openedCopy.current = notice.id;
    setEditing(copy);
  }, [notice, items]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher une prestation" aria-label="Rechercher une prestation" className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && <NewPrestationButton categories={categories} onSaved={(message) => setNotice({ success: message })} />}
          {actions}
        </div>
      </div>
      {filters.length > 1 && (
        <div role="group" aria-label="Catégories" className="flex flex-wrap gap-2">
          {[null, ...filters].map((value) => (
            <button
              key={value ?? 'toutes'}
              type="button"
              aria-pressed={category === value}
              onClick={() => setCategory(value)}
              className={cn('rounded-full border px-3 py-1 text-xs transition-colors', category === value ? 'bg-foreground text-background border-transparent' : 'text-muted-foreground hover:text-foreground')}
            >
              {value ?? 'Toutes'}
            </button>
          ))}
        </div>
      )}
      {notice?.success && <p role="status" className="text-success text-sm">{notice.success}</p>}
      {notice?.error && <p role="alert" className="text-destructive text-sm">{notice.error}</p>}

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-14 text-center">
          <p className="font-display text-lg">Aucune prestation pour l’instant</p>
          <p className="text-muted-foreground max-w-md text-sm">Ajoutez vos prestations une fois : prix, unité, TVA, formules et options. Chaque devis les reprend telles quelles, jamais un prix inventé.</p>
          {canEdit && <NewPrestationButton categories={categories} onSaved={(message) => setNotice({ success: message })} label="Ajouter ma première prestation" />}
        </div>
      ) : found.length === 0 ? (
        <p className="text-muted-foreground rounded-2xl border border-dashed px-4 py-8 text-center text-sm">Aucune prestation ne correspond à votre recherche.</p>
      ) : (
        <div className="space-y-6">
          {groups.map(([name, group]) => (
            <section key={name} aria-label={name} className="space-y-2">
              <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{name} · {group.length}</h2>
              <ul className="grid gap-3 md:grid-cols-2">
                {group.map((item) => (
                  <PrestationCard key={item.id} item={item} canEdit={canEdit} onEdit={() => setEditing(item)} onRemove={() => setRemoving(item)} onDuplicated={setNotice} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {editing && <PrestationDialog key={editing.id} open onOpenChange={(open) => { if (!open) setEditing(null); }} item={editing} categories={categories} onSaved={(message) => setNotice({ success: message })} />}
      {removing && <RemoveDialog key={removing.id} item={removing} onClose={() => setRemoving(null)} onDone={(message) => { setRemoving(null); setNotice({ success: message }); }} />}
    </div>
  );
}
