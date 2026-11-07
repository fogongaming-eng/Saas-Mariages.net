import { amountKey, extractAmounts, knownNumbers, maxDiscountPercent, promisesAvailability, stripEmoji, tutoie, type Violation } from './guardrails';
import { runAgent, type ControlStore, type RunResult } from './runner';
import { streamDocumentDraft, type DocumentDraftResult, type DocumentPrompt } from '@/lib/ai/document-draft';

export type DocumentWriteInput = {
  teamId: number;
  /** Document visé : un document Google relié (destination) ou un document du Drive (rangé dans Fichiers). */
  target: { type: 'google_document' | 'drive_document'; id: number; label: string };
  preset: string;
  prompt: DocumentPrompt;
  /** Ce que le prestataire a déjà écrit : ses montants sont les siens. */
  content: string;
  catalogCents: number[];
  profile: { pricing?: string | null; offers?: string | null } | null;
  leadBudget: number | null;
  idempotencyKey: string;
};

export type ControlledDocumentWrite =
  | { ok: true; text: string; runId: number; checks: string[] }
  | { ok: false; error: string; code: 'blocked' | 'duplicate' | 'failed' | 'stopped' | 'invalid' };

/**
 * Points à vérifier dans un document rédigé par l'IA (CONSTITUTION.md, articles 3 à 5) : montants absents des tarifs
 * du prestataire, disponibilité promise, remise au-delà de 15 %, tutoiement. Un document n'est jamais envoyé par Aumatly :
 * ces points s'affichent avant l'insertion, et c'est le prestataire qui valide.
 */
export function documentChecks(text: string, input: Pick<DocumentWriteInput, 'content' | 'catalogCents' | 'profile' | 'leadBudget'>): { violations: Violation[]; checks: string[] } {
  const violations: Violation[] = [];
  const checks: string[] = [];
  const known = knownNumbers(input.profile);
  for (const cents of input.catalogCents) known.add(amountKey(cents));
  for (const number of knownNumbers({ pricing: input.content })) known.add(number);
  if (input.leadBudget) known.add(String(input.leadBudget));
  const unknown = extractAmounts(text).filter((amount) => !known.has(amount));
  if (unknown.length) {
    violations.push({ ruleId: 'ARTICLE 4', severity: 'warn', message: 'Montant absent des tarifs.', detail: { amounts: unknown } });
    checks.push(`Montant${unknown.length > 1 ? 's' : ''} absent${unknown.length > 1 ? 's' : ''} de vos tarifs : ${unknown.slice(0, 4).map((amount) => `${amount} €`).join(', ')}. Les totaux se calculent dans Aumatly à partir du catalogue.`);
  }
  if (promisesAvailability(text)) {
    violations.push({ ruleId: 'ARTICLE 4', severity: 'warn', message: 'Disponibilité promise sans lecture de l’agenda.' });
    checks.push('Le texte annonce une disponibilité : vérifiez votre agenda avant de le transmettre.');
  }
  const discount = maxDiscountPercent(text);
  if (discount > 15) {
    violations.push({ ruleId: 'ARTICLE 3', severity: 'warn', message: 'Remise supérieure à 15 %.', detail: { percent: discount } });
    checks.push(`Remise de ${discount} % annoncée : à valider par vous.`);
  }
  if (tutoie(text)) {
    violations.push({ ruleId: 'ARTICLE 5', severity: 'warn', message: 'Le client est tutoyé.' });
    checks.push('Le texte tutoie le client : à reformuler en vouvoiement.');
  }
  return { violations, checks };
}

/**
 * Rédaction d'un document par l'IA, en flux et sous contrôle : arrêt d'urgence, plafonds, idempotence, trace complète
 * (`agent_runs`, `agent_steps`). `onText` reçoit le texte pendant qu'il s'écrit ; le texte final (emoji retirés) et ses
 * points à vérifier arrivent à la fin. Rien n'est inséré dans le document sans un clic du prestataire.
 */
export async function writeDocumentWithControl(
  store: ControlStore,
  input: DocumentWriteInput,
  onText: (text: string) => void,
  options: { signal?: AbortSignal; generate?: (prompt: DocumentPrompt, onText: (text: string) => void, signal?: AbortSignal) => Promise<DocumentDraftResult> } = {},
): Promise<ControlledDocumentWrite> {
  const generate = options.generate ?? streamDocumentDraft;
  type Inner = { ok: true; text: string; checks: string[] } | { ok: false; error: string; code: 'stopped' | 'invalid' };
  const run: RunResult<Inner> = await runAgent<Inner>(store, {
    agent: 'compte_rendu',
    teamId: input.teamId,
    trigger: `document.${input.preset}`,
    idempotencyKey: input.idempotencyKey,
    entity: input.target.type === 'google_document' ? { type: 'google_document', id: input.target.id } : undefined,
    summarize: (value) => value.ok ? { ok: true, preset: input.preset, document: input.target.label, checks: value.checks.length } : { ok: false, error: value.error },
  }, async (ctx) => {
    const result = await ctx.llm(
      'rediger_document',
      { preset: input.preset, document: input.target.label, system: input.prompt.system, user: input.prompt.user },
      () => generate(input.prompt, onText, options.signal),
      (value) => value.ok ? value.usage ?? null : null,
    );
    if (!result.ok) {
      if (result.reason === 'stopped') return { ok: false, error: 'Rédaction arrêtée.', code: 'stopped' };
      const error = result.reason === 'not_configured' ? 'L’IA n’est pas configurée sur ce serveur.'
        : result.reason === 'refused' ? 'L’IA a refusé cette demande. Reformulez vos précisions.'
        : result.reason === 'unavailable' ? 'L’IA ne répond pas pour le moment. Réessayez dans un instant.'
        : 'L’IA n’a pas terminé un texte valide (réponse coupée ou illisible). Réessayez, ou raccourcissez le document.';
      return { ok: false, error, code: 'invalid' };
    }
    const text = stripEmoji(result.text);
    const { violations, checks } = documentChecks(text, input);
    if (text !== result.text) violations.push({ ruleId: 'ARTICLE 5', severity: 'info', message: 'Emoji retiré du document.' });
    await ctx.guard('verifier_document', violations, 'a_verifier');
    await ctx.decision('document_pret', { preset: input.preset, length: text.length, checks, humanApprovalRequired: true });
    return { ok: true, text, checks };
  });

  if (run.status === 'blocked') return { ok: false, error: 'La rédaction par l’IA est en pause ou a atteint son plafond du jour.', code: 'blocked' };
  if (run.status === 'duplicate') return { ok: false, error: 'Cette rédaction a déjà été lancée. Relancez-la.', code: 'duplicate' };
  if (run.status === 'failed') return { ok: false, error: 'La rédaction a échoué. Réessayez.', code: 'failed' };
  if (!run.value.ok) return { ok: false, error: run.value.error, code: run.value.code };
  return { ok: true, text: run.value.text, runId: run.runId, checks: run.value.checks };
}
