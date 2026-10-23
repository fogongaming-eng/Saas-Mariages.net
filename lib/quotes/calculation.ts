import { z } from 'zod';
import type { QuoteLine } from '@/lib/db/schema';

export const QuoteLineInputSchema = z.object({
  priceItemId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().min(1).max(1000),
});

export const QuoteOptionsSchema = z.object({
  discountPercent: z.coerce.number().int().min(0).max(15),
  validityDays: z.coerce.number().int().min(1).max(365),
});

const priceCentsInput = z.string()
  .trim()
  .regex(/^\d+(?:[.,]\d{1,2})?$/, 'Saisissez un prix avec au plus deux décimales.')
  .transform((value) => Math.round(Number(value.replace(',', '.')) * 100))
  .refine(Number.isSafeInteger, 'Le prix est invalide.')
  .refine((value) => value <= 100_000_000, 'Le prix ne peut pas dépasser 1 000 000 €.');

export const PriceItemInputSchema = z.object({
  name: z.string().trim().min(1, 'Donnez un nom à cette prestation.').max(160),
  description: z.string().trim().max(500),
  priceCents: priceCentsInput,
  unit: z.string().trim().min(1).max(40),
  vatRate: z.coerce.number().int().min(0).max(100),
});

export type QuoteTotals = {
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
};

export function calculateQuote(lines: QuoteLine[], discountPercent: number): QuoteTotals {
  if (!Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 15) {
    throw new RangeError('La remise doit être comprise entre 0 et 15 %.');
  }
  const subtotalCents = lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0);
  const discountCents = lines.reduce(
    (sum, line) => sum + Math.round((line.quantity * line.unitPriceCents * discountPercent) / 100),
    0,
  );
  const taxCents = lines.reduce((sum, line) => {
    const net = line.quantity * line.unitPriceCents;
    const discounted = net - Math.round((net * discountPercent) / 100);
    return sum + Math.round((discounted * line.vatRate) / 100);
  }, 0);
  return { subtotalCents, discountCents, taxCents, totalCents: subtotalCents - discountCents + taxCents };
}
