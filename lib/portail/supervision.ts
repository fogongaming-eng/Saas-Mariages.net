import 'server-only';

import { and, asc, count, desc, eq, gte } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { agentRuns, agentSteps, agents, escalations, type RunStatus } from '@/lib/db/schema';
import { AGENT_DEFINITIONS } from '@/lib/control/runner';

// Supervision des agents pour le portail : ce que les agents ont fait pour l'espace (agent_runs, agent_steps,
// escalations, tous filtrés par team_id), présenté comme les analyses d'Open WebUI (agents = « modèles »).
// Lecture seule : arrêter un agent ou changer son profil reste au fondateur (plan de contrôle, CONSTITUTION art. 12).

export const PERIODES = ['24h', '7d', '30d', '90d'] as const;
export type Periode = (typeof PERIODES)[number];
const DUREE_MS: Record<Periode, number> = { '24h': 86_400_000, '7d': 7 * 86_400_000, '30d': 30 * 86_400_000, '90d': 90 * 86_400_000 };

export const periodeSchema = z.enum(PERIODES).catch('7d');

/** Noms des agents en français (les noms techniques restent ceux de AGENT_DEFINITIONS). */
export const LIBELLES_AGENTS: Record<string, string> = {
  redaction: 'Rédaction',
  tri: 'Tri des e-mails',
  'tri-drive': 'Rangement Drive',
  compte_rendu: 'Documents',
  mise_en_place: 'Mise en place',
  production: 'Production',
  assistance: 'Assistance',
  assistant: 'Assistant IA',
};

export const LIBELLES_ESCALADES: Record<string, string> = { client_mecontent: 'Client mécontent' };

/** Au-delà, la période est résumée sur les exécutions les plus récentes (un espace en fait quelques dizaines par jour). */
const PLAFOND_LIGNES = 20_000;
const TAILLE_LISTE = 50;
const TEXTE_MAX = 1_500;

const libelle = (nom: string) => LIBELLES_AGENTS[nom] ?? nom;

const jourParis = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
const heureParis = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});

/** Clé de tranche lue par le graphique d'Open WebUI : « 2026-12-07 » par jour, « 2026-12-07 14:00 » par heure. */
export function cleTranche(date: Date, horaire: boolean): string {
  if (!horaire) return jourParis.format(date);
  const parties = Object.fromEntries(heureParis.formatToParts(date).map((partie) => [partie.type, partie.value]));
  return `${parties.year}-${parties.month}-${parties.day} ${parties.hour}:00`;
}

/** Toutes les tranches de la période, même vides : la courbe ne saute pas les jours sans exécution. */
export function tranches(debut: Date, fin: Date, horaire: boolean): string[] {
  const pas = horaire ? 3_600_000 : 86_400_000;
  const cles = new Set<string>();
  for (let instant = debut.getTime(); instant <= fin.getTime(); instant += pas) cles.add(cleTranche(new Date(instant), horaire));
  cles.add(cleTranche(fin, horaire));
  return [...cles];
}

const duree = (debut: Date, fin: Date | null) => (fin ? Math.max(0, fin.getTime() - debut.getTime()) : null);

