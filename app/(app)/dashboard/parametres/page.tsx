import type { Metadata } from 'next';
import { count, eq } from 'drizzle-orm';
import { PageHeader } from '@/components/app/page-header';
import { SettingsHome, type SettingsStatus } from '@/components/app/settings-home';
import { cloudConfig } from '@/lib/ai/cloud';
import { db } from '@/lib/db/drizzle';
import { destinations, teamMembers, templates } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { getUsage } from '@/lib/leads/service';
import { ollamaConfig } from '@/lib/ai/ollama';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Paramètres' };

/** Tous les réglages au même endroit, avec l'état réel de chacun. */
export default async function SettingsPage() {
  const { user, team, plan } = await requireTeam();
  const [linked, [{ value: models }], [{ value: members }], usage] = await Promise.all([
    db.select({ kind: destinations.kind, config: destinations.config, enabled: destinations.enabled }).from(destinations).where(eq(destinations.teamId, team.id)),
    db.select({ value: count() }).from(templates).where(eq(templates.teamId, team.id)),
    db.select({ value: count() }).from(teamMembers).where(eq(teamMembers.teamId, team.id)),
    getUsage(team.id),
  ]);
  const google = linked.filter((row) => row.enabled && isOAuthGoogle(row.kind, row.config));
  const googleToRenew = google.some((row) => row.config.reconnect === 'true');
  const googleToComplete = !googleToRenew && google.length > 0 && !google.some((row) => googleLinkComplete(row.config));
  const others = linked.filter((row) => row.enabled && row.kind !== 'google').length;
  const ratio = Math.min(1, usage.aiDrafts / Math.max(plan.aiDraftsPerMonth, 1));

  const cloud = cloudConfig('data');
  const statuses: Record<string, SettingsStatus> = {
    '/dashboard/automatisations': googleToRenew ? { label: 'Google à reconnecter', variant: 'warning' } : googleToComplete ? { label: 'Google à compléter', variant: 'warning' } : google.length ? { label: google.length > 1 ? `${google.length} comptes Google` : 'Google relié', variant: 'success' } : { label: 'Google à relier', variant: 'muted' },
    '/dashboard/parametres/ia': cloud ? { label: cloud.label, variant: 'success' } : ollamaConfig() ? { label: 'IA locale', variant: 'success' } : { label: 'Aucune IA', variant: 'warning' },
    '/dashboard/modeles': { label: `${models} modèle${models > 1 ? 's' : ''}`, variant: 'muted' },
    '/dashboard/equipe': { label: `${members} profil${members > 1 ? 's' : ''} sur ${plan.maxMembers}`, variant: 'muted' },
    '/dashboard/abonnement': { label: `Offre ${plan.name}`, variant: 'muted' },
  };
  const details: Record<string, string> = {
    '/dashboard/automatisations': `Google (Gmail, Agenda, Drive, Docs, Sheets), Mariages.net, Telegram, Discord, téléphone${others ? ` · ${others} autre${others > 1 ? 's' : ''} connexion${others > 1 ? 's' : ''} active${others > 1 ? 's' : ''}` : ''}.`,
    ...(user.kind === 'profil' ? {} : { '/dashboard/compte': `${user.email} · mot de passe, déconnexion, suppression du compte.` }),
  };

  return (
    <>
      <PageHeader title="Paramètres" description="Tous vos réglages au même endroit : cherchez-en un, ou choisissez une catégorie." />
      <section aria-label="Réponses IA ce mois" className="bg-card mb-6 rounded-xl border px-4 py-3">
        <div className="text-muted-foreground mb-1.5 flex justify-between gap-3 text-sm">
          <span>Réponses IA ce mois{ollamaConfig() ? ' · IA locale incluse' : ''}</span>
          <span className="text-foreground font-medium tabular-nums">{usage.aiDrafts} / {plan.aiDraftsPerMonth}</span>
        </div>
        <div className="bg-border h-1.5 overflow-hidden rounded-full">
          <div className={ratio >= 1 ? 'bg-destructive h-full rounded-full' : ratio > 0.8 ? 'bg-warning h-full rounded-full' : 'bg-primary h-full rounded-full'} style={{ width: `${ratio * 100}%` }} />
        </div>
      </section>
      <SettingsHome statuses={statuses} details={details} hidden={user.kind === 'profil' ? ['/dashboard/compte'] : []} />
    </>
  );
}
