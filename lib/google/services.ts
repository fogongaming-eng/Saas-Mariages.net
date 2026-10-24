// Services Google d'Aumatly. Fichier sans dépendance serveur : utilisable aussi dans l'interface.
// Une seule liaison « Lier mon compte Google » demande tout d'un coup ; le prestataire peut décocher
// un service sur l'écran de Google, et Aumatly relit ce qui a réellement été accordé.
//
// Autorisations choisies au plus juste (classement Google) :
// - gmail.readonly : « restreinte » (vérification + audit de sécurité avant l'ouverture au public) ;
// - gmail.send, calendar.events : « sensibles » (vérification Google, gratuite) ;
// - drive.file : « non sensible », recommandée par Google pour Sheets et Docs : accès uniquement aux
//   fichiers créés par Aumatly (le tableur de suivi, le journal, les devis), jamais au reste du Drive.

const DRIVE_FILE = 'https://www.googleapis.com/auth/drive.file';

export const GOOGLE_SERVICES = {
  gmail: {
    label: 'Réception des demandes',
    scope: 'https://www.googleapis.com/auth/gmail.readonly',
    accepts: ['https://www.googleapis.com/auth/gmail.readonly'],
    detail: 'Aumatly lit uniquement les e-mails de Mariages.net et les réponses des couples que vous suivez, et en crée les fiches. Aucun autre e-mail n’est lu.',
  },
  gmailSend: {
    label: 'Réponses depuis votre adresse',
    scope: 'https://www.googleapis.com/auth/gmail.send',
    accepts: ['https://www.googleapis.com/auth/gmail.send'],
    detail: 'Les réponses et relances que vous validez partent de votre propre Gmail, dans la même conversation.',
  },
  calendar: {
    label: 'Agenda',
    scope: 'https://www.googleapis.com/auth/calendar.events',
    accepts: ['https://www.googleapis.com/auth/calendar.events'],
    detail: 'Option posée sur la date de chaque mariage demandé, confirmée à la signature, retirée si la demande est perdue. Vos dates déjà prises sont signalées.',
  },
  sheets: {
    label: 'Tableur de suivi',
    scope: DRIVE_FILE,
    accepts: [DRIVE_FILE, 'https://www.googleapis.com/auth/spreadsheets'],
    detail: 'Une ligne par demande dans « Aumatly — Demandes », statut mis à jour automatiquement.',
  },
  docs: {
    label: 'Journal',
    scope: DRIVE_FILE,
    accepts: [DRIVE_FILE, 'https://www.googleapis.com/auth/documents'],
    detail: 'Demandes et rapports consignés dans le document « Aumatly — Comptes rendus ».',
  },
} as const;

export type GoogleService = keyof typeof GOOGLE_SERVICES;
export const SERVICE_KEYS = Object.keys(GOOGLE_SERVICES) as GoogleService[];

/** Autorisations à demander pour ces services (sans doublon : Sheets et Docs partagent drive.file). */
export function scopesFor(services: GoogleService[]): string[] {
  return [...new Set(services.map((service) => GOOGLE_SERVICES[service].scope))];
}
