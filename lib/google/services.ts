// Services Google proposés. Fichier sans dépendance serveur : utilisable aussi dans l'interface.
export const GOOGLE_SERVICES = {
  // Lire et classer les e-mails (libellés « Aumatly/… ») : ni envoi, ni suppression.
  gmail: { label: 'Gmail (tri des e-mails)', scope: 'https://www.googleapis.com/auth/gmail.modify' },
  calendar: { label: 'Agenda', scope: 'https://www.googleapis.com/auth/calendar.events' },
  sheets: { label: 'Sheets', scope: 'https://www.googleapis.com/auth/spreadsheets' },
  docs: { label: 'Docs', scope: 'https://www.googleapis.com/auth/documents' },
  drive: { label: 'Google Drive', scope: 'https://www.googleapis.com/auth/drive.file' },
} as const;
export type GoogleService = keyof typeof GOOGLE_SERVICES;
export const SERVICE_KEYS = Object.keys(GOOGLE_SERVICES) as GoogleService[];