export async function supervision(teamId: number, periode: Periode, maintenant = new Date()) {
  const debut = new Date(maintenant.getTime() - DUREE_MS[periode]);
  const horaire = periode === '24h';
  const lignes = await db
    .select({
      id: agentRuns.id, agent: agents.name, status: agentRuns.status, trigger: agentRuns.trigger,
      entityType: agentRuns.entityType, entityId: agentRuns.entityId, costCents: agentRuns.costCents, tokens: agentRuns.tokens,
      error: agentRuns.error, startedAt: agentRuns.startedAt, finishedAt: agentRuns.finishedAt,
    })
    .from(agentRuns)
    .innerJoin(agents, eq(agents.id, agentRuns.agentId))
    .where(and(eq(agentRuns.teamId, teamId), gte(agentRuns.startedAt, debut)))
    .orderBy(desc(agentRuns.startedAt), desc(agentRuns.id))
    .limit(PLAFOND_LIGNES);

  const parStatut: Record<RunStatus, number> = { running: 0, succeeded: 0, failed: 0, blocked: 0, escalated: 0 };
  const parTranche = new Map(tranches(debut, maintenant, horaire).map((cle) => [cle, {} as Record<string, number>]));
  const parAgent = new Map<string, { executions: number; reussies: number; escaladees: number; echecs: number; costCents: number; tokens: number; derniere: Date | null; durees: number[] }>();
  let costCents = 0;
  let tokens = 0;
  const durees: number[] = [];
  for (const ligne of lignes) {
    parStatut[ligne.status] += 1;
    costCents += ligne.costCents;
    tokens += ligne.tokens;
    const ms = duree(ligne.startedAt, ligne.finishedAt);
    if (ms != null) durees.push(ms);
    const tranche = parTranche.get(cleTranche(ligne.startedAt, horaire));
    if (tranche) tranche[ligne.agent] = (tranche[ligne.agent] ?? 0) + 1;
    const cumul = parAgent.get(ligne.agent) ?? { executions: 0, reussies: 0, escaladees: 0, echecs: 0, costCents: 0, tokens: 0, derniere: null, durees: [] };
    cumul.executions += 1;
    if (ligne.status === 'succeeded') cumul.reussies += 1;
    if (ligne.status === 'escalated') cumul.escaladees += 1;
    if (ligne.status === 'failed' || ligne.status === 'blocked') cumul.echecs += 1;
    cumul.costCents += ligne.costCents;
    cumul.tokens += ligne.tokens;
    if (ms != null) cumul.durees.push(ms);
    if (!cumul.derniere || ligne.startedAt > cumul.derniere) cumul.derniere = ligne.startedAt;
    parAgent.set(ligne.agent, cumul);
  }

  // Tous les agents connus, même sans exécution sur la période : la liste dit qui travaille pour l'espace.
  const fiches = await db.select().from(agents);
  const etat = new Map(fiches.map((fiche) => [fiche.name, fiche]));
  const noms = [...new Set([...Object.keys(AGENT_DEFINITIONS), ...parAgent.keys()])];
  const moyenne = (valeurs: number[]) => (valeurs.length ? Math.round(valeurs.reduce((a, b) => a + b, 0) / valeurs.length) : null);

  const [ouvertes] = await db.select({ value: count() }).from(escalations)
    .where(and(eq(escalations.teamId, teamId), eq(escalations.status, 'open')));
  const aVerifier = await db
    .select({
      id: escalations.id, runId: escalations.runId, agent: agents.name, reasonCode: escalations.reasonCode,
      priority: escalations.priority, entityType: escalations.entityType, entityId: escalations.entityId, createdAt: escalations.createdAt,
    })
    .from(escalations)
    .leftJoin(agents, eq(agents.id, escalations.agentId))
    .where(and(eq(escalations.teamId, teamId), eq(escalations.status, 'open')))
    .orderBy(desc(escalations.createdAt))
    .limit(20);

  return {
    periode,
    debut: debut.toISOString(),
    fin: maintenant.toISOString(),
    granularite: horaire ? ('hourly' as const) : ('daily' as const),
    tronque: lignes.length === PLAFOND_LIGNES,
    resume: {
      executions: lignes.length,
      reussies: parStatut.succeeded,
      escaladees: parStatut.escalated,
      echecs: parStatut.failed,
      bloquees: parStatut.blocked,
      enCours: parStatut.running,
      costCents,
      tokens,
      dureeMoyenneMs: moyenne(durees),
      aVerifier: Number(ouvertes?.value ?? 0),
    },
    tranches: [...parTranche.entries()].map(([date, models]) => ({ date, models })),
    agents: noms.map((nom) => {
      const definition = AGENT_DEFINITIONS[nom as keyof typeof AGENT_DEFINITIONS];
      const fiche = etat.get(nom);
      const cumul = parAgent.get(nom);
      return {
        nom,
        libelle: libelle(nom),
        role: definition?.role ?? fiche?.role ?? '',
        autonomieMax: definition?.maxAutonomy ?? null,
        actif: fiche ? fiche.status === 'active' && !fiche.killSwitch : true,
        arretUrgence: fiche?.killSwitch ?? false,
        profil: fiche?.profile ?? 'prudent',
        versionConsignes: definition?.promptVersion ?? fiche?.promptVersion ?? null,
        executions: cumul?.executions ?? 0,
        reussies: cumul?.reussies ?? 0,
        escaladees: cumul?.escaladees ?? 0,
        echecs: cumul?.echecs ?? 0,
        costCents: cumul?.costCents ?? 0,
        tokens: cumul?.tokens ?? 0,
        dureeMoyenneMs: moyenne(cumul?.durees ?? []),
        derniere: cumul?.derniere?.toISOString() ?? null,
      };
    }),
    executions: lignes.slice(0, TAILLE_LISTE).map((ligne) => ({
      id: ligne.id,
      agent: ligne.agent,
      libelle: libelle(ligne.agent),
      declencheur: ligne.trigger,
      entite: ligne.entityType && ligne.entityId != null ? { type: ligne.entityType, id: ligne.entityId } : null,
      statut: ligne.status,
      costCents: ligne.costCents,
      tokens: ligne.tokens,
      debut: ligne.startedAt.toISOString(),
      fin: ligne.finishedAt?.toISOString() ?? null,
      dureeMs: duree(ligne.startedAt, ligne.finishedAt),
      erreur: ligne.error ? ligne.error.slice(0, 300) : null,
    })),
    aVerifier: aVerifier.map((escalade) => ({
      id: escalade.id,
      runId: escalade.runId,
      agent: escalade.agent,
      libelleAgent: escalade.agent ? libelle(escalade.agent) : null,
      motif: LIBELLES_ESCALADES[escalade.reasonCode] ?? escalade.reasonCode,
      priorite: escalade.priority,
      entite: escalade.entityType && escalade.entityId != null ? { type: escalade.entityType, id: escalade.entityId } : null,
      creeLe: escalade.createdAt.toISOString(),
    })),
  };
}

