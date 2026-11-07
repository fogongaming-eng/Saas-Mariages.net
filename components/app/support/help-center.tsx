'use client';

import { useActionState, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  ArrowRight, BookOpen, CalendarCheck, CreditCard, FileSpreadsheet, Inbox, LifeBuoy, Loader2, Mail, MessageSquarePlus, Rocket, Search, Send, Sparkles, Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { askAssistantAction, createTicketAction } from '@/app/(app)/dashboard/aide/actions';
import type { SupportStatus, SupportTopic } from '@/lib/db/schema';
import type { AssistantAnswer } from '@/lib/support/assistant';
import { HELP_ARTICLES, HELP_TOPICS, searchArticles } from '@/lib/support/articles';
import { cn } from '@/lib/utils';

const TOPIC_ICONS: Record<SupportTopic, typeof Rocket> = {
  demarrer: Rocket, demandes: Inbox, emails: Mail, agenda: CalendarCheck, devis: BookOpen, fichiers: FileSpreadsheet, equipe: Users, compte: CreditCard, autre: LifeBuoy,
};
export const STATUS_VARIANTS: Record<SupportStatus, { label: string; variant: 'warning' | 'muted' | 'secondary' | 'success' }> = {
  nouveau: { label: 'Nouveau', variant: 'secondary' },
  en_attente: { label: 'En attente', variant: 'muted' },
  en_cours: { label: 'En cours', variant: 'secondary' },
  attente_utilisateur: { label: 'En attente de votre réponse', variant: 'warning' },
  resolu: { label: 'Résolu', variant: 'success' },
};
const SUGGESTIONS = ['Relier Google', 'Créer une tâche', 'QR code', 'Nouveau tableau', 'Nouvelle prestation'];

export type TicketRow = { id: number; subject: string; status: SupportStatus; updatedAt: string };

function TicketDialog({ open, onOpenChange, question, assistant, topic }: { open: boolean; onOpenChange: (open: boolean) => void; question: string; assistant: string | null; topic: SupportTopic }) {
  const [state, action] = useActionState(createTicketAction, {});
  return (
    <TactileDialog open={open} onOpenChange={onOpenChange}>
      <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-lg space-y-4 rounded-2xl p-5 sm:p-6">
        <TactileDialogHeader>
          <TactileDialogTitle>Écrire à l’équipe Aumatly</TactileDialogTitle>
          <TactileDialogDescription>Votre demande est suivie ici, avec son état, jusqu’à sa résolution.</TactileDialogDescription>
        </TactileDialogHeader>
        <form action={action} className="space-y-4">
          <input type="hidden" name="page" value="/dashboard/aide" />
          {assistant && <input type="hidden" name="assistant" value={assistant} />}
          <div className="space-y-1.5">
            <Label htmlFor="demande-sujet">Titre</Label>
            <Input id="demande-sujet" name="subject" required minLength={3} maxLength={160} defaultValue={question.slice(0, 160)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="demande-sujet-theme">Sujet</Label>
            <Select id="demande-sujet-theme" name="topic" defaultValue={topic}>
              {HELP_TOPICS.map((topic) => <option key={topic.key} value={topic.key}>{topic.title}</option>)}
              <option value="autre">Autre</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="demande-message">Votre message</Label>
            <Textarea id="demande-message" name="message" required minLength={10} maxLength={5000} rows={5} defaultValue={question ? `${question}\n\n` : ''} placeholder="Ce que vous vouliez faire, ce qui s’est passé, la page concernée…" />
          </div>
          {state.error && <p role="alert" className="text-destructive text-sm">{state.error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Annuler</Button>
            <SubmitButton pendingLabel="Envoi…"><Send /> Envoyer la demande</SubmitButton>
          </div>
        </form>
      </TactileDialogContent>
    </TactileDialog>
  );
}

/**
 * Centre d'aide, façon Canva : une grande recherche, les sujets, l'assistant qui répond à partir des articles, et les
 * demandes adressées à l'équipe Aumatly avec leur état.
 */
export function HelpCenter({ tickets }: { tickets: TicketRow[] }) {
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState<SupportTopic | null>(null);
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null);
  const [asked, setAsked] = useState('');
  const [asking, startAsking] = useTransition();
  const [ticket, setTicket] = useState(false);
  const results = useMemo(() => (query.trim() ? searchArticles(query) : []), [query]);
  const topicArticles = topic ? HELP_ARTICLES.filter((article) => article.topic === topic) : [];

  const ask = (question = query) => {
    const text = question.trim();
    if (!text) return;
    setAsked(text);
    startAsking(async () => setAnswer(await askAssistantAction(text)));
  };

  return (
    <div className="space-y-8">
      <section aria-labelledby="aide-titre" className="bg-card rounded-3xl border px-5 py-8 text-center sm:px-10 sm:py-12">
        <h2 id="aide-titre" className="text-2xl font-semibold tracking-tight sm:text-3xl">Comment pouvons-nous vous aider ?</h2>
        <form role="search" onSubmit={(event) => { event.preventDefault(); ask(); }} className="relative mx-auto mt-6 max-w-2xl">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setTopic(null); }}
            placeholder="Décrivez ce que vous cherchez : « connecter un téléphone », « relances »…"
            aria-label="Rechercher dans l’aide"
            className="h-14 rounded-2xl pr-32 pl-12 text-base"
          />
          <Button type="submit" size="sm" className="absolute top-1/2 right-2 -translate-y-1/2" disabled={!query.trim() || asking}>
            {asking ? <Loader2 className="animate-spin" /> : <Sparkles />} Demander
          </Button>
        </form>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <button key={suggestion} type="button" onClick={() => { setQuery(suggestion); setTopic(null); }} className="text-muted-foreground hover:text-foreground rounded-full border px-3 py-1 text-xs transition-colors">
              {suggestion}
            </button>
          ))}
        </div>
      </section>

      {(asking || answer) && (
        <section aria-label="Réponse de l’assistant" aria-live="polite" className="bg-card space-y-3 rounded-2xl border p-5">
          <p className="text-muted-foreground flex items-center gap-2 text-xs font-semibold tracking-wide uppercase"><Sparkles className="size-3.5" aria-hidden /> Assistant Aumatly</p>
          {asking ? (
            <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" aria-hidden /> Recherche dans l’aide…</p>
          ) : answer && (
            <>
              <p className="text-muted-foreground text-sm">« {asked} »</p>
              {answer.answer && <p className="text-sm leading-relaxed whitespace-pre-line">{answer.answer}</p>}
              {answer.note && <p className="text-muted-foreground text-sm">{answer.note}</p>}
              {answer.articles.length > 0 && (
                <ul className="space-y-1.5">
                  {answer.articles.map((article) => (
                    <li key={article.slug}>
                      <Link href={`/dashboard/aide/${article.slug}`} className="hover:bg-muted/60 flex items-start gap-3 rounded-xl border px-3 py-2 transition-colors">
                        <BookOpen className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                        <span className="min-w-0"><span className="block text-sm font-medium">{article.title}</span><span className="text-muted-foreground block text-xs">{article.summary}</span></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                <span className="text-muted-foreground text-sm">{answer.resolved ? 'Ça ne répond pas à votre question ?' : 'L’équipe Aumatly peut vous répondre.'}</span>
                <Button type="button" variant={answer.resolved ? 'outline' : 'default'} size="sm" onClick={() => setTicket(true)}><MessageSquarePlus /> Écrire à l’équipe</Button>
              </div>
            </>
          )}
        </section>
      )}

      {query.trim() && !answer && !asking && (
        <section aria-label="Articles trouvés" className="space-y-2">
          <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">{results.length ? `Articles · ${results.length}` : 'Aucun article'}</h2>
          {results.length ? (
            <ul className="grid gap-2 md:grid-cols-2">
              {results.map((article) => (
                <li key={article.slug}>
                  <Link href={`/dashboard/aide/${article.slug}`} className="bg-card hover:border-foreground/30 block h-full rounded-xl border px-4 py-3 transition-colors">
                    <span className="block text-sm font-medium">{article.title}</span>
                    <span className="text-muted-foreground block text-xs">{article.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted-foreground text-sm">Aucun article ne correspond. « Demander » interroge l’assistant ; l’équipe Aumatly peut aussi vous répondre.</p>}
        </section>
      )}

      <section aria-labelledby="aide-sujets" className="space-y-3">
        <h2 id="aide-sujets" className="text-lg font-semibold">Parcourir par sujet</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {HELP_TOPICS.map((entry) => {
            const Icon = TOPIC_ICONS[entry.key];
            const count = HELP_ARTICLES.filter((article) => article.topic === entry.key).length;
            return (
              <li key={entry.key}>
                <button
                  type="button"
                  aria-pressed={topic === entry.key}
                  onClick={() => { setTopic(topic === entry.key ? null : entry.key); setQuery(''); setAnswer(null); }}
                  className={cn('bg-card hover:border-foreground/30 flex h-full w-full flex-col gap-2 rounded-2xl border p-4 text-left transition-colors', topic === entry.key && 'border-foreground/40 bg-muted/40')}
                >
                  <Icon className="size-5" aria-hidden />
                  <span className="text-sm font-semibold">{entry.title}</span>
                  <span className="text-muted-foreground text-xs">{entry.description}</span>
                  <span className="text-muted-foreground mt-auto text-xs">{count} article{count > 1 ? 's' : ''}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {topic && (
          <ul className="grid gap-2 md:grid-cols-2" aria-label={`Articles : ${HELP_TOPICS.find((entry) => entry.key === topic)?.title}`}>
            {topicArticles.map((article) => (
              <li key={article.slug}>
                <Link href={`/dashboard/aide/${article.slug}`} className="bg-card hover:border-foreground/30 flex h-full items-center gap-3 rounded-xl border px-4 py-3 transition-colors">
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{article.title}</span><span className="text-muted-foreground block text-xs">{article.summary}</span></span>
                  <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="aide-demandes" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="aide-demandes" className="text-lg font-semibold">Vos demandes d’assistance</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => { setAsked(''); setAnswer(null); setTicket(true); }}><MessageSquarePlus /> Écrire à l’équipe</Button>
        </div>
        {tickets.length === 0 ? (
          <p className="text-muted-foreground rounded-2xl border border-dashed px-4 py-6 text-center text-sm">Aucune demande pour l’instant. L’assistant répond tout de suite ; l’équipe Aumatly prend le relais si besoin.</p>
        ) : (
          <ul className="divide-y rounded-2xl border">
            {tickets.map((row) => (
              <li key={row.id}>
                <Link href={`/dashboard/aide/demandes/${row.id}`} className="hover:bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 transition-colors">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{row.subject}</span>
                  <Badge variant={STATUS_VARIANTS[row.status].variant}>{STATUS_VARIANTS[row.status].label}</Badge>
                  <span className="text-muted-foreground text-xs">{new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' }).format(new Date(row.updatedAt))}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {ticket && (
        <TicketDialog
          open
          onOpenChange={setTicket}
          question={asked}
          assistant={answer?.answer ?? null}
          // Le sujet de l'article le plus proche, sinon celui qu'on parcourait.
          topic={HELP_ARTICLES.find((article) => article.slug === answer?.articles[0]?.slug)?.topic ?? topic ?? 'autre'}
        />
      )}
    </div>
  );
}
