import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CreditCard, Euro, Inbox, Mail, MessageSquarePlus, ShieldAlert, Store } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { db } from '@/lib/db/drizzle';
import { requireAdmin } from '@/lib/admin/guard';
import { listContactMessages, listFeedback, listTeams, platformStats, signupsPerDay } from '@/lib/admin/service';
import { isPaying } from '@/lib/payments/billing';
import { stripeConfigured } from '@/lib/payments/stripe';
import { aiConfigured } from '@/lib/ai/draft';
import { ollamaConfig } from '@/lib/ai/ollama';
import { answerFeedbackAction, markMessageRead } from './actions';
import { STATE_LABEL, runDoctor } from '@/lib/integrations/doctor';
import { adminListTickets } from '@/lib/support/service';

export const metadata: Metadata = { title: 'Espace fondateur' };
export const dynamic = 'force-dynamic';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Europe/Paris' });
const dateTimeFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });
const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const FEEDBACK_STATUS = {
  nouveau: { label: 'Reçu', variant: 'warning' },
  pris_en_charge: { label: 'En cours', variant: 'muted' },
  livre: { label: 'Disponible', variant: 'success' },
  refuse: { label: 'Pas retenu', variant: 'muted' },
} as const;
const euros = (cents: number) => `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Inbox; label: string; value: string; hint: string }) {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="px-5">
        <div className="text-muted-foreground flex items-center gap-2 text-sm"><Icon className="size-4" />{label}</div>
        <p className="mt-3 text-3xl font-semibold tabular-nums">{value}</p>
        <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      </CardContent>
    </Card>
  );
}

function StatusRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <AlertTriangle className="text-warning mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-muted-foreground text-xs">{detail}</p>
      </div>
    </li>
  );
}

export default async function FounderPage() {
  await requireAdmin();
  const [stats, series, teamRows, messages, retours, checks] = await Promise.all([
    platformStats(db), signupsPerDay(db, 14), listTeams(db), listContactMessages(db, 50), listFeedback(db, 50),
    // Agent de connexion en lecture seule : vrais appels aux services, aucune modification.
    runDoctor({ env: { ...process.env }, repair: false }),
  ]);
  // Demandes d'assistance qui attendent l'équipe (nouvelles, en attente, en cours).
  const openTickets = (await adminListTickets()).filter((row) => ['nouveau', 'en_attente', 'en_cours'].includes(row.ticket.status)).length;
  const peak = Math.max(1, ...series.map((d) => d.value));
  const signups14 = series.reduce((total, d) => total + d.value, 0);
  const agentsOff = process.env.AGENTS_DISABLED === 'true';
  const ai = ollamaConfig() ? 'Ollama (local, gratuit)' : aiConfigured() ? 'Claude (API Anthropic)' : null;

  return (
    <>
      <PageHeader title="Espace fondateur" description="La plateforme d’un coup d’œil : prestataires, abonnements, IA et messages reçus. Visible seulement par les adresses de ADMIN_EMAILS." />
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        <Button asChild variant={openTickets ? 'default' : 'outline'}><Link href="/dashboard/fondateur/support">Assistance{openTickets ? ` · ${openTickets} à traiter` : ''}</Link></Button>
        <Button asChild variant="outline"><Link href="/dashboard/fondateur/paperclip">Paperclip · agents développeurs</Link></Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi icon={Store} label="Prestataires" value={String(stats.teamsTotal)} hint={`+${stats.teamsNew} ces 7 derniers jours`} />
        <Kpi icon={CreditCard} label="Abonnés payants" value={String(stats.paying)} hint={stats.teamsTotal ? `${Math.round((stats.paying / stats.teamsTotal) * 100)} % des prestataires` : 'Aucun prestataire'} />
        <Kpi icon={Inbox} label="Demandes reçues" value={String(stats.leadsWeek)} hint={`7 derniers jours · ${stats.leadsMonth} sur 30 jours`} />
        <Kpi icon={Euro} label="Coût IA" value={euros(stats.costMonth)} hint={`30 jours · ${stats.runsMonth} exécution${stats.runsMonth > 1 ? 's' : ''}, ${stats.failedMonth} en échec`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Inscriptions</CardTitle>
            <CardDescription>{signups14} sur les 14 derniers jours</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex h-36 items-end gap-0.5" role="img" aria-label={`Inscriptions par jour : ${series.map((d) => `${dayFmt.format(new Date(d.day))} ${d.value}`).join(', ')}`}>
              {series.map((d) => (
                <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${dayFmt.format(new Date(d.day))} : ${d.value}`}>
                  <div className="bg-foreground/80 group-hover:bg-foreground w-full rounded-t-[4px]" style={{ height: d.value ? `${(d.value / peak) * 100}%` : '1px', opacity: d.value ? 1 : 0.25 }} />
                  <span className="bg-popover text-popover-foreground pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md border px-2 py-1 text-xs whitespace-nowrap shadow-sm group-hover:block">
                    {dayFmt.format(new Date(d.day))} · {d.value}
                  </span>
                </div>
              ))}
            </div>
            <div className="text-muted-foreground mt-2 flex justify-between text-xs">
              <span>{dayFmt.format(new Date(series[0]!.day))}</span><span>{dayFmt.format(new Date(series.at(-1)!.day))}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>État de la plateforme</CardTitle></CardHeader>
          <CardContent className="px-0">
            <ul className="divide-y">
              <StatusRow ok={!agentsOff} label={agentsOff ? 'Agents arrêtés' : 'Agents en marche'} detail={agentsOff ? 'AGENTS_DISABLED=true : aucune IA ne s’exécute.' : 'Arrêt d’urgence : AGENTS_DISABLED=true.'} />
              <StatusRow ok={Boolean(ai)} label={ai ? `IA : ${ai}` : 'IA non configurée'} detail={ai ? 'Chaque appel est tracé et plafonné.' : 'Réponses préparées sans IA (modèle de secours).'} />
              <StatusRow ok={stripeConfigured()} label={stripeConfigured() ? 'Paiement actif' : 'Paiement désactivé'} detail={stripeConfigured() ? 'Webhook Stripe idempotent.' : 'À activer après les premiers clients (STRIPE_SECRET_KEY).'} />
              <StatusRow ok={stats.openEscalations === 0} label={`${stats.openEscalations} escalade${stats.openEscalations > 1 ? 's' : ''} ouverte${stats.openEscalations > 1 ? 's' : ''}`} detail={`${stats.violationsWeek} règle${stats.violationsWeek > 1 ? 's' : ''} de la constitution déclenchée${stats.violationsWeek > 1 ? 's' : ''} en 7 jours.`} />
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6 min-w-0">
        <CardHeader>
          <CardTitle>Connexions de la plateforme</CardTitle>
          <CardDescription>Vérifiées à l’instant par l’agent de connexion. Pour réparer ou configurer : <code className="bg-muted rounded px-1">npm run connexions</code>.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <ul className="divide-y">
            {checks.map((check) => (
              <li key={check.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-6 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-medium">{check.label}</p>
                  <p className="text-muted-foreground text-xs break-words">{check.detail}</p>
                  {check.todo && check.state !== 'operationnelle' && <p className="mt-1 text-xs break-words">→ {check.todo}</p>}
                </div>
                <Badge variant={check.state === 'operationnelle' ? 'success' : check.state === 'facultative' ? 'muted' : 'warning'}>{STATE_LABEL[check.state]}</Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card className="mt-6 min-w-0">
        <CardHeader>
          <CardTitle>Prestataires</CardTitle>
          <CardDescription>Du plus récent au plus ancien.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {teamRows.length === 0 ? (
            <p className="text-muted-foreground px-6 py-6 text-sm">Aucun prestataire inscrit pour l’instant.</p>
          ) : (
            <ul className="divide-y">
              {teamRows.map((team) => (
                <li key={team.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-6 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate text-sm font-medium">{team.name}</p>
                    <p className="text-muted-foreground truncate text-xs">{team.ownerEmail ?? 'Sans propriétaire'} · inscrit le {dateFmt.format(team.createdAt)}</p>
                  </div>
                  <span className="text-muted-foreground text-xs tabular-nums">{team.leads} demande{team.leads > 1 ? 's' : ''}{team.lastLead ? ` · dernière le ${dateFmt.format(team.lastLead)}` : ''}</span>
                  {isPaying(team.status)
                    ? <Badge variant="success">{team.planName ?? 'Payant'}{team.status === 'trialing' ? ' · essai' : ''}</Badge>
                    : <Badge variant="muted">Gratuit</Badge>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="mt-6 min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Mail className="size-4" /> Messages du site</CardTitle>
          <CardDescription>{stats.unread} non lu{stats.unread > 1 ? 's' : ''} · formulaire de contact de la page d’accueil.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {messages.length === 0 ? (
            <p className="text-muted-foreground px-6 py-6 text-sm">Aucun message reçu.</p>
          ) : (
            <ul className="divide-y">
              {messages.map((message) => (
                <li key={message.id} className="px-6 py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-sm font-medium">{message.name}</p>
                    <a href={`mailto:${message.email}`} className="text-muted-foreground min-w-0 truncate text-xs hover:underline">{message.email}</a>
                    <span className="text-muted-foreground text-xs">{dateTimeFmt.format(message.createdAt)}</span>
                    {!message.readAt && <Badge variant="warning">Non lu</Badge>}
                    {!message.readAt && (
                      <form action={markMessageRead} className="ml-auto">
                        <input type="hidden" name="id" value={message.id} />
                        <Button type="submit" size="sm" variant="outline">Marquer comme lu</Button>
                      </form>
                    )}
                  </div>
                  <p className="text-muted-foreground mt-2 text-sm break-words whitespace-pre-line">{message.message}</p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>


      <Card className="mt-6 min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><MessageSquarePlus className="size-4" /> Retours des prestataires</CardTitle>
          <CardDescription>« Une idée ? Un souci ? » dans l’application. L’équipe d’agents les lit aussi (/api/agents/signaux) et y répond ; le prestataire voit le statut et la note.</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {retours.length === 0 ? (
            <p className="text-muted-foreground px-6 py-6 text-sm">Aucun retour pour l’instant.</p>
          ) : (
            <ul className="divide-y">
              {retours.map((retour) => (
                <li key={retour.id} className="px-6 py-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="text-sm font-medium">{retour.teamName}</p>
                    <Badge variant="muted">{retour.kind === 'idee' ? 'Idée' : 'Problème'}</Badge>
                    <span className="text-muted-foreground text-xs">{dateTimeFmt.format(retour.createdAt)}{retour.page ? ` · ${retour.page}` : ''}</span>
                    <Badge variant={FEEDBACK_STATUS[retour.status].variant} className="ml-auto">{FEEDBACK_STATUS[retour.status].label}</Badge>
                  </div>
                  <p className="text-muted-foreground mt-2 text-sm break-words whitespace-pre-line">{retour.message}</p>
                  {retour.agentNote && <p className="mt-1 text-xs break-words">Réponse : {retour.agentNote}</p>}
                  <form action={answerFeedbackAction} className="mt-3 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={retour.id} />
                    <label className="sr-only" htmlFor={`statut-${retour.id}`}>Suite donnée</label>
                    <select id={`statut-${retour.id}`} name="status" defaultValue={retour.status === 'nouveau' ? 'pris_en_charge' : retour.status} className="border-input bg-card h-9 rounded-xl border px-3 text-sm">
                      <option value="pris_en_charge">En cours</option>
                      <option value="livre">Disponible</option>
                      <option value="refuse">Pas retenu</option>
                    </select>
                    <label className="sr-only" htmlFor={`note-${retour.id}`}>Note pour le prestataire</label>
                    <input id={`note-${retour.id}`} name="note" maxLength={1000} defaultValue={retour.agentNote ?? ''} placeholder="Note lue par le prestataire" className="border-input bg-card h-9 min-w-0 flex-1 basis-48 rounded-xl border px-3 text-sm" />
                    <Button type="submit" size="sm" variant="outline">Répondre</Button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-muted-foreground mt-6 text-xs"><ShieldAlert className="mr-1.5 inline size-3.5 align-[-2px]" />Cet espace ne modifie jamais les données d’un prestataire : il marque seulement un message comme lu et répond à un retour. Le détail de chaque exécution d’agent est tracé dans agent_runs et agent_steps.</p>
    </>
  );
}
