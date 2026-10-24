// Montants d'un devis, calculés uniquement par le code, en centimes entiers (jamais de virgule
// flottante sur l'argent, jamais de prix venant de l'IA). Règles :
// - total HT d'une ligne = quantité × prix unitaire HT, arrondi au centime ;
// - la remise (montant HT) est répartie entre les taux de TVA au prorata de leurs bases ;
// - la TVA est calculée par taux sur la base remisée, arrondie au centime ;
// - acompte = pourcentage du TTC, arrondi au centime.
import type { QuoteLine, QuoteTotals } from '@/lib/db/schema';

const round = (value: number) => Math.round(value + Number.EPSILON * Math.sign(value));

export function lineTotalCents(line: Pick<QuoteLine, 'quantity' | 'unitPriceCents'>): number {
  return round(line.quantity * line.unitPriceCents);
}

export function computeTotals(lines: QuoteLine[], discountCents = 0, depositPercent = 0): QuoteTotals {
  const bases = new Map<number, number>();
  for (const line of lines) bases.set(line.vatRate, (bases.get(line.vatRate) ?? 0) + lineTotalCents(line));
  const htCents = [...bases.values()].reduce((sum, value) => sum + value, 0);
  const discount = Math.min(Math.max(0, Math.round(discountCents)), htCents);

  // Répartition de la remise : au prorata, le reste d'arrondi sur le taux le plus élevé en base.
  const rates = [...bases.entries()].sort((a, b) => b[1] - a[1]);
  let allocated = 0;
  const byRate = rates.map(([vatRate, baseCents], index) => {
    const share = index === rates.length - 1 ? discount - allocated : (htCents ? Math.floor((discount * baseCents) / htCents) : 0);
    allocated += share;
    const net = baseCents - share;
    return { vatRate, baseCents: net, vatCents: round((net * vatRate) / 10000) };
  }).sort((a, b) => a.vatRate - b.vatRate);

  const netHtCents = htCents - discount;
  const vatCents = byRate.reduce((sum, rate) => sum + rate.vatCents, 0);
  const ttcCents = netHtCents + vatCents;
  const depositCents = round((ttcCents * Math.min(100, Math.max(0, depositPercent))) / 100);
  return { htCents, discountCents: discount, netHtCents, vatCents, ttcCents, depositCents, byRate };
}

/** 1 234,56 € */
export function euros(cents: number): string {
  return `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

/** « 1234,5 » ou « 1 234.50 » → 123450 centimes ; null si illisible. */
export function parseEuros(input: string): number | null {
  const clean = input.replace(/\s|€/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export const vatLabel = (rate: number) => `${(rate / 100).toLocaleString('fr-FR')} %`;
