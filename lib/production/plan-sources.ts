// Liste de production d'un événement : sources données à l'IA, contrôle de sa réponse et liste de secours (une tâche par
// ligne du devis). Pur : testé seul.
import type { QuoteLine } from '@/lib/db/schema';

export type PlanTask = { title: string; detail: string | null; line: string | null };
export type CatalogEntry = { id: number; name: string; description: string | null };
export type PlanSourceInput = {
  lead: { coupleName: string; weddingDate: string | null; guests: number | null; location: string | null };
  quote: { id: number; status: string; lines: QuoteLine[] };
  catalog: CatalogEntry[];
};

const clean = (value: string) => value.replace(/\s+/g, ' ').trim();
const key = (value: string) => clean(value).toLocaleLowerCase('fr-FR');
const PRICE = /\d[\d\s.,]*\s?(?:€|eur(?:os?)?\b)/gi;

/** Texte donné à l'IA : l'événement, chaque ligne du devis et sa description au catalogue (jamais de prix). */
export function productionSources(input: PlanSourceInput): string {
  const catalog = new Map(input.catalog.map((entry) => [entry.id, entry]));
  const event = [
    `Événement : ${input.lead.coupleName}`,
    input.lead.weddingDate ? `le ${input.lead.weddingDate}` : null,
    input.lead.guests ? `${input.lead.guests} invités` : null,
    input.lead.location ? `à ${input.lead.location}` : null,
  ].filter(Boolean).join(', ');
  const lines = input.quote.lines.map((line) => {
    const description = catalog.get(line.priceItemId)?.description?.replace(PRICE, '').trim();
    return `- ${clean(line.name)} — ${line.quantity} ${line.unit}${description ? `\n  Au catalogue : ${clean(description)}` : ''}`;
  });
  return [`${event}.`, `Devis n° ${input.quote.id} (${input.quote.status}) :`, ...lines].join('\n');
}

/**
 * Réponse de l'IA contrôlée : chaque tâche doit venir d'une ligne du devis (sinon retirée), sans montant, sans doublon.
 * Les retraits sont dits à la coordination.
 */
export function checkPlan(tasks: PlanTask[], lines: QuoteLine[]): { tasks: PlanTask[]; checks: string[] } {
  const known = new Map(lines.map((line) => [key(line.name), clean(line.name)]));
  const checks: string[] = [];
  const seen = new Set<string>();
  const kept: PlanTask[] = [];
  for (const task of tasks) {
    const line = task.line ? known.get(key(task.line)) ?? null : null;
    if (!line) {
      checks.push(`« ${clean(task.title)} » retirée : elle ne vient d’aucune ligne du devis.`);
      continue;
    }
    let title = clean(task.title.replace(PRICE, ''));
    let detail = task.detail ? clean(task.detail.replace(PRICE, '')) : null;
    if (title !== clean(task.title) || (task.detail && detail !== clean(task.detail))) checks.push(`Montant retiré de « ${title} » : les prix restent dans le devis.`);
    if (!title) continue;
    if (seen.has(key(title))) continue;
    seen.add(key(title));
    title = title.slice(0, 120);
    detail = detail ? detail.slice(0, 400) : null;
    kept.push({ title, detail: detail || null, line });
  }
  return { tasks: kept, checks };
}

/** Sans IA : une tâche par ligne du devis, avec ses quantités et sa description au catalogue. */
export function tasksFromLines(lines: QuoteLine[], catalog: CatalogEntry[]): PlanTask[] {
  const entries = new Map(catalog.map((entry) => [entry.id, entry]));
  return lines.map((line) => {
    const description = entries.get(line.priceItemId)?.description?.replace(PRICE, '').trim();
    return {
      title: clean(line.name).slice(0, 120),
      detail: [`${line.quantity} ${line.unit}`, description ? clean(description) : null].filter(Boolean).join(' — ').slice(0, 400) || null,
      line: clean(line.name),
    };
  });
}
