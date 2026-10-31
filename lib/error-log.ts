/**
 * Erreurs serveur (pages, actions, routes) regroupées par empreinte, pour que l'équipe produit (agents Paperclip
 * compris) les voie dans /api/agents/signaux et les corrige. Aucun contenu de requête n'est gardé, et le message
 * est nettoyé de toute donnée personnelle avant d'être enregistré.
 */
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { errorEvents } from '@/lib/db/schema';

type Db = PgDatabase<any, any>;

/**
 * Retire adresses e-mail, numéros de téléphone, longues suites de chiffres (carte, IBAN), jetons et paramètres SQL.
 * Par défaut, seule la première ligne est gardée (message d'erreur) ; `firstLine: false` garde un texte entier.
 */
export function scrubPersonalData(text: string, max = 300, { firstLine = true }: { firstLine?: boolean } = {}): string {
  return (firstLine ? text.split('\n')[0]! : text)
    .replace(/params:.*$/gim, 'params: <retirés>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<e-mail>')
    .replace(/(?:(?:\+|00)33[\s.-]?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g, '<téléphone>')
    .replace(/\+\d[\d\s.-]{7,}\d/g, '<téléphone>')
    .replace(/\b\d(?:[\s.-]?\d){11,}\b/g, '<numéro>')
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '<jeton>')
    .trim()
    .slice(0, max);
}

/** Chemin sans paramètres, identifiants numériques remplacés : une même erreur sur deux fiches n'en fait qu'une. */
export function normalizeRoute(route: string): string {
  return route.replace(/[?#].*$/, '').replace(/\/\d+(?=\/|$)/g, '/[id]').slice(0, 200) || '/';
}

/** Les « erreurs » de contrôle de Next.js (redirection, page introuvable, rendu dynamique) n'en sont pas. */
function isFrameworkSignal(error: unknown): boolean {
  const digest = typeof error === 'object' && error && 'digest' in error ? String((error as { digest?: unknown }).digest ?? '') : '';
  return /^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/.test(digest);
}

/** Ne lève jamais : enregistrer une erreur ne doit pas en provoquer une autre. */
export async function recordServerError(db: Db, input: { route: string; kind: string; error: unknown }): Promise<void> {
  if (isFrameworkSignal(input.error)) return;
  try {
    const raw = input.error instanceof Error ? `${input.error.name}: ${input.error.message}` : String(input.error);
    const message = scrubPersonalData(raw) || 'Erreur sans message';
    const route = normalizeRoute(input.route);
    const kind = (input.kind || 'request').slice(0, 40);
    const fingerprint = createHash('sha256').update(`${kind}|${route}|${message}`).digest('hex');
    await db.insert(errorEvents).values({ fingerprint, route, kind, message })
      .onConflictDoUpdate({ target: errorEvents.fingerprint, set: { count: sql`${errorEvents.count} + 1`, lastAt: new Date() } });
  } catch { /* base indisponible : rien de plus à faire */ }
}
