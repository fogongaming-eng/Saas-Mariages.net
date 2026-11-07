'use client';

import { useActionState, useEffect, useId, useRef, useState, useTransition } from 'react';
import { FileText, Image as ImageIcon, Link2, Loader2, Paperclip, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { savePrestationAction, uploadPrestationFileAction } from '@/app/(app)/dashboard/tarifs/actions';
import type { PriceAttachment, PriceExtra } from '@/lib/db/schema';
import { UNITS, VAT_RATES } from '@/lib/prestations/schema';

/** Ce que le dialogue reçoit d'une prestation existante (ou rien pour une nouvelle). */
export type PrestationValue = {
  id: number; name: string; category: string | null; description: string | null; priceCents: number; unit: string; vatRate: number;
  durationMinutes: number | null; defaultQuantity: number | null; variants: PriceExtra[]; options: PriceExtra[]; conditions: string | null;
  attachments: PriceAttachment[];
};

type ExtraRow = { key: number; name: string; price: string };
const toRows = (extras: PriceExtra[] | undefined, next: () => number): ExtraRow[] => (extras ?? []).map((extra) => ({ key: next(), name: extra.name, price: (extra.priceCents / 100).toFixed(2).replace('.', ',') }));
const toExtras = (rows: ExtraRow[]) => rows.filter((row) => row.name.trim() || row.price.trim()).map((row) => ({ name: row.name, price: row.price }));

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border p-3 sm:p-4">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** Formules ou options : un nom et un prix par ligne, ajoutées ou retirées à la volée. */
function ExtraRows({ label, rows, setRows, next, placeholder }: {
  label: string; rows: ExtraRow[]; setRows: (rows: ExtraRow[]) => void; next: () => number; placeholder: string;
}) {
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div key={row.key} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-2 sm:grid-cols-[minmax(0,1fr)_7.5rem_auto]">
          <div className="min-w-0 space-y-1">
            <Label htmlFor={`${label}-${row.key}-nom`} className="text-xs">{label} {index + 1}</Label>
            <Input id={`${label}-${row.key}-nom`} value={row.name} maxLength={120} placeholder={placeholder}
              onChange={(event) => setRows(rows.map((item) => (item.key === row.key ? { ...item, name: event.target.value } : item)))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${label}-${row.key}-prix`} className="text-xs">Prix HT (€)<span className="sr-only"> de {label.toLowerCase()} {index + 1}</span></Label>
            <Input id={`${label}-${row.key}-prix`} value={row.price} inputMode="decimal" placeholder="0,00"
              onChange={(event) => setRows(rows.map((item) => (item.key === row.key ? { ...item, price: event.target.value } : item)))} />
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label={`Retirer ${label.toLowerCase()} ${index + 1}`} onClick={() => setRows(rows.filter((item) => item.key !== row.key))}><X className="size-4" /></Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, { key: next(), name: '', price: '' }])}><Plus /> Ajouter {label === 'Formule' ? 'une formule' : 'une option'}</Button>
    </div>
  );
}

/**
 * La fiche d'une prestation, en sections : l'essentiel, le prix (unité, TVA, durée, quantité proposée), les formules et
 * options payantes, les conditions, puis les images et documents (envoyés dans le Drive). Les prix sont ceux saisis ici.
 */
export function PrestationDialog({ open, onOpenChange, item, categories, onSaved }: {
  open: boolean; onOpenChange: (open: boolean) => void; item?: PrestationValue | null; categories: string[]; onSaved?: (message: string) => void;
}) {
  const ids = useRef(0);
  const next = () => ++ids.current;
  const formId = useId();
  const [state, action] = useActionState(savePrestationAction, {});
  const [variants, setVariants] = useState<ExtraRow[]>(() => toRows(item?.variants, next));
  const [options, setOptions] = useState<ExtraRow[]>(() => toRows(item?.options, next));
  const [attachments, setAttachments] = useState<PriceAttachment[]>(item?.attachments ?? []);
  const [linkName, setLinkName] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploading, startUpload] = useTransition();
  const handled = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!state.success || handled.current === state.at) return;
    handled.current = state.at;
    onSaved?.(state.success);
    onOpenChange(false);
  }, [state, onSaved, onOpenChange]);

  const upload = (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    startUpload(async () => {
      const data = new FormData();
      data.set('file', file);
      const result = await uploadPrestationFileAction(data);
      if (result.attachment) setAttachments((list) => [...list, result.attachment!]);
      else setFileError(result.error ?? 'Le fichier n’a pas pu être envoyé.');
    });
  };
  const addLink = () => {
    const url = linkUrl.trim();
    if (!/^https:\/\/\S+$/.test(url)) { setFileError('Le lien doit commencer par https://'); return; }
    setAttachments((list) => [...list, { name: linkName.trim() || url.replace(/^https:\/\//, '').slice(0, 160), url }]);
    setLinkName('');
    setLinkUrl('');
    setFileError(null);
  };

  const hours = item?.durationMinutes ? Math.floor(item.durationMinutes / 60) : '';
  const minutes = item?.durationMinutes ? item.durationMinutes % 60 : '';
  const field = (name: string) => `${formId}-${name}`;

  return (
    <TactileDialog open={open} onOpenChange={onOpenChange}>
      <TactileDialogContent className="bg-card w-[calc(100vw-1rem)] max-w-2xl space-y-4 rounded-2xl p-4 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>{item ? `Modifier « ${item.name} »` : 'Nouvelle prestation'}</TactileDialogTitle>
          <TactileDialogDescription>Les devis reprennent ces prix tels quels : l’IA ne fixe jamais un montant.</TactileDialogDescription>
        </TactileDialogHeader>
        <form action={action} className="space-y-4">
          {item && <input type="hidden" name="id" value={item.id} />}
          <input type="hidden" name="variants" value={JSON.stringify(toExtras(variants))} />
          <input type="hidden" name="options" value={JSON.stringify(toExtras(options))} />
          <input type="hidden" name="attachments" value={JSON.stringify(attachments)} />

          <Section title="L’essentiel">
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <div className="space-y-1.5">
                <Label htmlFor={field('nom')}>Nom de la prestation</Label>
                <Input id={field('nom')} name="name" defaultValue={item?.name} required maxLength={160} placeholder="ex. Reportage photo journée" autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={field('categorie')}>Catégorie</Label>
                <Input id={field('categorie')} name="category" defaultValue={item?.category ?? ''} maxLength={80} list={field('categories')} placeholder="ex. Photo, Menus, Location" />
                <datalist id={field('categories')}>{categories.map((category) => <option key={category} value={category} />)}</datalist>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={field('description')}>Description</Label>
              <Textarea id={field('description')} name="description" defaultValue={item?.description ?? ''} maxLength={2000} rows={3} placeholder="Ce qui est compris, déroulé, livrables…" />
            </div>
          </Section>

          <Section title="Prix et facturation">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor={field('prix')}>Prix HT (€)</Label>
                <Input id={field('prix')} name="price" defaultValue={item ? (item.priceCents / 100).toFixed(2).replace('.', ',') : ''} required inputMode="decimal" placeholder="0,00" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={field('unite')}>Unité de facturation</Label>
                <Input id={field('unite')} name="unit" defaultValue={item?.unit ?? 'forfait'} required maxLength={40} list={field('unites')} />
                <datalist id={field('unites')}>{UNITS.map((unit) => <option key={unit} value={unit} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={field('tva')}>TVA (%)</Label>
                <Input id={field('tva')} name="vatRate" type="text" inputMode="decimal" pattern="\d{1,3}([.,]\d{1,2})?" defaultValue={String(item?.vatRate ?? 20).replace('.', ',')} required list={field('tvas')} />
                <datalist id={field('tvas')}>{VAT_RATES.map((rate) => <option key={rate} value={String(rate).replace('.', ',')} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={field('quantite')}>Quantité proposée</Label>
                <Input id={field('quantite')} name="defaultQuantity" type="number" min="1" max="1000" defaultValue={item?.defaultQuantity ?? ''} placeholder="1" />
              </div>
            </div>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">Durée (si elle compte)</legend>
              <div className="flex items-center gap-2">
                <Input aria-label="Heures" name="durationHours" type="number" min="0" max="168" defaultValue={hours} className="w-20" placeholder="0" />
                <span className="text-muted-foreground text-sm">h</span>
                <Input aria-label="Minutes" name="durationMinutes" type="number" min="0" max="59" defaultValue={minutes} className="w-20" placeholder="0" />
                <span className="text-muted-foreground text-sm">min</span>
              </div>
            </fieldset>
          </Section>

          <Section title="Formules" hint="Des versions de la prestation à un autre prix (ex. demi-journée, journée complète). Le devis propose de choisir.">
            <ExtraRows label="Formule" rows={variants} setRows={setVariants} next={next} placeholder="ex. Journée complète" />
          </Section>

          <Section title="Options" hint="Des ajouts payants, facturés en plus à la même quantité (ex. album, drone, champagne).">
            <ExtraRows label="Option" rows={options} setRows={setOptions} next={next} placeholder="ex. Album 30×30" />
          </Section>

          <Section title="Conditions">
            <Textarea aria-label="Conditions" name="conditions" defaultValue={item?.conditions ?? ''} maxLength={2000} rows={3} placeholder="Acompte, déplacement, annulation, nombre minimum de personnes…" />
          </Section>

          <Section title="Images et documents" hint="Photos d’exemple, plaquette, fiche technique : rangés dans votre Drive (Aumatly › Prestations).">
            {attachments.length > 0 && (
              <ul className="space-y-1.5" aria-label="Fichiers joints">
                {attachments.map((attachment, index) => (
                  <li key={`${attachment.url}-${index}`} className="flex min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 text-sm">
                    {attachment.driveFileId && attachment.mimeType?.startsWith('image/')
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={`/api/drive/miniature/${encodeURIComponent(attachment.driveFileId)}`} alt="" className="size-8 shrink-0 rounded object-cover" />
                      : attachment.mimeType?.startsWith('image/') ? <ImageIcon className="size-4 shrink-0" aria-hidden /> : attachment.driveFileId ? <FileText className="size-4 shrink-0" aria-hidden /> : <Link2 className="size-4 shrink-0" aria-hidden />}
                    <a href={attachment.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate hover:underline">{attachment.name}</a>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Retirer ${attachment.name}`} onClick={() => setAttachments(attachments.filter((_, position) => position !== index))}><Trash2 className="size-4" /></Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Label className="border-input hover:bg-muted inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium">
                {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Paperclip className="size-4" aria-hidden />}
                {uploading ? 'Envoi dans le Drive…' : 'Joindre un fichier'}
                <input type="file" className="sr-only" accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt" disabled={uploading} onChange={(event) => { upload(event.target.files?.[0]); event.target.value = ''; }} />
              </Label>
            </div>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end">
              <div className="space-y-1"><Label htmlFor={field('lien-nom')} className="text-xs">Nom du lien</Label><Input id={field('lien-nom')} value={linkName} onChange={(event) => setLinkName(event.target.value)} maxLength={160} placeholder="ex. Galerie" /></div>
              <div className="space-y-1"><Label htmlFor={field('lien')} className="text-xs">Lien (https://…)</Label><Input id={field('lien')} value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} inputMode="url" placeholder="https://" /></div>
              <Button type="button" variant="outline" size="sm" onClick={addLink} disabled={!linkUrl.trim()}><Link2 /> Ajouter le lien</Button>
            </div>
            {fileError && <p role="alert" className="text-destructive text-sm">{fileError}</p>}
          </Section>

          {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
          <div className="bg-card sticky -bottom-4 -mx-4 -mb-4 flex justify-end gap-2 border-t px-4 pt-3 pb-4 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
            <SubmitButton pendingLabel="Enregistrement…" disabled={uploading}>{item ? 'Enregistrer' : 'Ajouter à la bibliothèque'}</SubmitButton>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}
