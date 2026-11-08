import type { Metadata } from 'next';
import Link from 'next/link';
import { after } from 'next/server';
import { redirect } from 'next/navigation';
import { and, asc, desc, eq } from 'drizzle-orm';
import { AlertTriangle, ArrowLeft, CalendarClock, FileText, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SOURCE_LABELS, STATUS_META } from '@/components/app/lead-status';
import { db } from '@/lib/db/drizzle';
import { priceItems, quotes, templates } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { nextDraftMode } from '@/lib/leads/render';
import { formatWeddingDate } from '@/lib/leads/render';
import { getLeadForTeam, getLeadMessages } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';
import { pullPrices } from '@/lib/google/price-sync';
import { cn } from '@/lib/utils';
import { AiPanel, DraftComposer, LeadInfoForm, ReceivedForm, StatusForm } from '../../demandes/[id]/lead-forms';
import { QuoteForm, QuoteHistory } from '../../demandes/[id]/quote-form';
import { AddToCalendarForm } from '../../agenda/calendar-form';

export const metadata: Metadata = { title: 'Client' };
export const dynamic = 'force-dynamic';

const dateTime = (date: Date) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(date);

export default async function CouplePage({ params }: { params: Promise<{ id: string }> }) {
  const { team, plan } = await requireTeam();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) redirect('/dashboard/clients?erreur=introuvable');
  const lead = await getLeadForTeam(team.id, id);
  if (!lead) redirect('/dashboard/clients?erreur=introuvable');
  // Tarifs relus dans le tableur Google après l'affichage : le prochain devis part des prix à jour.
  after(() => pullPrices(team.id, { maxAgeMs: 120_000 }));

  const [messages, teamTemplates, catalog, quoteHistory] = await Promise.all([
    getLeadMessages(team.id, lead.id),
    db.select().from(templates).where(eq(templates.teamId, team.id)).orderBy(asc(templates.kind), asc(templates.name)),
    db.select().from(priceItems).where(eq(priceItems.teamId, team.id)).orderBy(asc(priceItems.name)),
    db.select().from(quotes).where(and(eq(quotes.teamId, team.id), eq(quotes.leadId, lead.id))).orderBy(desc(quotes.createdAt)).limit(10),
  ]);
  const draft = messages.find((message) => message.kind === 'draft');
  const conversation = messages.filter((message) => message.kind !== 'draft');
  const followUpDue = Boolean(lead.nextFollowUpAt && lead.nextFollowUpAt <= new Date());
  const mode = nextDraftMode(conversation);

  return (
    <>
      <Link href="/dashboard/clients" className="text-muted-foreground hover:text-foreground mb-5 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" /> Clients</Link>
      <div className="mb-6 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground tracking-tight">{lead.coupleName}</h1>
            <p className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span>{formatWeddingDate(lead.weddingDate) || 'Date à confirmer'}</span>
              {lead.location && <span>· {lead.location}</span>}
              {lead.guests && <span>· {lead.guests} invités</span>}
              {lead.budget ? <span>· {lead.budget.toLocaleString('fr-FR')} €</span> : null}
            </p>
          </div>
          <Badge variant={STATUS_META[lead.status].variant}>{STATUS_META[lead.status].label}</Badge>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Sparkles className="size-4" /> Timeline & échanges</CardTitle><CardDescription>Historique des e-mails reçus du client et des réponses envoyées.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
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

          <Card>
            <CardHeader><CardTitle>Brouillon IA actif</CardTitle><CardDescription>Message suggéré par l’IA prêt à être envoyé.</CardDescription></CardHeader>
            <CardContent>
              {draft ? (
                <DraftComposer leadId={lead.id} draft={draft} canSendDirect={aiConfigured()} hasEmail={Boolean(lead.email && (process.env.GMAIL_USER || process.env.RESEND_API_KEY || process.env.BREVO_API_KEY))} mariages={lead.sourceUrl ? { status: null, note: null } : null} />
              ) : (
                <div className="space-y-3">
                  <p className="text-muted-foreground text-sm">Aucun brouillon pour le moment.</p>
                  <AiPanel leadId={lead.id} templates={teamTemplates} aiReady={aiConfigured()} mode={mode} hasDraft={false} />
                </div>
              )}
            </CardContent>
          </Card>

          <Card id="devis">
            <CardHeader><CardTitle className="flex items-center gap-2"><FileText className="size-4" /> Devis & documents</CardTitle><CardDescription>Devis associés au client, ou génération d’un nouveau devis.</CardDescription></CardHeader>
            <CardContent className="space-y-4">
              <QuoteForm leadId={lead.id} prices={catalog.filter((item) => item.active)} />
              <QuoteHistory quotes={quoteHistory} teamId={team.id} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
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
          <Card>
            <CardHeader><CardTitle>Agenda</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {lead.weddingDate ? (
                <>
                  <p className="text-muted-foreground text-sm">Ajouter cette date comme événement « Demande mariage » dans votre Google Agenda.</p>
                  <AddToCalendarForm leadId={lead.id} linked={Boolean(lead.googleCalendarEventId)} />
                </>
              ) : <p className="text-muted-foreground text-sm">Ajoutez une date de mariage pour créer un événement.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Dossier Drive associé</CardTitle></CardHeader>
            <CardContent>
              <p className="text-muted-foreground text-sm">Retrouvez les fichiers et documents du client dans Google Drive.</p>
              <Link href="/dashboard/fichiers" className="text-primary mt-3 inline-flex text-sm font-medium hover:underline">Ouvrir les fichiers</Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Informations</CardTitle></CardHeader>
            <CardContent><LeadInfoForm lead={lead} /></CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}