import type { LeadStatus } from '@/lib/db/schema';

export const STATUS_META: Record<LeadStatus, { label: string; variant: 'default' | 'secondary' | 'gold' | 'success' | 'warning' | 'muted' | 'destructive' }> = {
  nouveau: { label: 'Nouveau', variant: 'default' },
  repondu: { label: 'Répondu', variant: 'secondary' },
  rdv: { label: 'Rendez-vous', variant: 'gold' },
  devis: { label: 'Devis envoyé', variant: 'warning' },
  gagne: { label: 'Signé', variant: 'success' },
  perdu: { label: 'Perdu', variant: 'muted' },
};

export const SOURCE_LABELS: Record<string, string> = {
  mariages_net: 'Mariages.net',
  email: 'E-mail',
  manuel: 'Saisie',
  import: 'Import',
};
