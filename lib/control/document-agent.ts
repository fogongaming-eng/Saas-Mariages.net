import { extractAmounts, promisesAvailability, type Violation } from './guardrails';
import { runAgent, type ControlStore, type RunResult } from './runner';
import { generateDocumentReport, type DocumentReportResult } from '@/lib/ai/document-report';
import { generateDocumentDraft, type DocumentDraftResult } from '@/lib/ai/document-draft';
type ReportInput = {
  teamId: number;
  leadId: number;
  coupleName: string;
  weddingDate: string | null;
  location: string | null;
  guests: number | null;
  budget: number | null;
  messages: { kind: string; body: string; createdAt: Date }[];
  idempotencyKey: string;
};

type Inner = { ok: true; text: string } | { ok: false; error: string };
export type ControlledDocumentReport =
  | { ok: true; text: string; runId: number }
  | { ok: false; error: string; code: 'blocked' | 'duplicate' | 'failed' | 'guardrail' };

function reportText(input: ReportInput, report: Extract<DocumentReportResult, { ok: true }>['report']): string {
  const facts = [
    `Couple : ${input.coupleName}`,
    `Date du mariage : ${input.weddingDate || 'à confirmer'}`,
    `Lieu : ${input.location || 'à confirmer'}`,
    `Invités : ${input.guests ?? 'à confirmer'}`,
    `Budget communiqué : ${input.budget == null ? 'à confirmer' : `${input.budget.toLocaleString('fr-FR')} €`}`,
  ];
  return [
    `Compte rendu — ${input.coupleName}`,
    ...facts,
    '',
    'Résumé proposé par l’IA — à relire',
    report.summary,
    report.nextSteps.length ? `Prochaines étapes\n${report.nextSteps.map((step) => `- ${step}`).join('\n')}` : '',
    report.questions.length ? `À confirmer\n${report.questions.map((question) => `- ${question}`).join('\n')}` : '',
  ].filter(Boolean).join('\n');
}

export async function documentReportWithControl(
  store: ControlStore,
  input: ReportInput,
  generate: (user: string) => Promise<DocumentReportResult> = generateDocumentReport,
): Promise<ControlledDocumentReport> {
  const source = [
    `Couple : ${input.coupleName}`,
    `Date : ${input.weddingDate ?? 'inconnue'}`,
    `Lieu : ${input.location ?? 'inconnu'}`,
    `Invités : ${input.guests ?? 'inconnu'}`,
    `Budget indiqué : ${input.budget ?? 'inconnu'}`,
    ...input.messages.slice(-8).map((message) => `[${message.kind} — ${message.createdAt.toISOString().slice(0, 10)}]\n${message.body.slice(0, 1800)}`),
  ].join('\n\n').slice(0, 12000);

  const run: RunResult<Inner> = await runAgent<Inner>(store, {
    agent: 'compte_rendu',
    teamId: input.teamId,
    trigger: 'document.compte_rendu',
    idempotencyKey: input.idempotencyKey,
    entity: { type: 'lead', id: input.leadId },
    summarize: (value) => value.ok ? { ok: true, leadId: input.leadId } : { ok: false, error: value.error },
  }, async (ctx) => {
    const result = await ctx.llm('generer_compte_rendu', { leadId: input.leadId, source }, () => generate(source), (value) => value.ok ? value.usage ?? null : null);
    if (!result.ok) return { ok: false, error: result.reason === 'not_configured' ? 'L’IA n’est pas configurée sur ce serveur.' : 'L’IA n’a pas produit un compte rendu valide. Réessayez.' };

    const aiText = [result.report.summary, ...result.report.nextSteps, ...result.report.questions].join('\n');
    const violations: Violation[] = [];
    if (extractAmounts(aiText).length || /\d/.test(aiText)) violations.push({ ruleId: 'rapport_chiffre', severity: 'block', message: 'Le résumé IA contient un chiffre ou un montant ; les faits chiffrés sont ajoutés par le code.' });
    if (promisesAvailability(aiText)) violations.push({ ruleId: 'rapport_disponibilite', severity: 'block', message: 'Le résumé IA promet une disponibilité.' });
    await ctx.guard('verifier_compte_rendu', violations, 'blocked');
    if (violations.some((violation) => violation.severity === 'block')) {
      return { ok: false, error: 'Le brouillon contient un chiffre, un montant ou une disponibilité à vérifier ; il n’a pas été inséré.' };
    }
    const text = reportText(input, result.report);
    await ctx.decision('compte_rendu_pret', { leadId: input.leadId, length: text.length, humanApprovalRequired: true });
    return { ok: true, text };
  });

  if (run.status === 'blocked') return { ok: false, error: 'L’agent de compte rendu est en pause ou a atteint ses plafonds.', code: 'blocked' };
  if (run.status === 'duplicate') return { ok: false, error: 'Cette génération a déjà été traitée. Relancez une nouvelle demande.', code: 'duplicate' };
  if (run.status === 'failed') return { ok: false, error: 'La génération du compte rendu a échoué. Réessayez.', code: 'failed' };
  if (!run.value.ok) return { ok: false, error: run.value.error, code: 'guardrail' };
  return { ok: true, text: run.value.text, runId: run.runId };
}

