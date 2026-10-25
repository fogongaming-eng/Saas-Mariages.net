import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { asc, eq } from 'drizzle-orm';
import { AlertTriangle, ArrowLeft, CalendarClock, PhoneIncoming, Sparkles, Trash2 } from 'lucide-react';
import { ConfirmButton } from '@/components/confirm-button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';
import { db } from '@/lib/db/drizzle';
import { callEvents, templates } from '@/lib/db/schema';
import { and, desc } from 'drizzle-orm';
import { aiConfigured } from '@/lib/ai/draft';
import { formatWeddingDate } from '@/lib/leads/render';
import { canSendEmail, getLeadForTeam, getLeadMessages } from '@/lib/leads/service';
import { gmailSendAvailable } from '@/lib/google/gmail-send';
import { requireTeam } from '@/lib/team';
import { cn } from '@/lib/utils';
import { deleteLeadAction } from '../../actions';
import { AiPanel, DraftComposer, LeadInfoForm, ReceivedForm, StatusForm } from './lead-forms';
import { QuoteComposer } from './quote-composer';
import { listPriceItems, quotesForLead } from '@/lib/quotes/service';
import { businessProfiles } from '@/lib/db/schema';

export const metadata: Metadata = { title: 'Demande' };
export const dynamic = 'force-dynamic';

const dateTime = (date: Date) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(date);

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const { team, plan } = await requireTeam();
  const lead = await getLeadForTeam(team.id, Number((await params).id));
  if (!lead) notFound();
  const [messages, teamTemplates, canSend, viaGmail] = await Promise.all([
    getLeadMessages(team.id, lead.id),
    db.select().from(templates).where(eq(templates.teamId, team.id)).orderBy(asc(templates.kind), asc(templates.name)),
    canSendEmail(team.id),
    gmailSendAvailable(team.id),
  ]);
  const [items, leadQuotes, [profile]] = await Promise.all([
    listPriceItems(team.id),
    quotesForLead(team.id, lead.id),
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
  ]);
  const readyQuote = leadQuotes.find((quote) => quote.status === 'pret');
  const calls = await db.select().from(callEvents).where(and(eq(callEvents.leadId, lead.id), eq(callEvents.teamId, team.id), eq(callEvents.state, 'sonne'))).orderBy(desc(callEvents.createdAt)).limit(5);
  const busy = lead.google?.busy?.filter(Boolean) ?? [];
  const draft = messages.find((message) => message.kind === 'draft');
  const conversation = messages.filter((message) => message.kind !== 'draft');
  const followUpDue = Boolean(lead.nextFollowUpAt && lead.nextFollowUpAt <= new Date());

  return (
    <>
      <Link href="/dashboard/demandes" className="text-muted-foreground hover:text-foreground mb-5 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" /> Demandes</Link>
      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold">{lead.coupleName}</h1>
          <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span>{formatWeddingDate(lead.weddingDate) || 'Date inconnue'}</span>
            {lead.location && <span>· {lead.location}</span>}
            {lead.guests && <span>· {lead.guests} invités</span>}
            <span>· {SOURCE_LABELS[lead.source] ?? lead.source}</span>
          </p>
        </div>
        <Badge variant={STATUS_META[lead.status].variant} className="self-start text-sm sm:self-auto">{STATUS_META[lead.status].label}</Badge>
      </div>

      {!lead.dateConflict && busy.length > 0 && (
        <div className="bg-warning/10 mb-6 flex items-start gap-3 rounded-xl border border-warning/30 p-4 text-sm">
          <CalendarClock className="mt-0.5 size-4 shrink-0" />
          <p>Votre agenda Google contient déjà ce jour-là : <strong>{busy.slice(0, 3).join(', ')}</strong>. Vérifiez que vous êtes disponible avant de répondre.</p>
        </div>
      )}

      {lead.dateConflict && (
        <div className="bg-destructive/8 text-destructive mb-6 flex items-start gap-3 rounded-xl border border-destructive/20 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <p><strong>Cette date est déjà bloquée dans votre agenda.</strong> Les réponses rédigées par l’IA le mentionnent et proposent une alternative.</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <Card className={cn(draft && 'ring-gold/50 ring-2')}>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle className="flex items-center gap-2">{draft ? <><Sparkles className="text-gold size-4" /> Brouillon {draft.isFollowUp ? 'de relance' : 'de réponse'}</> : 'Préparer une réponse'}</CardTitle>
              {draft?.aiGenerated && <Badge variant="gold">Rédigé par l’IA</Badge>}
            </CardHeader>
            <CardContent className="space-y-5">
              {draft && <DraftComposer key={draft.id} leadId={lead.id} draft={draft} canSendDirect={canSend} hasEmail={Boolean(lead.email || lead.google?.replyTo)} viaGmail={viaGmail} quote={readyQuote ? { id: readyQuote.id, number: readyQuote.number } : null} />}
              <div className={cn(draft && 'border-t pt-5')}>
                <AiPanel leadId={lead.id} templates={teamTemplates} aiReady={aiConfigured()} followUpDue={followUpDue} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Devis</CardTitle></CardHeader>
            <CardContent>
              <QuoteComposer
                leadId={lead.id}
                items={items.map((item) => ({ id: item.id, name: item.name, description: item.description, unit: item.unit, priceCents: item.priceCents, vatRate: item.vatRate }))}
                defaults={{ validityDays: profile?.quoteValidityDays ?? 30, depositPercent: profile?.quoteDepositPercent ?? 30 }}
                quotes={leadQuotes.map((quote) => ({ id: quote.id, number: quote.number, ttcCents: quote.totals.ttcCents, status: quote.status, createdAt: quote.createdAt.toISOString() }))}
                aiReady={aiConfigured()}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Conversation</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              {conversation.length === 0 && <p className="text-muted-foreground text-sm">Aucun message pour l’instant.</p>}
              {conversation.map((message) => (
                <div key={message.id} className={cn('rounded-xl border p-4', message.kind === 'sent' ? 'bg-secondary/50 ml-6 border-transparent' : 'bg-card mr-6')}>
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
            <CardHeader><CardTitle>Informations</CardTitle></CardHeader>
            <CardContent><LeadInfoForm lead={lead} /></CardContent>
          </Card>
          {calls.length > 0 && (
            <Card className="gap-3">
              <CardHeader><CardTitle className="flex items-center gap-2"><PhoneIncoming className="size-4" /> Appels reçus</CardTitle></CardHeader>
              <CardContent>
                <ul className="text-muted-foreground space-y-1 text-sm">
                  {calls.map((call) => <li key={call.id}>{dateTime(call.createdAt)}</li>)}
                </ul>
              </CardContent>
            </Card>
          )}
          <form action={deleteLeadAction}>
            <input type="hidden" name="leadId" value={lead.id} />
            <ConfirmButton label="Supprimer la demande" confirmLabel="Confirmer la suppression" icon={<Trash2 />} />
          </form>
        </div>
      </div>
    </>
  );
}
