// Indicateurs, critères d'évaluation et diagnostic d'un prestataire.
// Fonctions PURES (aucune base de données, aucun appel externe) : mêmes données = mêmes résultats.

const HOUR = 3_600_000;

export type ReportLead = {
  status: 'nouveau' | 'repondu' | 'rdv' | 'devis' | 'gagne' | 'perdu';
  source: string;
  createdAt: Date;
  updatedAt: Date;
  firstResponseAt: Date | null;
  followUpCount: number;
  dateConflict: boolean;
  signedAmount: number | null;
};

export type Metrics = {
  periodStart: string;
  periodEnd: string;
  received: number;
  answered: number;
  medianResponseHours: number | null;
  answeredWithin2hPct: number | null;
  answeredWithin24hPct: number | null;
  unansweredOver24h: number;
  won: number;
  lost: number;
  winRatePct: number | null;
  signedTotal: number;
  winRateWithFollowUpPct: number | null;
  winRateWithoutFollowUpPct: number | null;
  dateConflicts: number;
  bySource: { source: string; received: number; won: number }[];
};

const pct = (part: number, total: number): number | null => (total > 0 ? Math.round((part / total) * 100) : null);

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(value * 10) / 10;
}

export function computeMetrics(leads: ReportLead[], period: { start: Date; end: Date }): Metrics {
  const inPeriod = (date: Date) => date >= period.start && date <= period.end;
  const received = leads.filter((lead) => inPeriod(lead.createdAt));
  const hours = (lead: ReportLead) => (lead.firstResponseAt ? (lead.firstResponseAt.getTime() - lead.createdAt.getTime()) / HOUR : null);
  const answeredHours = received.map(hours).filter((value): value is number => value !== null && value >= 0);
  const answered = answeredHours.length;

  const unansweredOver24h = leads.filter((lead) => lead.status === 'nouveau' && !lead.firstResponseAt && period.end.getTime() - lead.createdAt.getTime() > 24 * HOUR).length;

  const closed = leads.filter((lead) => (lead.status === 'gagne' || lead.status === 'perdu') && inPeriod(lead.updatedAt));
  const won = closed.filter((lead) => lead.status === 'gagne');
  const lost = closed.length - won.length;
  const withFollowUp = closed.filter((lead) => lead.followUpCount > 0);
  const withoutFollowUp = closed.filter((lead) => lead.followUpCount === 0);

  const sources = new Map<string, { received: number; won: number }>();
  for (const lead of received) {
    const entry = sources.get(lead.source) ?? { received: 0, won: 0 };
    entry.received += 1;
    if (lead.status === 'gagne') entry.won += 1;
    sources.set(lead.source, entry);
  }

  return {
    periodStart: period.start.toISOString().slice(0, 10),
    periodEnd: period.end.toISOString().slice(0, 10),
    received: received.length,
    answered,
    medianResponseHours: median(answeredHours),
    answeredWithin2hPct: pct(answeredHours.filter((value) => value < 2).length, answered),
    answeredWithin24hPct: pct(answeredHours.filter((value) => value < 24).length, answered),
    unansweredOver24h,
    won: won.length,
    lost,
    winRatePct: pct(won.length, closed.length),
    signedTotal: won.reduce((sum, lead) => sum + (lead.signedAmount ?? 0), 0),
    winRateWithFollowUpPct: pct(withFollowUp.filter((lead) => lead.status === 'gagne').length, withFollowUp.length),
    winRateWithoutFollowUpPct: pct(withoutFollowUp.filter((lead) => lead.status === 'gagne').length, withoutFollowUp.length),
    dateConflicts: received.filter((lead) => lead.dateConflict).length,
    bySource: [...sources.entries()].map(([source, value]) => ({ source, ...value })).sort((a, b) => b.received - a.received),
  };
}

// ── Critères d'évaluation ───────────────────────────────────────────────────

export type Targets = {
  medianResponseHours: number;      // à ne pas dépasser
  answeredWithin24hPct: number;     // à atteindre au minimum
  winRatePct: number;               // à atteindre au minimum
  unansweredOver24h: number;        // à ne pas dépasser
};

export const DEFAULT_TARGETS: Targets = { medianResponseHours: 2, answeredWithin24hPct: 95, winRatePct: 20, unansweredOver24h: 0 };

export type Criterion = { key: keyof Targets; label: string; unit: string; direction: 'max' | 'min'; target: number; actual: number | null; status: 'ok' | 'ko' | 'inconnu' };

const CRITERIA: { key: keyof Targets; label: string; unit: string; direction: 'max' | 'min'; read: (m: Metrics) => number | null }[] = [
  { key: 'medianResponseHours', label: 'Délai médian de première réponse', unit: 'h', direction: 'max', read: (m) => m.medianResponseHours },
  { key: 'answeredWithin24hPct', label: 'Demandes traitées en moins de 24 h', unit: '%', direction: 'min', read: (m) => m.answeredWithin24hPct },
  { key: 'winRatePct', label: 'Taux de signature', unit: '%', direction: 'min', read: (m) => m.winRatePct },
  { key: 'unansweredOver24h', label: 'Demandes sans réponse depuis plus de 24 h', unit: '', direction: 'max', read: (m) => m.unansweredOver24h },
];

/** Complète des objectifs saisis (éventuellement partiels ou invalides) avec les valeurs par défaut. */
export function normalizeTargets(input: unknown): Targets {
  const record = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const pick = (key: keyof Targets) => {
    const value = Number(record[key]);
    return Number.isFinite(value) && value >= 0 && record[key] !== '' && record[key] !== null ? value : DEFAULT_TARGETS[key];
  };
  return { medianResponseHours: pick('medianResponseHours'), answeredWithin24hPct: Math.min(100, pick('answeredWithin24hPct')), winRatePct: Math.min(100, pick('winRatePct')), unansweredOver24h: Math.round(pick('unansweredOver24h')) };
}

