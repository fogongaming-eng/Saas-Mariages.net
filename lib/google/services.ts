// Services Google proposés. Fichier sans dépendance serveur : utilisable aussi dans l'interface.
/** Le strict minimum, un service à la fois. Drive et l'envoi Gmail viendront avec une fonction qui les utilise. */
export const GOOGLE_SERVICES = {
  calendar: { label: 'Agenda', scope: 'https://www.googleapis.com/auth/calendar.events' },
  sheets: { label: 'Sheets', scope: 'https://www.googleapis.com/auth/spreadsheets' },
  docs: { label: 'Docs', scope: 'https://www.googleapis.com/auth/documents' },
} as const;
export type GoogleService = keyof typeof GOOGLE_SERVICES;
export const SERVICE_KEYS = Object.keys(GOOGLE_SERVICES) as GoogleService[];
