import type { MailCategory } from '@/lib/db/schema';

/** Libellés posés dans Gmail (sans dépendance : utilisable dans l'interface). */
export const LABELS: Record<MailCategory, string> = {
  demande: 'Aumatly/Demandes',
  couple: 'Aumatly/Couples',
  administratif: 'Aumatly/Administratif',
  publicite: 'Aumatly/Publicités',
  autre: 'Aumatly/Autres',
};
