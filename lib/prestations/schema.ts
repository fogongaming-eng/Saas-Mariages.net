// Bibliothèque de prestations : ce qu'une prestation contient, validé avant tout enregistrement (fichier pur, testé seul).
// Les montants viennent toujours du prestataire : ni l'IA ni Aumatly ne fixent un prix.
import { z } from 'zod';
import type { PriceAttachment, PriceExtra } from '@/lib/db/schema';
import { parseVatRate, VAT_SUGGESTIONS } from '@/lib/quotes/vat';

/** Prix saisi en euros (« 1200 », « 1 200,50 ») → centimes. */
export const PriceCentsSchema = z.string()
  .trim()
  .transform((value) => value.replace(/[\s  ]/g, '').replace('€', ''))
  .pipe(z.string().regex(/^\d+(?:[.,]\d{1,2})?$/, 'Saisissez un prix avec au plus deux décimales.'))
  .transform((value) => Math.round(Number(value.replace(',', '.')) * 100))
  .refine(Number.isSafeInteger, 'Le prix est invalide.')
  .refine((value) => value <= 100_000_000, 'Le prix ne peut pas dépasser 1 000 000 €.');

const ExtraSchema = z.object({
  name: z.string().trim().min(1, 'Donnez un nom à chaque formule et à chaque option.').max(120, 'Nom trop long (120 caractères au plus).'),
  price: z.union([z.string(), z.number()]).transform((value) => String(value)).pipe(PriceCentsSchema),
}).transform(({ name, price }): PriceExtra => ({ name, priceCents: price }));

const AttachmentSchema = z.object({
  name: z.string().trim().min(1).max(160),
  url: z.string().trim().url('Lien invalide.').refine((value) => value.startsWith('https://'), 'Le lien doit commencer par https://'),
  driveFileId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/).optional(),
  mimeType: z.string().max(120).optional(),
}).transform((value): PriceAttachment => ({ name: value.name, url: value.url, ...(value.driveFileId ? { driveFileId: value.driveFileId } : {}), ...(value.mimeType ? { mimeType: value.mimeType } : {}) }));

const optionalText = (max: number, message: string) => z.string().trim().max(max, message).transform((value) => value || null);
const optionalInt = (min: number, max: number, message: string) => z.union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .pipe(z.string().regex(/^\d*$/, message))
  .transform((value) => (value === '' ? null : Number(value)))
  .refine((value) => value === null || (value >= min && value <= max), message);

export const UNITS = ['forfait', 'par personne', 'par heure', 'par jour', 'par pièce', 'par séance', 'par kilomètre'] as const;
export const VAT_RATES = VAT_SUGGESTIONS;

export const PrestationInputSchema = z.object({
  name: z.string().trim().min(1, 'Donnez un nom à cette prestation.').max(160, 'Nom trop long (160 caractères au plus).'),
  category: optionalText(80, 'Catégorie trop longue (80 caractères au plus).'),
  description: optionalText(2000, 'Description trop longue (2 000 caractères au plus).'),
  price: PriceCentsSchema,
  unit: z.string().trim().min(1, 'Indiquez l’unité de facturation (forfait, par personne…).').max(40, 'Unité trop longue (40 caractères au plus).'),
  vatRate: z.union([z.string(), z.number()]).transform((value, context) => {
    const rate = parseVatRate(value);
    if (rate === null) context.addIssue({ code: 'custom', message: 'TVA invalide : un pourcentage entre 0 et 100, deux décimales au plus (20, 10, 5,5…).' });
    return rate ?? 0;
  }),
  durationHours: optionalInt(0, 168, 'Durée invalide (heures).'),
  durationMinutes: optionalInt(0, 59, 'Durée invalide (minutes entre 0 et 59).'),
  defaultQuantity: optionalInt(1, 1000, 'La quantité proposée doit être comprise entre 1 et 1 000.'),
  variants: z.array(ExtraSchema).max(20, '20 formules au plus.').default([]),
  options: z.array(ExtraSchema).max(30, '30 options au plus.').default([]),
  conditions: optionalText(2000, 'Conditions trop longues (2 000 caractères au plus).'),
  attachments: z.array(AttachmentSchema).max(10, '10 images ou documents au plus.').default([]),
}).transform(({ durationHours, durationMinutes, price, ...rest }) => {
  const minutes = (durationHours ?? 0) * 60 + (durationMinutes ?? 0);
  return { ...rest, priceCents: price, durationMinutes: minutes > 0 ? minutes : null };
}).superRefine((value, context) => {
  const seen = new Set<string>();
  for (const [kind, list] of [['formule', value.variants], ['option', value.options]] as const) {
    for (const extra of list) {
      const key = `${kind}:${extra.name.toLocaleLowerCase('fr-FR')}`;
      if (seen.has(key)) context.addIssue({ code: 'custom', message: `La ${kind} « ${extra.name} » apparaît deux fois.` });
      seen.add(key);
    }
  }
});

export type PrestationInput = z.input<typeof PrestationInputSchema>;
export type Prestation = z.output<typeof PrestationInputSchema>;

/** « 1 200,50 € » */
export const euros = (cents: number) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