export type ControlledDocumentDraft =
  | { ok: true; text: string; runId: number }
  | { ok: false; error: string; code: 'blocked' | 'duplicate' | 'failed' | 'guardrail' };

export async function documentDraftWithControl(
  store: ControlStore,
  input: {
    teamId: number;
    destinationId: number;
    directives: string;
    currentContent?: string;
    idempotencyKey: string;
  },
  generate: (user: string, directives: string) => Promise<DocumentDraftResult> = generateDocumentDraft,
): Promise<ControlledDocumentDraft> {
  const source = [
    input.currentContent ? `Document actuel :\n${input.currentContent.slice(0, 8000)}` : 'Document actuel : (vide)',
  ].join('\n').slice(0, 12000);

  const run: RunResult<{ ok: true; text: string } | { ok: false; error: string }> = await runAgent(store, {
    agent: 'compte_rendu',
    teamId: input.teamId,
    trigger: 'document.redaction',
    idempotencyKey: input.idempotencyKey,
    entity: { type: 'google_document', id: input.destinationId },
    summarize: (value) => value.ok ? { ok: true, destinationId: input.destinationId } : { ok: false, error: value.error },
  }, async (ctx) => {
    const result = await ctx.llm('generer_document', { destinationId: input.destinationId, source, directives: input.directives }, () => generate(source, input.directives), (value) => value.ok ? value.usage ?? null : null);
    if (!result.ok) return { ok: false, error: result.reason === 'not_configured' ? 'L’IA n’est pas configurée sur ce serveur.' : 'L’IA n’a pas produit de document valide. Réessayez.' };

    const aiText = result.text;
    const violations: Violation[] = [];
    if (extractAmounts(aiText).length) violations.push({ ruleId: 'document_montant', severity: 'block', message: 'Le document IA contient un montant à vérifier.' });
    if (promisesAvailability(aiText)) violations.push({ ruleId: 'document_disponibilite', severity: 'block', message: 'Le document IA promet une disponibilité.' });
    await ctx.guard('verifier_document', violations, 'blocked');
    if (violations.some((v) => v.severity === 'block')) {
      return { ok: false, error: 'Le document contient un montant ou une disponibilité à vérifier ; il n’a pas été inséré.' };
    }
    await ctx.decision('document_pret', { destinationId: input.destinationId, length: aiText.length, humanApprovalRequired: true });
    return { ok: true, text: aiText };
  });

  if (run.status === 'blocked') return { ok: false, error: 'L’agent de rédaction est en pause ou a atteint ses plafonds.', code: 'blocked' };
  if (run.status === 'duplicate') return { ok: false, error: 'Cette génération a déjà été traitée. Relancez une nouvelle demande.', code: 'duplicate' };
  if (run.status === 'failed') return { ok: false, error: 'La rédaction du document a échoué. Réessayez.', code: 'failed' };
  if (!run.value.ok) return { ok: false, error: run.value.error, code: 'guardrail' };
  return { ok: true, text: run.value.text, runId: run.runId };
}
