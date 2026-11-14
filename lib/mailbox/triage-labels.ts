import type { MailCategory } from '@/lib/db/schema';

/** Libellés posés dans Gmail (sans dépendance : utilisable dans l'interface). */
export const LABELS: Record<MailCategory, string> = {
  demande: 'Aumatly/Demandes',
  couple: 'Aumatly/Couples',
  administratif: 'Aumatly/Administratif',
  publicite: 'Aumatly/Publicités',
  autre: 'Aumatly/Autres',
};

/** Noms des catégories dans l'interface (E-mails, calendrier de l'Accueil). */
export const CATEGORY_LABELS: Record<MailCategory, string> = {
  demande: 'Demandes',
  couple: 'Conversations',
  administratif: 'Administratif',
  publicite: 'Publicités',
  autre: 'Autres',
};
