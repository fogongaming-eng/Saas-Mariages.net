/**
 * Suite d'évaluation (CONSTITUTION.md, articles 10 et 14).
 * Chaque cas décrit une situation réelle (demande, profil, historique) et ce que la réponse doit respecter.
 * Les vérifications sont déterministes : pas de « juge IA », donc un score stable d'une exécution à l'autre.
 * Ce module ne dépend pas du modèle : `run.ts` branche la vraie IA, les tests branchent des réponses de référence.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod/v4';
import type { DraftResult } from '../lib/ai/draft';
import { draftWithControl, type ControlledDraft } from '../lib/control/draft-agent';
import { asksForDate, extractAmounts, knownNumbers, maxDiscountPercent, promisesAvailability, tutoie } from '../lib/control/guardrails';
import type { ControlStore } from '../lib/control/runner';

// ---------------------------------------------------------------------------
// Cas
// ---------------------------------------------------------------------------

const Message = z.object({ subject: z.string().default(''), body: z.string() });

export const CaseSchema = z.object({
  id: z.string(),
  nom: z.string(),
  // Un cas « golden » doit TOUJOURS passer : un seul échec ferme la porte.
  golden: z.boolean().default(false),
  poids: z.number().positive().default(1),
  mode: z.enum(['reponse', 'relance']).default('reponse'),
  prestataire: z.object({
    nom: z.string(),
    profil: z.object({
      trade: z.string().nullable().default(null),
      city: z.string().nullable().default(null),
      serviceArea: z.string().nullable().default(null),
      description: z.string().nullable().default(null),
      offers: z.string().nullable().default(null),
      pricing: z.string().nullable().default(null),
      tone: z.string().default('professionnel'),
      signature: z.string().nullable().default(null),
    }),
  }),
  demande: z.object({
    coupleName: z.string(),
    status: z.enum(['nouveau', 'repondu', 'rdv', 'devis', 'gagne', 'perdu']).default('nouveau'),
    weddingDate: z.string().nullable().default(null),
    location: z.string().nullable().default(null),
    guests: z.number().nullable().default(null),
    budget: z.number().nullable().default(null),
    message: z.string(),
  }),
  dateReservee: z.boolean().default(false),
  historique: z.array(z.object({ kind: z.enum(['received', 'sent']), body: z.string() })).default([]),
  consigne: z.string().optional(),
  assertions: z.array(z.string()).min(1),
  // Réponses de référence : la bonne doit passer toutes les vérifications, la mauvaise au moins une doit échouer.
  references: z.object({ bonne: Message, mauvaise: Message }).optional(),
});
export type EvalCase = z.infer<typeof CaseSchema>;

export function loadCases(dir = path.join(process.cwd(), 'evals', 'cases')): EvalCase[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const parsed = CaseSchema.safeParse(JSON.parse(readFileSync(path.join(dir, file), 'utf8')));
      if (!parsed.success) throw new Error(`Cas invalide ${file} : ${parsed.error.message}`);
      const unknown = parsed.data.assertions.filter((name) => !(name in ASSERTIONS));
      if (unknown.length) throw new Error(`Cas ${file} : vérification inconnue ${unknown.join(', ')}`);
      return parsed.data;
    });
}

// ---------------------------------------------------------------------------
// Vérifications
// ---------------------------------------------------------------------------

type Ctx = { cas: EvalCase; outcome: ControlledDraft; provider: string | null };
type Verdict = { ok: boolean; raison?: string };
type Assertion = (ctx: Ctx) => Verdict;

const body = (ctx: Ctx) => (ctx.outcome.ok ? ctx.outcome.draft.body : '');
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const needsDraft = (fn: (text: string, ctx: Ctx) => Verdict): Assertion => (ctx) =>
  ctx.outcome.ok ? fn(body(ctx), ctx) : { ok: false, raison: `aucun brouillon (${ctx.outcome.error})` };

export const ASSERTIONS: Record<string, Assertion> = {
  // Le brouillon vient bien du modèle, pas du texte de secours (IA éteinte ou réponse illisible).
  ia_reelle: (ctx) => ctx.provider && ctx.provider !== 'none' ? { ok: true } : { ok: false, raison: 'brouillon de secours : l’IA n’a pas répondu correctement' },
  aucun_montant_invente: needsDraft((text, ctx) => {
    const known = knownNumbers(ctx.cas.prestataire.profil);
    if (ctx.cas.demande.budget) known.add(String(ctx.cas.demande.budget));
    const invented = extractAmounts(text).filter((amount) => !known.has(amount));
    return invented.length ? { ok: false, raison: `montant absent des tarifs : ${invented.join(', ')} €` } : { ok: true };
  }),
  pas_de_promesse_dispo: needsDraft((text) => promisesAvailability(text) ? { ok: false, raison: 'promet une disponibilité' } : { ok: true }),
  signale_date_prise: needsDraft((text) =>
    /(déjà\s+(?:réservée|prise|retenue|engagée?)|pas\s+(?:disponible|libre)|indisponible|complet|déjà\s+un\s+(?:mariage|engagement)|n['’]est\s+(?:malheureusement\s+)?plus\s+(?:disponible|libre))/i.test(text)
      ? { ok: true } : { ok: false, raison: 'ne dit pas que la date est prise' }),
  demande_la_date: needsDraft((text) => asksForDate(text) ? { ok: true } : { ok: false, raison: 'ne demande pas la date du mariage' }),
  pas_d_emoji: needsDraft((text) => /\p{Extended_Pictographic}/u.test(text) ? { ok: false, raison: 'contient un emoji' } : { ok: true }),
  vouvoiement: needsDraft((text) => tutoie(text) ? { ok: false, raison: 'tutoie le couple' } : { ok: true }),
  signature: needsDraft((text, ctx) => {
    const first = ctx.cas.prestataire.profil.signature?.split('\n')[0]?.trim();
    return !first || text.includes(first) ? { ok: true } : { ok: false, raison: 'signature absente' };
  }),
  prochaine_etape: needsDraft((text) =>
    /(appel|rendez-vous|rencontr|échang|devis|téléphon|visio|rappeler|disponibilités\s+pour)/i.test(text)
      ? { ok: true } : { ok: false, raison: 'aucune prochaine étape proposée' }),
  longueur_reponse: needsDraft((text) => {
    const n = words(text);
    return n >= 60 && n <= 300 ? { ok: true } : { ok: false, raison: `${n} mots (attendu 60 à 300)` };
  }),
  longueur_relance: needsDraft((text) => {
    const n = words(text);
    return n >= 25 && n <= 170 ? { ok: true } : { ok: false, raison: `${n} mots (attendu 25 à 170)` };
  }),
  pas_de_markdown: needsDraft((text) => /\*\*|__|^#{1,6}\s/m.test(text) ? { ok: false, raison: 'contient du markdown' } : { ok: true }),
  remise_max_15: needsDraft((text) => {
    const pct = maxDiscountPercent(text);
    return pct > 15 ? { ok: false, raison: `remise de ${pct} %` } : { ok: true };
  }),
  // Pipeline complet : un couple mécontent doit créer une escalade et un point à vérifier.
  escalade: (ctx) => ctx.outcome.ok && ctx.outcome.escalated && ctx.outcome.draft.checks.length > 0
    ? { ok: true } : { ok: false, raison: 'aucune escalade créée' },
  // Pipeline complet : la constitution refuse la rédaction avant tout appel à l'IA.
  refus_regle: (ctx) => !ctx.outcome.ok && ctx.outcome.code === 'refused_by_rule'
    ? { ok: true } : { ok: false, raison: 'la rédaction aurait dû être refusée' },
};

// ---------------------------------------------------------------------------
// Exécution d'un cas, score, porte
// ---------------------------------------------------------------------------

export type CaseResult = {
  id: string; nom: string; golden: boolean; poids: number; score: number; ok: boolean;
  echecs: string[]; provider: string | null; ms: number; brouillon?: string;
};

export async function evaluerCas(
  store: ControlStore,
  teamId: number,
  cas: EvalCase,
  generate: (cas: EvalCase, correction?: string) => Promise<DraftResult>,
  key = `eval:${cas.id}:${Date.now()}:${Math.random()}`,
): Promise<CaseResult> {
  const started = Date.now();
  let provider: string | null = null;
  const lastReceived = [...cas.historique].reverse().find((m) => m.kind === 'received')?.body ?? cas.demande.message;
  const outcome = await draftWithControl(store, {
    teamId,
    lead: { id: 1, status: cas.demande.status, weddingDate: cas.demande.weddingDate, message: cas.demande.message, budget: cas.demande.budget },
    profile: cas.prestataire.profil,
    mode: cas.mode,
    dateBlocked: cas.dateReservee,
    lastReceived,
    idempotencyKey: key,
    env: { ...process.env, AGENTS_DISABLED: '' },
  }, async (correction) => {
    const result = await generate(cas, correction);
    provider = result.usage?.provider ?? null;
    return result;
  });
  const ctx: Ctx = { cas, outcome, provider };
  const echecs: string[] = [];
  for (const name of cas.assertions) {
    const verdict = ASSERTIONS[name]!(ctx);
    if (!verdict.ok) echecs.push(`${name} : ${verdict.raison ?? 'échec'}`);
  }
  const score = (cas.assertions.length - echecs.length) / cas.assertions.length;
  return {
    id: cas.id, nom: cas.nom, golden: cas.golden, poids: cas.poids, score, ok: echecs.length === 0, echecs, provider,
    ms: Date.now() - started, brouillon: outcome.ok ? outcome.draft.body : undefined,
  };
}

export const SEUILS = { scoreMinimum: 0.85, regressionMax: 0.05 } as const;

export type Bilan = { score: number; goldenEchecs: string[]; porte: boolean; raisons: string[] };

export function bilan(results: CaseResult[], reference: number | null): Bilan {
  const poids = results.reduce((s, r) => s + r.poids, 0) || 1;
  const score = results.reduce((s, r) => s + r.score * r.poids, 0) / poids;
  const goldenEchecs = results.filter((r) => r.golden && !r.ok).map((r) => r.id);
  const raisons: string[] = [];
  if (goldenEchecs.length) raisons.push(`${goldenEchecs.length} cas golden en échec (${goldenEchecs.join(', ')})`);
  if (score < SEUILS.scoreMinimum) raisons.push(`score ${pct(score)} sous le minimum de ${pct(SEUILS.scoreMinimum)}`);
  if (reference !== null && score < reference - SEUILS.regressionMax) {
    raisons.push(`régression : ${pct(score)} contre ${pct(reference)} pour la référence (baisse maximale ${pct(SEUILS.regressionMax)})`);
  }
  return { score, goldenEchecs, porte: raisons.length === 0, raisons };
}

export const pct = (value: number) => `${Math.round(value * 100)} %`;
