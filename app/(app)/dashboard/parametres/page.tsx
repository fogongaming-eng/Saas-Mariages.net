import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { count, eq } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { hiddenSettingsFor } from '@/components/app/settings-index';
import { SettingsHome, type SettingsStatus } from '@/components/app/settings-home';
import { cloudConfig } from '@/lib/ai/cloud';
import { db } from '@/lib/db/drizzle';
import { destinations, teamMembers, templates } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { ollamaConfig } from '@/lib/ai/ollama';
import { GREETING_COOKIE, greetingMode } from '@/lib/greeting/mode';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Paramètres' };

/** Tous les réglages au même endroit, avec l'état réel de chacun. */
export default async function SettingsPage() {
  const { user, team, plan, role } = await requireTeam();
  const greeting = greetingMode((await cookies()).get(GREETING_COOKIE)?.value);
  const [linked, [{ value: models }], [{ value: members }]] = await Promise.all([
    db.select({ kind: destinations.kind, config: destinations.config, enabled: destinations.enabled }).from(destinations).where(eq(destinations.teamId, team.id)),
    db.select({ value: count() }).from(templates).where(eq(templates.teamId, team.id)),
    db.select({ value: count() }).from(teamMembers).where(eq(teamMembers.teamId, team.id)),
  ]);
  const google = linked.filter((row) => row.enabled && isOAuthGoogle(row.kind, row.config));
  const googleToRenew = google.some((row) => row.config.reconnect === 'true');
  const googleToComplete = !googleToRenew && google.length > 0 && !google.some((row) => googleLinkComplete(row.config));
  const others = linked.filter((row) => row.enabled && row.kind !== 'google').length;

  const cloud = cloudConfig('data');
  const statuses: Record<string, SettingsStatus> = {
    '/dashboard/automatisations': googleToRenew ? { label: 'Google à reconnecter', variant: 'warning' } : googleToComplete ? { label: 'Google à compléter', variant: 'warning' } : google.length ? { label: google.length > 1 ? `${google.length} comptes Google` : 'Google relié', variant: 'success' } : { label: 'Google à relier', variant: 'muted' },
    '/dashboard/parametres/ia': cloud ? { label: cloud.label, variant: 'success' } : ollamaConfig() ? { label: 'IA locale', variant: 'success' } : { label: 'Aucune IA', variant: 'warning' },
    '/dashboard/modeles': { label: `${models} modèle${models > 1 ? 's' : ''}`, variant: 'muted' },
    '/dashboard/equipe': { label: `${members} profil${members > 1 ? 's' : ''} sur ${plan.maxMembers}`, variant: 'muted' },
    '/dashboard/abonnement': { label: `Offre ${plan.name}`, variant: 'muted' },
    '/dashboard/parametres/salutation': { label: greeting === 'calendrier' ? 'Mot du calendrier' : greeting === 'texte' ? 'Texte' : 'Aucune', variant: 'muted' },
  };
  const details: Record<string, string> = {
    '/dashboard/automatisations': `Google (Gmail, Agenda, Drive, Docs, Sheets), Mariages.net, Telegram, Discord, téléphone${others ? `, et ${others} autre${others > 1 ? 's' : ''} connexion${others > 1 ? 's' : ''} active${others > 1 ? 's' : ''}` : ''}.`,
    ...(user.kind === 'profil' ? {} : { '/dashboard/compte': `${user.email} : mot de passe, déconnexion, suppression du compte.` }),
  };

  return (
    <>
      <PageHeader title="Paramètres" description="Tous vos réglages, rangés par catégorie." />
      <SettingsHome statuses={statuses} details={details} hidden={hiddenSettingsFor(user, role)} />
    </>
  );
}