/** Texte court et lisible d'une entrée ou d'une sortie d'étape (JSON compacté par l'exécuteur). */
function apercu(valeur: unknown): string | null {
  if (valeur == null) return null;
  const texte = typeof valeur === 'string' ? valeur : JSON.stringify(valeur, null, 2);
  return texte.length > TEXTE_MAX ? `${texte.slice(0, TEXTE_MAX)}…` : texte;
}

/** Une exécution et ses étapes, seulement si elle appartient à l'espace (sinon `null`, comme une fiche inconnue). */
export async function execution(teamId: number, runId: number) {
  const [ligne] = await db
    .select({ run: agentRuns, agent: agents.name })
    .from(agentRuns)
    .innerJoin(agents, eq(agents.id, agentRuns.agentId))
    .where(and(eq(agentRuns.teamId, teamId), eq(agentRuns.id, runId)))
    .limit(1);
  if (!ligne) return null;
  const etapes = await db.select().from(agentSteps).where(eq(agentSteps.runId, runId)).orderBy(asc(agentSteps.seq));
  const { run } = ligne;
  return {
    id: run.id,
    agent: ligne.agent,
    libelle: libelle(ligne.agent),
    role: AGENT_DEFINITIONS[ligne.agent as keyof typeof AGENT_DEFINITIONS]?.role ?? '',
    statut: run.status,
    declencheur: run.trigger,
    entite: run.entityType && run.entityId != null ? { type: run.entityType, id: run.entityId } : null,
    versionConsignes: run.promptVersion,
    costCents: run.costCents,
    tokens: run.tokens,
    debut: run.startedAt.toISOString(),
    fin: run.finishedAt?.toISOString() ?? null,
    dureeMs: duree(run.startedAt, run.finishedAt),
    resultat: apercu(run.outcome),
    erreur: run.error,
    etapes: etapes.map((etape) => ({
      seq: etape.seq,
      type: etape.type,
      nom: etape.name,
      modele: etape.model,
      tokens: etape.tokens,
      costCents: etape.costCents,
      latenceMs: etape.latencyMs,
      creeLe: etape.createdAt.toISOString(),
      entree: apercu(etape.input),
      sortie: apercu(etape.output),
    })),
  };
}
