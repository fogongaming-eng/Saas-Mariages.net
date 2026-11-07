// Taux de TVA : un pourcentage du prestataire, jamais calculé par l'IA. Deux décimales au plus, pour les taux réduits
// français (5,5 %, 2,1 %) comme pour les taux d'outre-mer (8,5 %) ; fichier pur, testé seul.

/** Taux proposés dans les formulaires (le prestataire peut en saisir un autre). */
export const VAT_SUGGESTIONS = [20, 10, 5.5, 2.1, 0] as const;

/** « 20 », « 5,5 », « 5.5 % », 0,055 (cellule au format pourcentage) → 20, 5.5… ; `null` si illisible. */
export function parseVatRate(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    // Une cellule « 5,5 % » de Google Sheets arrive en 0,055.
    const rate = value > 0 && value < 1 ? Math.round(value * 10_000) / 100 : value;
    return rate >= 0 && rate <= 100 && Math.abs(rate * 100 - Math.round(rate * 100)) < 1e-6 ? Math.round(rate * 100) / 100 : null;
  }
  const text = String(value ?? '').replace('%', '').replace(/[\s  ]/g, '').replace(',', '.');
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null;
  const rate = Number(text);
  return rate <= 100 ? rate : null;
}

/** « 20 % », « 5,5 % » : la virgule française, sans zéro inutile. */
export function formatVatRate(rate: number): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(rate)} %`;
}
