/**
 * Salons d'Aumatly dans une messagerie (sujets Telegram, salons Discord) : un salon par type de message,
 * pour que le prestataire retrouve tout de suite ses demandes, ses réponses prêtes, ses relances, ses rapports.
 * Une seule liste pour Telegram et Discord : ajouter un type (les devis, bientôt) = une ligne ici.
 */
export type ChannelKey = 'demandes' | 'reponses' | 'relances' | 'rapports' | 'consignes';

export type Channel = {
  key: ChannelKey;
  /** Nom affiché (sujet Telegram). Discord : nom en minuscules sans accents, voir `discordName`. */
  label: string;
  discordName: string;
  /** Événements envoyés dans ce salon. Vide = salon où le prestataire écrit à Aumatly. */
  events: string[];
  welcome: string;
  /** Salon où le prestataire écrit (Telegram seulement pour l'instant : Discord demande une connexion permanente). */
  inbound?: boolean;
};

export const CHANNELS: Channel[] = [
  {
    key: 'demandes', label: 'Demandes', discordName: 'demandes', events: ['lead.created'],
    welcome: 'Chaque nouvelle demande de couple arrive ici, avec son récapitulatif et un lien pour préparer la réponse.',
  },
  {
    key: 'reponses', label: 'Réponses prêtes', discordName: 'reponses-pretes', events: ['draft.ready', 'reply.sent'],
    welcome: 'Quand l’IA a préparé une réponse, elle arrive ici pour relecture. Rien ne part sans votre accord.',
  },
  {
    key: 'relances', label: 'Relances', discordName: 'relances', events: ['followup.due'],
    welcome: 'Les couples qui n’ont pas répondu : Aumatly vous prévient ici quand une relance est due.',
  },
  {
    key: 'rapports', label: 'Rapports', discordName: 'rapports', events: ['report.ready'],
    welcome: 'Chaque semaine : vos chiffres, ce qui marche, ce qui ne marche pas et les actions proposées.',
  },
  {
    key: 'consignes', label: 'Consignes', discordName: 'consignes', events: [], inbound: true,
    welcome: 'Écrivez ici vos consignes pour l’IA, une par message (ex. « Toujours proposer un appel visio »). Aumatly les applique à vos prochaines réponses. /consignes pour les revoir.',
  },
];

export const OUTBOUND = CHANNELS.filter((channel) => !channel.inbound);

export function channelForEvent(type: string): Channel | null {
  return CHANNELS.find((channel) => channel.events.includes(type)) ?? null;
}
