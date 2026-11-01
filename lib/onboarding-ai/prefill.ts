import 'server-only';

import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { db } from '@/lib/db/drizzle';
import { leadMessages, mailItems, priceItems, profileSuggestions, templates, type ProfileSuggestionData } from '@/lib/db/schema';
import { drizzleControlStore } from '@/lib/control/store';
import { runAgent, type ControlStore } from '@/lib/control/runner';
import { generateProfileProposal, type ProfileProposalResult } from '@/lib/ai/profile-suggestion';
import { googleAccessForDestination, googleDestinationsForTeam } from '@/lib/google/connection';
import { fetchGoogleProfile } from '@/lib/google/profile';
import { gmailClient } from '@/lib/mailbox/gmail-api';
import { checkProposal, profileSources, type ProfileSourceInput } from './profile-sources';

export type PrefillResult =
  | { ok: true; data: ProfileSuggestionData; sources: string[]; checks: string[] }
  | { ok: false; error: string };

const running = new Map<number, Promise<PrefillResult>>();

/** Texte brut d'un e-mail HTML (balises retirées), pour les messages envoyés sans version texte. */
function htmlToText(html: string): string {
  return html.replace(/<(?:br|\/p|\/div|\/li)\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*/g, '\n\n').trim();
}

/** Les e-mails envoyés par le prestataire (Gmail accordé) et le nom de son compte Google : jamais ceux d'un autre espace. */
async function readGoogle(teamId: number): Promise<{ sent: ProfileSourceInput['sentEmails']; name: string | null; email: string | null }> {
  const rows = await googleDestinationsForTeam(teamId, 'gmail');
  const destination = rows.find((row) => row.config.reconnect !== 'true');
  if (!destination) return { sent: [], name: null, email: null };
  const { accessToken } = await googleAccessForDestination(teamId, destination.id, 'gmail');
  const gmail = gmailClient(accessToken);
  const ids = await gmail.list('in:sent newer_than:2y -in:chats', 20);
  const sent: ProfileSourceInput['sentEmails'] = [];
  for (let index = 0; index < ids.length; index += 5) {
    const batch = await Promise.all(ids.slice(index, index + 5).map((id) => gmail.get(id).catch(() => null)));
    for (const message of batch) {
      const text = message?.text?.trim() || (message?.html ? htmlToText(message.html) : '');
      if (message && text) sent.push({ subject: message.subject, to: message.to, text });
    }
  }
  let name: string | null = null;
  const drive = (await googleDestinationsForTeam(teamId, 'drive')).find((row) => row.id === destination.id);
  if (drive) {
    const access = await googleAccessForDestination(teamId, drive.id, 'drive').catch(() => null);
    name = access ? (await fetchGoogleProfile(access.accessToken))?.name ?? null : null;
  }
  return { sent, name, email: destination.config.email ?? null };
}

async function collect(teamId: number, teamName: string) {
  const [google, platform, replies, models, catalog] = await Promise.all([
    readGoogle(teamId).catch(() => ({ sent: [], name: null, email: null })),
    db.select({ subject: mailItems.subject, body: mailItems.body }).from(mailItems)
      .where(and(eq(mailItems.teamId, teamId), eq(mailItems.category, 'demande'), or(ilike(mailItems.sender, '%mariages.net%'), ilike(mailItems.sender, '%bodas.net%'))))
      .orderBy(desc(mailItems.createdAt)).limit(6),
    db.select({ body: leadMessages.body }).from(leadMessages).where(and(eq(leadMessages.teamId, teamId), eq(leadMessages.kind, 'sent'))).orderBy(desc(leadMessages.createdAt)).limit(6),
    db.select({ name: templates.name, body: templates.body }).from(templates).where(eq(templates.teamId, teamId)).limit(3),
    db.select({ name: priceItems.name, description: priceItems.description, priceCents: priceItems.priceCents, unit: priceItems.unit }).from(priceItems)
      .where(and(eq(priceItems.teamId, teamId), eq(priceItems.active, true))).limit(40),
  ]);
  return {
    email: google.email,
    input: {
      teamName, googleName: google.name, sentEmails: google.sent, platformRequests: platform,
      appReplies: replies.map((reply) => reply.body), templates: models, catalog,
    } satisfies ProfileSourceInput,
  };
}

const failure = (reason: Extract<ProfileProposalResult, { ok: false }>['reason']) => reason === 'not_configured'
  ? 'L’IA n’est pas configurée sur ce serveur.'
  : reason === 'unavailable' ? 'L’IA ne répond pas pour le moment. Réessayez dans un instant.'
  : 'L’IA n’a pas rendu une fiche lisible. Réessayez.';

