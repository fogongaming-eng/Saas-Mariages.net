import Link from 'next/link';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { ArrowRight, CheckCircle2, Circle, Clock, Euro, Inbox, Plus, Repeat, Sparkles, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/app/page-header';
import { STATUS_META } from '@/components/app/lead-status';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, destinations, deviceTokens, LEAD_STATUSES, leadMessages, leads, notifications, priceItems } from '@/lib/db/schema';
import { googleServicesOf, isOAuthGoogle } from '@/lib/google/destination';
import { GoogleLogo } from '@/components/google-logo';
import { firstNameOf } from '@/lib/greeting';
import { SERVICE_KEYS } from '@/lib/google/services';
import { formatWeddingDate } from '@/lib/leads/render';
import { requireTeam } from '@/lib/team';
import { SubmitButton } from '@/components/submit-button';
import { createSampleLeadAction } from './actions';

export const dynamic = 'force-dynamic';

function hoursLabel(hours: number | null) {
  if (hours == null) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${Math.round(hours / 24)} j`;
}

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Inbox; label: string; value: string; hint: string }) {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="px-5">
        <div className="text-muted-foreground flex items-center gap-2 text-sm"><Icon className="text-gold size-4" />{label}</div>
        <p className="font-display mt-3 text-3xl font-semibold">{value}</p>
        <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      </CardContent>
    </Card>
  );
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ bienvenue?: string }> }) {
  const { user, team } = await requireTeam();
  const { bienvenue } = await searchParams;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const now = new Date();

  const [stats] = await db.select({
    received: sql<number>`count(*) filter (where ${leads.createdAt} >= ${since.toISOString()}::timestamptz)::int`,
    avgHours: sql<number | null>`avg(extract(epoch from (${leads.firstResponseAt} - ${leads.createdAt})) / 3600) filter (where ${leads.firstResponseAt} is not null and ${leads.createdAt} >= ${since.toISOString()}::timestamptz)`,
    won: sql<number>`count(*) filter (where ${leads.status} = 'gagne')::int`,
    closed: sql<number>`count(*) filter (where ${leads.status} in ('gagne', 'perdu'))::int`,
    revenue: sql<number>`coalesce(sum(${leads.signedAmount}) filter (where ${leads.status} = 'gagne' and ${leads.updatedAt} >= date_trunc('year', now())), 0)::int`,
  }).from(leads).where(eq(leads.teamId, team.id));

  const [unanswered, dueFollowUps, drafts, pipeline, profile, total, [{ value: destCount }], [{ value: openCount }]] = await Promise.all([
    db.select().from(leads).where(and(eq(leads.teamId, team.id), eq(leads.status, 'nouveau'))).orderBy(asc(leads.createdAt)).limit(6),
    db.select().from(leads).where(and(eq(leads.teamId, team.id), isNotNull(leads.nextFollowUpAt), lte(leads.nextFollowUpAt, now), inArray(leads.status, ['repondu', 'devis']))).orderBy(asc(leads.nextFollowUpAt)).limit(6),
    db.selectDistinct({ leadId: leadMessages.leadId }).from(leadMessages).where(and(eq(leadMessages.teamId, team.id), eq(leadMessages.kind, 'draft'))),
    db.select({ status: leads.status, value: count() }).from(leads).where(and(eq(leads.teamId, team.id), gte(leads.createdAt, new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)))).groupBy(leads.status),
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    db.select({ value: count() }).from(leads).where(eq(leads.teamId, team.id)),
    db.select({ value: count() }).from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.enabled, true))),
    db.select({ value: count() }).from(notifications).where(and(eq(notifications.teamId, team.id), eq(notifications.status, 'open'))),
  ]);
  const [googleRows, [{ value: catalogCount }], [{ value: phoneCount }]] = await Promise.all([
    db.select().from(destinations).where(and(eq(destinations.teamId, team.id), eq(destinations.kind, 'google'))),
    db.select({ value: count() }).from(priceItems).where(eq(priceItems.teamId, team.id)),
    db.select({ value: count() }).from(deviceTokens).where(eq(deviceTokens.teamId, team.id)),
  ]);
  const draftIds = new Set(drafts.map((draft) => draft.leadId));
  const pipelineMax = Math.max(1, ...pipeline.map((row) => row.value));
  const hasProfile = Boolean(profile[0]?.offers || profile[0]?.pricing);
  const googleLinked = googleRows.some((row) => isOAuthGoogle(row.kind, row.config) && googleServicesOf(row.config).includes('gmail'));
  const onboarding = [
    { done: googleLinked, label: 'Lier votre compte Google', hint: 'Vos demandes arrivent seules, l’agenda se remplit.', href: '/dashboard/automatisations' },
    { done: hasProfile || catalogCount > 0, label: 'Décrire vos offres et tarifs', hint: 'L’IA et les devis s’appuient dessus.', href: '/dashboard/profil' },
    { done: phoneCount > 0, label: 'Relier votre téléphone', hint: 'Le nom du couple s’affiche quand il appelle.', href: '/dashboard/automatisations' },
    { done: total[0].value > 0, label: 'Traiter une première demande', hint: 'Générez une réponse en un clic.', href: '/dashboard/notifications' },
  ];
  const showOnboarding = bienvenue === '1' || onboarding.some((step) => !step.done);
  const firstName = firstNameOf(user.name, team.name);

  const todo = [
    ...unanswered.map((lead) => ({ lead, kind: 'reponse' as const })),
    ...dueFollowUps.map((lead) => ({ lead, kind: 'relance' as const })),
  ];

  if (total[0].value === 0) {
    return (
      <div className="mx-auto max-w-xl py-6 text-center sm:py-12">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{firstName ? `Bienvenue ${firstName}` : 'Bienvenue'}</h1>
        <p className="text-muted-foreground mt-3 text-base">{googleLinked ? 'Votre compte Google est relié : vos prochaines demandes Mariages.net apparaîtront ici toutes seules.' : 'Reliez votre compte Google : vos demandes Mariages.net arrivent ici toutes seules, avec une réponse déjà préparée.'}</p>
        <div className="mt-8 flex flex-col items-center gap-3">
          {!googleLinked && <Button asChild size="lg" variant="outline" className="gap-3"><a href={`/api/google/start?${SERVICE_KEYS.map((service) => `services=${service}`).join('&')}&next=${encodeURIComponent('/dashboard')}`}><GoogleLogo /> Lier mon compte Google</a></Button>}
          <form action={createSampleLeadAction}>
            <SubmitButton size="lg" variant={googleLinked ? 'default' : 'ghost'} pendingLabel="Préparation…"><Sparkles /> Voir un exemple</SubmitButton>
          </form>
        </div>
        <p className="text-muted-foreground mt-6 text-sm">
          Vous avez déjà une demande ? <Link href="/dashboard/demandes/nouvelle" className="text-primary font-medium underline-offset-4 hover:underline">Collez l’e-mail de Mariages.net</Link>
        </p>
        {!hasProfile && <p className="text-muted-foreground mt-10 text-xs">Pour de meilleures réponses, décrivez ensuite vos offres et vos tarifs dans <Link href="/dashboard/profil" className="underline underline-offset-4">Mon activité</Link>.</p>}
      </div>
    );
  }

  return (
    <>
      <PageHeader title={firstName ? `Bonjour ${firstName}` : 'Bonjour'} description="Voici ce qui attend une réponse aujourd’hui.">
        <Button asChild><Link href="/dashboard/demandes/nouvelle"><Plus /> Ajouter une demande</Link></Button>
      </PageHeader>

      {openCount > 0 && (
        <Link href="/dashboard/notifications" className="bg-primary text-primary-foreground mb-8 flex items-center justify-between gap-4 rounded-2xl px-6 py-5 shadow-sm transition-opacity hover:opacity-95">
          <span><span className="font-display block text-xl font-semibold">{openCount} {openCount > 1 ? 'demandes attendent' : 'demande attend'} votre réponse</span><span className="text-sm opacity-80">Générez une réponse avec l’IA, répondez ou reportez, en un clic.</span></span>
          <span className="flex shrink-0 items-center gap-2 text-sm font-medium">Ouvrir <ArrowRight className="size-4" /></span>
        </Link>
      )}

      {showOnboarding && (
        <Card className="bg-grain mb-8">
          <CardHeader><CardTitle className="font-display text-xl">Bien démarrer avec Aumatly</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {onboarding.map((step, index) => (
              <Link key={step.label} href={step.href} className="bg-card hover:border-primary flex items-center gap-3 rounded-xl border p-4 text-sm transition-colors">
                {step.done ? <CheckCircle2 className="text-success size-5 shrink-0" /> : <Circle className="text-muted-foreground size-5 shrink-0" />}
                <span><span className={step.done ? 'text-muted-foreground line-through' : 'font-medium'}>{index + 1}. {step.label}</span><span className="text-muted-foreground block text-xs">{step.hint}</span></span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Inbox} label="Demandes reçues" value={String(stats.received)} hint="30 derniers jours" />
        <Kpi icon={Clock} label="Délai de réponse" value={hoursLabel(stats.avgHours == null ? null : Number(stats.avgHours))} hint="Moyenne, 30 derniers jours" />
        <Kpi icon={Trophy} label="Taux de signature" value={stats.closed ? `${Math.round((stats.won / stats.closed) * 100)} %` : '—'} hint={`${stats.won} signé${stats.won > 1 ? 's' : ''} sur ${stats.closed} clôturé${stats.closed > 1 ? 's' : ''}`} />
        <Kpi icon={Euro} label="Chiffre signé" value={`${stats.revenue.toLocaleString('fr-FR')} €`} hint="Depuis le 1er janvier" />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>À faire maintenant</CardTitle>
            <Link href="/dashboard/demandes" className="text-primary text-sm font-medium hover:underline">Toutes les demandes</Link>
          </CardHeader>
          <CardContent className="px-3">
            {todo.length === 0 ? (
              <p className="text-muted-foreground px-3 py-8 text-center text-sm">Tout est à jour. Les nouvelles demandes apparaîtront ici.</p>
            ) : (
              <ul className="divide-y">
                {todo.map(({ lead, kind }) => (
                  <li key={`${kind}-${lead.id}`}>
                    <Link href={`/dashboard/demandes/${lead.id}`} className="hover:bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-3">
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${kind === 'relance' ? 'bg-warning/15 text-warning' : 'bg-secondary text-primary'}`}>
                        {kind === 'relance' ? <Repeat className="size-4" /> : <Inbox className="size-4" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{lead.coupleName}</p>
                        <p className="text-muted-foreground truncate text-xs">{kind === 'relance' ? `Relance n°${lead.followUpCount + 1} à envoyer` : 'Attend votre réponse'}{lead.weddingDate ? ` · ${formatWeddingDate(lead.weddingDate)}` : ''}</p>
                      </div>
                      {draftIds.has(lead.id) && <Badge variant="gold"><Sparkles /> Brouillon prêt</Badge>}
                      {lead.dateConflict && <Badge variant="destructive">Date prise</Badge>}
                      <ArrowRight className="text-muted-foreground size-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Vos demandes sur 12 mois</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {LEAD_STATUSES.map((status) => {
              const value = pipeline.find((row) => row.status === status)?.value ?? 0;
              return (
                <div key={status}>
                  <div className="mb-1 flex justify-between text-sm"><span>{STATUS_META[status].label}</span><span className="font-medium tabular-nums">{value}</span></div>
                  <div className="bg-muted h-2 overflow-hidden rounded-full"><div className={status === 'gagne' ? 'bg-success h-full rounded-full' : status === 'perdu' ? 'bg-muted-foreground/40 h-full rounded-full' : 'bg-primary h-full rounded-full'} style={{ width: `${(value / pipelineMax) * 100}%` }} /></div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
