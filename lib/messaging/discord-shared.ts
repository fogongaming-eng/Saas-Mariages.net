export const DISCORD_EVENT_OPTIONS = [
  { key: 'lead.created', label: 'Nouvelles demandes' },
  { key: 'draft.ready', label: 'Réponses prêtes' },
  { key: 'reply.sent', label: 'Réponses envoyées' },
  { key: 'followup.due', label: 'Relances à effectuer' },
  { key: 'report.ready', label: 'Rapports' },
] as const;

export type DiscordEventType = (typeof DISCORD_EVENT_OPTIONS)[number]['key'];
export type DiscordGuildChannel = { id: string; name: string; parentId: string | null; parentName: string | null };
export type DiscordEventRoutes = Partial<Record<DiscordEventType, string>>;
export type DiscordChannelWebhooks = Record<string, string>;
export type DiscordGuildCandidate = { id: string; name: string; icon: string | null };

export function isDiscordEventType(value: string): value is DiscordEventType {
  return DISCORD_EVENT_OPTIONS.some((item) => item.key === value);
}