/**
 * Prépare la fiche d'activité à partir des données réelles du prestataire, sous contrôle (`runAgent` : trace, plafonds,
 * arrêt d'urgence, idempotence). Le résultat est gardé comme proposition : le profil n'est modifié que lorsque le
 * prestataire enregistre le formulaire.
 */
export function prefillProfile(
  teamId: number,
  teamName: string,
  idempotencyKey: string,
  options: { store?: ControlStore; generate?: (sources: string) => Promise<ProfileProposalResult> } = {},
): Promise<PrefillResult> {
  const current = running.get(teamId);
  if (current) return current;
  const task = (async (): Promise<PrefillResult> => {
    await db.insert(profileSuggestions).values({ teamId, status: 'en_cours' })
      .onConflictDoUpdate({ target: profileSuggestions.teamId, set: { status: 'en_cours', error: null, updatedAt: new Date() } });
    const { input, email } = await collect(teamId, teamName);
    const sources = profileSources(input);
    if (!input.sentEmails.length && !input.appReplies.length && !input.templates.length && !input.catalog.length && !input.platformRequests.length) {
      const error = 'Pas encore assez de données : reliez Google (Gmail) ou ajoutez vos tarifs, puis relancez.';
      await db.update(profileSuggestions).set({ status: 'echec', error, updatedAt: new Date() }).where(eq(profileSuggestions.teamId, teamId));
      return { ok: false, error };
    }
    const generate = options.generate ?? generateProfileProposal;
    type Inner = { ok: true; data: ProfileSuggestionData; checks: string[] } | { ok: false; error: string };
    const run = await runAgent<Inner>(options.store ?? drizzleControlStore(db), {
      agent: 'mise_en_place',
      teamId,
      trigger: 'profil.pre_rempli',
      idempotencyKey,
      summarize: (value) => value.ok ? { ok: true, fields: Object.keys(value.data), checks: value.checks.length } : { ok: false, error: value.error },
    }, async (ctx) => {
      const result = await ctx.llm('proposer_fiche', { sources: sources.text }, () => generate(sources.text), (value) => value.ok ? value.usage ?? null : null);
      if (!result.ok) return { ok: false, error: failure(result.reason) };
      const { data: checked, checks } = checkProposal(result.proposal, sources.amounts);
      const data: ProfileSuggestionData = { ...checked };
      await ctx.guard('montants_des_sources', checks.map((message) => ({ ruleId: 'ARTICLE 4', severity: 'warn' as const, message })), 'retire');
      // Adresse de réponse : celle du compte Gmail relié (lue, jamais devinée par l'IA).
      if (email) data.replyEmail = email;
      await ctx.decision('fiche_proposee', { fields: Object.keys(data), humanApprovalRequired: true });
      return { ok: true, data, checks };
    });
    if (run.status !== 'succeeded' && run.status !== 'escalated') {
      const error = run.status === 'blocked' ? 'La préparation par l’IA est en pause ou a atteint son plafond du jour.'
        : run.status === 'duplicate' ? 'Cette préparation a déjà été faite.' : 'La préparation a échoué. Réessayez.';
      await db.update(profileSuggestions).set({ status: 'echec', error, updatedAt: new Date() }).where(eq(profileSuggestions.teamId, teamId));
      return { ok: false, error };
    }
    if (!run.value.ok) {
      await db.update(profileSuggestions).set({ status: 'echec', error: run.value.error, runId: run.runId, updatedAt: new Date() }).where(eq(profileSuggestions.teamId, teamId));
      return { ok: false, error: run.value.error };
    }
    await db.update(profileSuggestions).set({
      status: 'pret', data: run.value.data, sources: sources.summary, checks: run.value.checks, error: null, runId: run.runId, updatedAt: new Date(),
    }).where(eq(profileSuggestions.teamId, teamId));
    return { ok: true, data: run.value.data, sources: sources.summary, checks: run.value.checks };
  })()
    .catch(async (): Promise<PrefillResult> => {
      const error = 'La préparation a été interrompue. Réessayez.';
      await db.update(profileSuggestions).set({ status: 'echec', error, updatedAt: new Date() }).where(eq(profileSuggestions.teamId, teamId)).catch(() => undefined);
      return { ok: false, error };
    })
    .finally(() => { running.delete(teamId); });
  running.set(teamId, task);
  return task;
}

/** Proposition en cours ou prête pour cet espace (jamais celle d'un autre). */
export async function profileSuggestionFor(teamId: number) {
  const [row] = await db.select().from(profileSuggestions).where(eq(profileSuggestions.teamId, teamId)).limit(1);
  return row ?? null;
}
