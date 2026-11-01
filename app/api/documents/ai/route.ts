import { NextRequest } from 'next/server';
import { asc, and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db/drizzle';
import { businessProfiles, priceItems } from '@/lib/db/schema';
import { aiConfigured } from '@/lib/ai/draft';
import { writeDocumentWithControl } from '@/lib/control/document-agent';
import { drizzleControlStore } from '@/lib/control/store';
import { PRESET_KEYS, buildDocumentPrompt, presetMode } from '@/lib/documents/presets';
import { googleDocumentsForTeam } from '@/lib/google/documents';
import { consumeUsage, getLeadForTeam, getLeadMessages, releaseUsage } from '@/lib/leads/service';
import { requireTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';

const RequestSchema = z.object({
  target: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('destination'), id: z.coerce.number().int().positive() }),
    z.object({ kind: z.literal('drive'), id: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/) }),
  ]),
  preset: z.enum(PRESET_KEYS),
  instructions: z.string().trim().max(1500, { error: 'Précisions trop longues (1 500 caractères au plus).' }).optional(),
  leadId: z.coerce.number().int().positive().nullable().optional(),
  content: z.string().max(100_000, { error: 'Le document dépasse 100 000 caractères.' }),
  requestKey: z.string().uuid(),
});

type Event =
  | { type: 'text'; text: string }
  | { type: 'done'; text: string; checks: string[]; runId: number; mode: 'append' | 'replace' }
  | { type: 'error'; message: string };

const json = (body: Event, status: number) => new Response(`${JSON.stringify(body)}\n`, { status, headers: { 'content-type': 'application/x-ndjson; charset=utf-8' } });

/**
 * Rédaction d'un document par l'IA, en direct : la réponse est un flux de lignes JSON (texte au fil de l'eau, puis le
 * texte final et ses points à vérifier). Rien n'est enregistré dans le document : le prestataire insère après relecture.
 */
export async function POST(request: NextRequest) {
  const { team } = await requireTeam();
  const parsed = RequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ type: 'error', message: parsed.error.issues[0]?.message ?? 'Demande invalide.' }, 400);
  const input = parsed.data;
  if (!aiConfigured()) return json({ type: 'error', message: 'L’IA n’est pas configurée sur ce serveur : le document reste modifiable à la main.' }, 503);
  if (input.preset === 'libre' && !input.instructions) return json({ type: 'error', message: 'Écrivez vos précisions pour « Sur mesure », ou choisissez un modèle.' }, 400);
  if ((input.preset === 'continuer' || input.preset === 'ameliorer') && !input.content.trim()) {
    return json({ type: 'error', message: 'Le document est vide : choisissez un modèle (Devis, Contrat…) pour commencer.' }, 400);
  }

  let label = `Drive ${input.target.id}`;
  if (input.target.kind === 'destination') {
    const documents = await googleDocumentsForTeam(team.id);
    const document = documents.find((item) => item.destinationId === input.target.id);
    if (!document) return json({ type: 'error', message: 'Ce document Google n’est pas relié à votre espace.' }, 404);
    label = `Document Google ${document.email}`;
  }
  const lead = input.leadId ? await getLeadForTeam(team.id, input.leadId) : null;
  if (input.leadId && !lead) return json({ type: 'error', message: 'Cette demande est introuvable dans votre espace.' }, 404);

  const { planForTeam } = await import('@/lib/plans');
  const plan = planForTeam(team);
  if (!(await consumeUsage(team.id, 'aiDrafts', plan.aiDraftsPerMonth))) {
    return json({ type: 'error', message: `Vous avez utilisé les ${plan.aiDraftsPerMonth} rédactions IA du mois (offre ${plan.name}).` }, 429);
  }

  const [catalog, [profile], messages] = await Promise.all([
    db.select().from(priceItems).where(and(eq(priceItems.teamId, team.id), eq(priceItems.active, true))).orderBy(asc(priceItems.name)),
    db.select().from(businessProfiles).where(eq(businessProfiles.teamId, team.id)).limit(1),
    lead ? getLeadMessages(team.id, lead.id) : Promise.resolve([]),
  ]);
  const prompt = buildDocumentPrompt({
    preset: input.preset,
    instructions: input.instructions,
    content: input.content,
    teamName: team.name,
    catalog,
    profile: profile ?? null,
    lead: lead ? {
      coupleName: lead.coupleName, weddingDate: lead.weddingDate, location: lead.location, guests: lead.guests, budget: lead.budget,
      messages: messages.filter((message) => message.kind !== 'draft').map(({ kind, body, createdAt }) => ({ kind, body, createdAt })),
    } : null,
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Event) => {
        try { controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`)); } catch { /* lecteur parti */ }
      };
      let keepUsage = false;
      try {
        const result = await writeDocumentWithControl(drizzleControlStore(db), {
          teamId: team.id,
          target: { type: input.target.kind === 'destination' ? 'google_document' : 'drive_document', id: input.target.kind === 'destination' ? input.target.id : 0, label },
          preset: input.preset,
          prompt,
          content: input.content,
          catalogCents: catalog.map((item) => item.priceCents),
          profile: profile ?? null,
          leadBudget: lead?.budget ?? null,
          idempotencyKey: `manuel:document:${team.id}:${input.target.kind}:${input.target.id}:${input.requestKey}`,
        }, (text) => send({ type: 'text', text }), { signal: request.signal });
        if (result.ok) {
          keepUsage = true;
          send({ type: 'done', text: result.text, checks: result.checks, runId: result.runId, mode: presetMode(input.preset, input.content) });
        } else {
          send({ type: 'error', message: result.error });
        }
      } catch {
        send({ type: 'error', message: 'La rédaction a été interrompue. Réessayez.' });
      } finally {
        if (!keepUsage) await releaseUsage(team.id, 'aiDrafts').catch(() => undefined);
        try { controller.close(); } catch { /* déjà fermé */ }
      }
    },
  });
  // « no-transform » : jamais de compression qui retiendrait le texte au lieu de l'envoyer au fil de l'eau.
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}
