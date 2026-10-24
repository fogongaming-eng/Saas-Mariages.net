// Services Google proposés. Fichier sans dépendance serveur : utilisable aussi dans l'interface.
// Le strict minimum, un service à la fois, chacun utilisé par une fonction précise d'Aumatly.
export const GOOGLE_SERVICES = {
  calendar: {
    label: 'Agenda', scope: 'https://www.googleapis.com/auth/calendar.events',
    detail: 'Bloque en option la date de chaque mariage demandé.',
  },
  sheets: {
    label: 'Sheets', scope: 'https://www.googleapis.com/auth/spreadsheets',
    detail: 'Ajoute une ligne par demande dans « Aumatly — Demandes ».',
  },
  docs: {
    label: 'Docs', scope: 'https://www.googleapis.com/auth/documents',
    detail: 'Tient le journal des demandes et rapports dans « Aumatly — Comptes rendus ».',
  },
  contacts: {
    label: 'Contacts', scope: 'https://www.googleapis.com/auth/contacts',
    detail: 'Enregistre chaque couple : son nom s’affiche quand il vous appelle.',
  },
  gmail: {
    // Autorisation « restreinte » chez Google : audit de sécurité obligatoire avant d'ouvrir au public.
    label: 'Gmail (lecture des demandes)', scope: 'https://www.googleapis.com/auth/gmail.readonly',
    detail: 'Récupère seules les demandes Mariages.net arrivées dans votre boîte. Aucun autre e-mail n’est lu.',
  },
} as const;
export type GoogleService = keyof typeof GOOGLE_SERVICES;
export const SERVICE_KEYS = Object.keys(GOOGLE_SERVICES) as GoogleService[];
