import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { and, asc, desc, eq } from 'drizzle-orm';
import { AlertTriangle, ArrowLeft, CalendarClock, ChefHat, FileText, Sparkles, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';
import { db } from '@/lib/db/drizzle';
import { priceItems, quotes, templates } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { nextDraftMode } from '@/lib/leads/render';
import { SEND_REASON_LABEL, latestSend } from '@/lib/mariages/sends';
import { emailConfigured } from '@/lib/email';
import { formatWeddingDate } from '@/lib/leads/render';
import { getLeadForTeam, getLeadMessages } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { pullPrices } from '@/lib/google/price-sync';
import { cn } from '@/lib/utils';
import { deleteLeadAction } from '../../actions';
import { AiPanel, DraftComposer, LeadInfoForm, ReceivedForm, StatusForm } from './lead-forms';
import { QuoteForm, QuoteHistory } from './quote-form';
import { AddToCalendarForm } from '../../agenda/calendar-form';
import { ProductionPlanner } from '@/components/app/production/production-planner';
import { listTasks, teamMembersOf } from '@/lib/production/service';
import { taskState } from '@/lib/production/labels';

export const metadata: Metadata = { title: 'Demande' };
export const dynamic = 'force-dynamic';

const dateTime = (date: Date) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(date);

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { team, plan, user } = await requireTeam();
  const lead = await getLeadForTeam(team.id, Number((await params).id));
  if (!lead) notFound();
  // Tarifs relus dans le tableur Google après l'affichage : le prochain devis part des prix à jour.
  after(() => pullPrices(team.id, { maxAgeMs: 120_000 }));
  const [messages, teamTemplates, catalog, quoteHistory, members, production] = await Promise.all([
    getLeadMessages(team.id, lead.id),
    db.select().from(templates).where(eq(templates.teamId, team.id)).orderBy(asc(templates.kind), asc(templates.name)),
    db.select().from(priceItems).where(eq(priceItems.teamId, team.id)).orderBy(asc(priceItems.name)),
    db.select().from(quotes).where(and(eq(quotes.teamId, team.id), eq(quotes.leadId, lead.id))).orderBy(desc(quotes.createdAt)).limit(10),
    teamMembersOf(team.id),
    listTasks(team.id, { leadId: lead.id, includeDone: true, kind: 'production' }),
  ]);
  const productionDone = production.filter((task) => task.status === 'terminee').length;
  const draft = messages.find((message) => message.kind === 'draft');
  const conversation = messages.filter((message) => message.kind !== 'draft');
  const lastSend = await latestSend(db as never, team.id, lead.id);
  const sendNote = lastSend && draft && lastSend.draftId === draft.id
    ? lastSend.status === 'en_cours' ? 'Le robot est en train de poster cette réponse sur Mariages.net…'
      : lastSend.status === 'a_terminer' || lastSend.status === 'erreur' ? `Pas encore parti : ${SEND_REASON_LABEL[lastSend.reason ?? ''] ?? lastSend.reason ?? 'à vérifier'} Vous pouvez relancer.`
      : null
    : null;
  const followUpDue = Boolean(lead.nextFollowUpAt && lead.nextFollowUpAt <= new Date());

  return (
    <>
      <Link href="/dashboard/demandes" className="text-muted-foreground hover:text-foreground mb-5 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" /> Demandes</Link>
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">{lead.coupleName}</h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>{formatWeddingDate(lead.weddingDate) || 'Date inconnue'}</span>
            {lead.location && <span>· {lead.location}</span>}
            {lead.guests && <span>· {lead.guests} invités</span>}
            <span>· {SOURCE_LABELS[lead.source] ?? lead.source}</span>
          </p>
        </div>
        <Badge variant={STATUS_META[lead.status].variant} className="self-start text-sm sm:self-auto">{STATUS_META[lead.status].label}</Badge>
      </div>

      {lead.dateConflict && (
        <div className="bg-destructive/8 text-destructive mb-6 flex items-start gap-3 rounded-lg border border-destructive/20 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p><strong>Cette date est déjà bloquée dans votre agenda.</strong> Les réponses rédigées par l’IA le mentionnent et proposent une alternative.</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card className={cn(draft && 'ring-ring/40 ring-2')}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">{draft ? <><Sparkles className="text-muted-foreground size-4" /> Brouillon {draft.isFollowUp ? 'de relance' : 'de réponse'}</> : (nextDraftMode(conversation) === 'relance' ? 'Préparer une relance' : 'Préparer une réponse')}</CardTitle>
              {draft?.aiGenerated && <Badge variant="secondary">Rédigé par l’IA</Badge>}
            </CardHeader>
            <CardContent className="space-y-5">
              {draft && <DraftComposer key={draft.id} leadId={lead.id} draft={draft} canSendDirect={emailConfigured()} hasEmail={Boolean(lead.email)} mariages={lead.sourceUrl ? { status: lastSend?.draftId === draft.id ? lastSend.status : null, note: sendNote } : null} />}
              <div className={cn(draft && 'border-t pt-5')}>
                <AiPanel leadId={lead.id} templates={teamTemplates} aiReady={aiConfigured()} mode={nextDraftMode(conversation)} hasDraft={Boolean(draft)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Conversation</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {conversation.length === 0 && <p className="text-muted-foreground text-sm">Aucun message pour l’instant.</p>}
              {conversation.map((message) => (
                <div key={message.id} className={cn('rounded-lg border p-4', message.kind === 'sent' ? 'bg-secondary/50 ml-6 border-transparent' : 'bg-card mr-6')}>
                  <div className="text-muted-foreground mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-foreground font-medium">{message.kind === 'sent' ? (message.isFollowUp ? 'Votre relance' : 'Votre réponse') : lead.coupleName}</span>
                    <span>{dateTime(message.createdAt)}</span>
                  </div>
                  {message.subject && <p className="mb-1 text-sm font-medium">{message.subject}</p>}
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.body}</p>
                </div>
              ))}
              <ReceivedForm leadId={lead.id} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card id="devis">
            <CardHeader><CardTitle className="flex items-center gap-2"><FileText className="size-4" /> Devis Word</CardTitle><CardDescription>Les informations du couple sont reprises automatiquement. Les prix viennent uniquement de votre catalogue ; le document reste à relire avant envoi.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <QuoteForm leadId={lead.id} prices={catalog.filter((item) => item.active)} />
              <QuoteHistory quotes={quoteHistory} teamId={team.id} />
            </CardContent>
          </Card>
          <Card id="production" className="gap-4">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ChefHat className="size-4" /> Production</CardTitle>
              <CardDescription>Les recettes et préparations de l’événement, confiées à l’équipe : chacun indique son temps et les tâches se placent avant le mariage.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {production.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm">{production.length} tâche{production.length > 1 ? 's' : ''} envoyée{production.length > 1 ? 's' : ''}, {productionDone} terminée{productionDone > 1 ? 's' : ''}.</p>
                  <ul className="divide-y rounded-lg border">
                    {production.slice(0, 8).map((task) => {
                      const state = taskState(task);
                      return (
                        <li key={task.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                          <Link href={`/dashboard/agenda/taches?portee=equipe&tache=${task.id}`} className="min-w-0 flex-1 truncate underline-offset-4 hover:underline">{task.title}</Link>
                          <span className="text-muted-foreground hidden truncate text-xs sm:inline">{task.assignee?.name ?? 'à confier'}</span>
                          <Badge variant={state.variant}>{state.label}</Badge>
                        </li>
                      );
                    })}
                  </ul>
                  {production.length > 8 && <Link href="/dashboard/agenda/taches?portee=equipe" className="text-muted-foreground text-xs underline-offset-4 hover:underline">Voir les {production.length} tâches</Link>}
                </div>
              )}
              <ProductionPlanner
                leadId={lead.id}
                quotes={quoteHistory.map((quote) => ({ id: quote.id, status: quote.status, createdAt: quote.createdAt.toISOString() }))}
                members={members.map((member) => ({ userId: member.userId, name: member.name, job: member.job }))}
                me={user.id}
                weddingDate={lead.weddingDate}
              />
            </CardContent>
          </Card>
          <Card className="gap-4">
            <CardHeader><CardTitle>Statut</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <StatusForm lead={lead} />
              {lead.nextFollowUpAt && (
                <p className="text-muted-foreground flex items-start gap-2 text-xs">
                  <CalendarClock className="mt-0.5 size-3.5 shrink-0" />
                  <span>Relance n°{lead.followUpCount + 1} {followUpDue ? 'à envoyer maintenant' : `prévue le ${dateTime(lead.nextFollowUpAt)}`}{team.autoFollowUp && plan.autoFollowUp ? ' (automatique)' : ''}.</span>
                </p>
              )}
            </CardContent>
          </Card>
          <Card className="gap-4">
            <CardHeader><CardTitle>Agenda</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {lead.weddingDate ? (
                <>
                  <p className="text-muted-foreground text-sm">Ajouter cette date comme événement « Demande mariage » dans votre Google Agenda. Cette action n’envoie aucune invitation.</p>
                  <AddToCalendarForm leadId={lead.id} linked={Boolean(lead.googleCalendarEventId)} />
                </>
              ) : <p className="text-muted-foreground text-sm">Ajoutez une date de mariage pour créer un événement dans Google Agenda.</p>}
            </CardContent>
          </Card>
          <Card className="gap-4">
            <CardHeader><CardTitle>Informations</CardTitle></CardHeader>
            <CardContent><LeadInfoForm lead={lead} /></CardContent>
          </Card>
          <form action={deleteLeadAction}>
            <input type="hidden" name="leadId" value={lead.id} />
            <button type="submit" className="text-muted-foreground hover:text-destructive inline-flex items-center gap-1.5 text-sm"><Trash2 className="size-4" /> Supprimer la demande</button>
          </form>
        </div>
      </div>
    </>
  );
}
