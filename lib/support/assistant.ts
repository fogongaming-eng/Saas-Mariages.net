import 'server-only';

import { randomUUID } from 'node:crypto';
import { db } from '@/lib/db/drizzle';
import { aiConfigured } from '@/lib/ai/draft';
import { generateSupportAnswer, type SupportAnswerResult } from '@/lib/ai/support-answer';
import { drizzleControlStore } from '@/lib/control/store';
import { runAgent, type ControlStore } from '@/lib/control/runner';
import { searchArticles, type HelpArticle } from './articles';

export type AssistantAnswer = {
  /** Réponse rédigée par l'IA à partir des articles, ou `null` sans IA : les articles suffisent alors. */
  answer: string | null;
  articles: Pick<HelpArticle, 'slug' | 'title' | 'summary'>[];
  /** Les articles répondent-ils ? Sinon, l'équipe Aumatly prend le relais (demande d'assistance). */
  resolved: boolean;
  /** Pourquoi l'IA n'a pas rédigé de réponse (affiché discrètement). */
  note: string | null;
};

const NOTES: Record<Extract<SupportAnswerResult, { ok: false }>['reason'], string> = {
  not_configured: 'Voici les articles qui répondent le mieux.',
  unavailable: 'L’assistant ne répond pas pour le moment : voici les articles qui répondent le mieux.',
  invalid: 'Voici les articles qui répondent le mieux.',
  refused: 'Voici les articles qui répondent le mieux.',
};

const articleText = (article: HelpArticle) => [
  `[${article.slug}] ${article.title}`,
  article.summary,
  ...(article.steps ?? []).map((step, index) => `${index + 1}. ${step}`),
  ...article.body,
  article.action ? `Lien : ${article.action.label} (${article.action.href})` : '',
].filter(Boolean).join('\n');

/**
 * Répond à une question d'aide : les articles les plus proches d'abord (règles écrites), puis, si l'IA est configurée,
 * une réponse rédigée à partir d'eux seuls (sous `runAgent` : trace, plafonds, arrêt d'urgence).
 */
export async function answerQuestion(
  teamId: number,
  question: string,
  options: { store?: ControlStore; generate?: typeof generateSupportAnswer } = {},
): Promise<AssistantAnswer> {
  const text = question.trim().slice(0, 500);
  const found = searchArticles(text, 4);
  const articles = found.map(({ slug, title, summary }) => ({ slug, title, summary }));
  if (!text) return { answer: null, articles: [], resolved: false, note: null };
  if (!found.length) {
    return { answer: null, articles: [], resolved: false, note: 'Aucun article ne correspond : décrivez votre question à l’équipe Aumatly, elle vous répond ici.' };
  }
  const generate = options.generate ?? (aiConfigured() ? generateSupportAnswer : null);
  if (!generate) return { answer: null, articles, resolved: true, note: NOTES.not_configured };
  const sources = found.map(articleText).join('\n\n');
  type Inner = { ok: true; answer: string; slugs: string[]; resolved: boolean } | { ok: false; reason: Extract<SupportAnswerResult, { ok: false }>['reason'] };
  const run = await runAgent<Inner>(options.store ?? drizzleControlStore(db), {
    agent: 'assistance',
    teamId,
    trigger: 'aide.question',
    idempotencyKey: `aide:${teamId}:${randomUUID()}`,
    summarize: (value) => value.ok ? { ok: true, articles: value.slugs, resolved: value.resolved } : { ok: false, reason: value.reason },
  }, async (ctx) => {
    const result = await ctx.llm('repondre_aide', { question: text, articles: found.map((article) => article.slug) }, () => generate(text, sources), (value) => value.ok ? value.usage ?? null : null);
    if (!result.ok) return { ok: false, reason: result.reason };
    // Seuls les articles fournis peuvent être cités.
    const known = new Set(found.map((article) => article.slug));
    const slugs = result.answer.slugs.filter((slug) => known.has(slug));
    await ctx.decision('reponse_aide', { articles: slugs, resolved: result.answer.resolved, humanApprovalRequired: false });
    return { ok: true, answer: result.answer.answer.trim(), slugs, resolved: result.answer.resolved };
  });
  if ((run.status === 'succeeded' || run.status === 'escalated') && run.value.ok) {
    const cited = run.value.slugs.length ? articles.filter((article) => run.value.ok && run.value.slugs.includes(article.slug)) : articles.slice(0, 2);
    return { answer: run.value.answer, articles: cited.length ? cited : articles.slice(0, 2), resolved: run.value.resolved, note: null };
  }
  const reason = run.status === 'succeeded' || run.status === 'escalated' ? (run.value.ok ? 'invalid' : run.value.reason) : 'unavailable';
  return { answer: null, articles, resolved: true, note: NOTES[reason] };
}
