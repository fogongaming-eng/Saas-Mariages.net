import type { Metadata } from 'next';
import Link from 'next/link';
import { count, eq } from 'drizzle-orm';
import { Activity, ChevronRight, CreditCard, Download, FileText, Store, UserRound, Users, Zap, type LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { db } from '@/lib/db/drizzle';
import { destinations, teamMembers, templates } from '@/lib/db/schema';
import { googleLinkComplete, isOAuthGoogle } from '@/lib/google/destination';
import { getUsage } from '@/lib/leads/service';
import { ollamaConfig } from '@/lib/ai/ollama';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Paramètres' };

type Row = { href: string; icon: LucideIcon; title: string; detail: string; status?: { label: string; variant: 'success' | 'warning' | 'muted' } };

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

  const rows: Row[] = [
    { href: '/dashboard/profil', icon: Store, title: 'Mon activité', detail: 'Vos prestations, votre zone et votre ton : ce que l’IA utilise pour répondre comme vous.' },
    {
      href: '/dashboard/automatisations', icon: Zap, title: 'Connexions',
      detail: `Google (Gmail, Agenda, Drive, Docs, Sheets), Telegram, Discord, téléphone${others ? ` · ${others} autre${others > 1 ? 's' : ''} connexion${others > 1 ? 's' : ''} active${others > 1 ? 's' : ''}` : ''}.`,
      status: googleToRenew ? { label: 'Google à reconnecter', variant: 'warning' } : googleToComplete ? { label: 'Google à compléter', variant: 'warning' } : google.length ? { label: google.length > 1 ? `${google.length} comptes Google` : 'Google relié', variant: 'success' } : { label: 'Google à relier', variant: 'muted' },
    },
    { href: '/dashboard/modeles', icon: FileText, title: 'Modèles de réponse', detail: 'Vos textes de réponse et de relance, repris par l’IA.', status: { label: `${models} modèle${models > 1 ? 's' : ''}`, variant: 'muted' } },
    { href: '/dashboard/equipe', icon: Users, title: 'Profils', detail: 'Un profil par personne de l’équipe ; chaque appareil s’y connecte par QR code.', status: { label: `${members} profil${members > 1 ? 's' : ''}`, variant: 'muted' } },
    { href: '/dashboard/abonnement', icon: CreditCard, title: 'Abonnement', detail: 'Votre forfait, ses limites et la facturation.', status: { label: `Forfait ${plan.name}`, variant: 'muted' } },
    { href: '/dashboard/export', icon: Download, title: 'Mes données', detail: 'Télécharger toutes vos demandes et vos échanges (CSV).' },
    { href: '/dashboard/activite', icon: Activity, title: 'Journal', detail: 'Tout ce qui s’est passé dans votre espace, et qui l’a fait.' },
    { href: '/dashboard/compte', icon: UserRound, title: 'Compte', detail: `${user.email} · mot de passe, déconnexion, suppression du compte.` },
  ];

  return (
    <>
      <PageHeader title="Paramètres" description="Tous vos réglages au même endroit." />
      <section aria-label="Réponses IA ce mois" className="bg-card mb-6 rounded-xl border px-4 py-3">
        <div className="text-muted-foreground mb-1.5 flex justify-between gap-3 text-sm">
          <span>Réponses IA ce mois{ollamaConfig() ? ' · IA locale incluse' : ''}</span>
          <span className="text-foreground font-medium tabular-nums">{usage.aiDrafts} / {plan.aiDraftsPerMonth}</span>
        </div>
        <div className="bg-border h-1.5 overflow-hidden rounded-full">
          <div className={ratio >= 1 ? 'bg-destructive h-full rounded-full' : ratio > 0.8 ? 'bg-warning h-full rounded-full' : 'bg-primary h-full rounded-full'} style={{ width: `${ratio * 100}%` }} />
        </div>
      </section>
      <ul className="bg-card divide-y overflow-hidden rounded-xl border">
        {rows.map(({ href, icon: Icon, title, detail, status }) => (
          <li key={href}>
            <Link href={href} className="hover:bg-muted/60 flex items-center gap-4 px-4 py-4 transition-colors">
              <span className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-lg"><Icon className="size-4" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{title}</span>
                <span className="text-muted-foreground block text-xs break-words">{detail}</span>
              </span>
              {status && <Badge variant={status.variant} className="hidden shrink-0 sm:inline-flex">{status.label}</Badge>}
              <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