export function evaluate(metrics: Metrics, targets: Targets): Criterion[] {
  return CRITERIA.map((criterion) => {
    const actual = criterion.read(metrics);
    const target = targets[criterion.key];
    const status = actual === null ? 'inconnu' : (criterion.direction === 'max' ? actual <= target : actual >= target) ? 'ok' : 'ko';
    return { key: criterion.key, label: criterion.label, unit: criterion.unit, direction: criterion.direction, target, actual, status };
  });
}

/** Objectifs réalistes proposés d'après les résultats réels : un cran mieux que l'existant, sans jamais être moins exigeant que les bases. */
export function suggestTargets(metrics: Metrics, current: Targets): Targets {
  const median = metrics.medianResponseHours;
  return {
    medianResponseHours: median === null ? current.medianResponseHours : Math.max(0.5, Math.min(current.medianResponseHours, Math.round(median * 0.7 * 10) / 10 || 0.5)),
    answeredWithin24hPct: metrics.answeredWithin24hPct === null ? current.answeredWithin24hPct : Math.min(100, Math.max(current.answeredWithin24hPct, Math.ceil(metrics.answeredWithin24hPct / 5) * 5)),
    winRatePct: metrics.winRatePct === null ? current.winRatePct : Math.min(100, Math.max(current.winRatePct, Math.round(metrics.winRatePct * 1.15))),
    unansweredOver24h: 0,
  };
}

// ── Diagnostic : ce qui fonctionne, ce qui ne fonctionne pas ─────────────────

export type Diagnosis = { works: string[]; fails: string[]; actions: string[] };

export function diagnose(metrics: Metrics, criteria: Criterion[]): Diagnosis {
  const works: string[] = [];
  const fails: string[] = [];
  const actions: string[] = [];
  for (const criterion of criteria) {
    if (criterion.status === 'ok') works.push(`${criterion.label} : ${criterion.actual}${criterion.unit ? ` ${criterion.unit}` : ''} (objectif ${criterion.direction === 'max' ? '≤' : '≥'} ${criterion.target}${criterion.unit ? ` ${criterion.unit}` : ''}).`);
    if (criterion.status === 'ko') fails.push(`${criterion.label} : ${criterion.actual}${criterion.unit ? ` ${criterion.unit}` : ''} (objectif ${criterion.direction === 'max' ? '≤' : '≥'} ${criterion.target}${criterion.unit ? ` ${criterion.unit}` : ''}).`);
  }
  if (metrics.unansweredOver24h > 0) actions.push(`Répondre en priorité aux ${metrics.unansweredOver24h} demande(s) en attente depuis plus de 24 h.`);
  if (metrics.winRateWithFollowUpPct !== null && metrics.winRateWithoutFollowUpPct !== null) {
    if (metrics.winRateWithFollowUpPct > metrics.winRateWithoutFollowUpPct) {
      works.push(`Les relances paient : ${metrics.winRateWithFollowUpPct} % de signatures avec relance contre ${metrics.winRateWithoutFollowUpPct} % sans.`);
      actions.push('Activer l’envoi automatique des relances pour ne plus en oublier.');
    } else {
      fails.push(`Les relances ne semblent pas améliorer la signature (${metrics.winRateWithFollowUpPct} % avec, ${metrics.winRateWithoutFollowUpPct} % sans) : revoir leur texte ou leur délai.`);
    }
  }
  const best = metrics.bySource.filter((entry) => entry.received >= 3).map((entry) => ({ ...entry, rate: entry.won / entry.received })).sort((a, b) => b.rate - a.rate)[0];
  if (best && best.won > 0) works.push(`Meilleure source : ${best.source} (${best.won} signature(s) pour ${best.received} demande(s)).`);
  if (metrics.dateConflicts > 0) actions.push(`${metrics.dateConflicts} demande(s) sur une date déjà réservée : proposer une alternative ou un confrère.`);
  if (metrics.received === 0) fails.push('Aucune demande reçue sur la période : vérifier que la réception automatique est bien branchée.');
  return { works, fails, actions };
}

export function renderPlainReport(metrics: Metrics, criteria: Criterion[], diagnosis: Diagnosis): string {
  const lines = [`Rapport du ${metrics.periodStart} au ${metrics.periodEnd}`, '', `Demandes reçues : ${metrics.received} · répondues : ${metrics.answered} · signées : ${metrics.won} · perdues : ${metrics.lost}`];
  if (metrics.signedTotal > 0) lines.push(`Chiffre signé : ${metrics.signedTotal.toLocaleString('fr-FR')} €`);
  lines.push('', 'Critères :');
  for (const c of criteria) lines.push(`- ${c.status === 'ok' ? '✓' : c.status === 'ko' ? '✗' : '?'} ${c.label} : ${c.actual ?? 'n/d'}${c.unit ? ` ${c.unit}` : ''} (objectif ${c.direction === 'max' ? '≤' : '≥'} ${c.target}${c.unit ? ` ${c.unit}` : ''})`);
  if (diagnosis.works.length) lines.push('', 'Ce qui fonctionne :', ...diagnosis.works.map((item) => `- ${item}`));
  if (diagnosis.fails.length) lines.push('', 'Ce qui ne fonctionne pas :', ...diagnosis.fails.map((item) => `- ${item}`));
  if (diagnosis.actions.length) lines.push('', 'À faire :', ...diagnosis.actions.map((item) => `- ${item}`));
  return lines.join('\n');
}
