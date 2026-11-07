import 'server-only';

import { createHash } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { and, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/lib/db/drizzle';
import { driveItems, driveSuggestions } from '@/lib/db/schema';
import { drizzleControlStore } from '@/lib/control/store';
import { runAgent } from '@/lib/control/runner';
import { localAiProvider } from '@/lib/ai/provider';
import { anthropicPaidEnabled } from '@/lib/ai/anthropic-policy';
import { aiConfigured } from '@/lib/ai/draft';
import { googleAccessForTeam } from '@/lib/google/connection';
import { moveDriveFile } from '@/lib/google/drive-api';
import type { DriveSuggestionDto, SuggestRunSummary } from '@/lib/drive/suggest-types';

const MAX_FILES = 25;
const MAX_FOLDERS = 80;
const MODEL = process.env.ANTHROPIC_TRIAGE_MODEL || process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5';

const AnswerSchema = z.object({
  suggestions: z.array(
    z.object({
      id: z.number().int(),
      folderId: z.string().nullable(),
      reason: z.string().optional(),
      confidence: z.number().optional(),
    }),
  ),
});
type Answer = z.infer<typeof AnswerSchema> | null;

const SYSTEM = [
  "Tu ranges les fichiers Google Drive d'un prestataire de mariage (photographe, traiteur, DJ, fleuriste, etc.).",
  'Pour chaque fichier, choisis le dossier existant le plus pertinent dans la liste fournie.',
  "Si le fichier est deja bien place ou si aucun dossier ne convient, mets folderId a null.",
  "N'invente jamais de dossier : utilise uniquement les identifiants fournis.",
  'Reponds uniquement en JSON, sans texte autour, sous la forme :',
  '{"suggestions":[{"id":<id du fichier>,"folderId":"<identifiant du dossier ou null>","reason":"<raison courte en francais>","confidence":<0 a 100>}]}',
].join('\n');

function inParentClause(parentGoogleId: string | null, teamId: number) {
  return parentGoogleId
    ? eq(driveItems.parentGoogleId, parentGoogleId)
    : or(
        isNull(driveItems.parentGoogleId),
        sql`not exists (select 1 from drive_items p where p.team_id = ${teamId} and p.google_id = drive_items.parent_google_id)`,
      );
}

export async function suggestForFolder(
  teamId: number,
  parentGoogleId: string | null,
): Promise<SuggestRunSummary> {
  if (!aiConfigured()) {
    return {
      created: 0,
      analysed: 0,
      message: "Aucune IA n'est configurée (Ollama, vLLM ou Anthropic). Vérifie la configuration, puis réessaie.",
    };
  }

  const files = await db
    .select()
    .from(driveItems)
    .where(
      and(
        eq(driveItems.teamId, teamId),
        eq(driveItems.trashed, false),
        sql`${driveItems.kind} <> 'folder'`,
        inParentClause(parentGoogleId, teamId),
      ),
    )
    .limit(200);

  const existing = await db
    .select({ itemId: driveSuggestions.itemId })
    .from(driveSuggestions)
    .where(eq(driveSuggestions.teamId, teamId));
  const done = new Set(existing.map((row) => row.itemId));
  const todo = files.filter((file) => !done.has(file.id)).slice(0, MAX_FILES);
  if (todo.length === 0) {
    return { created: 0, analysed: 0, message: 'Rien de nouveau à trier dans ce dossier.' };
  }

  const folderRows = await db
    .select()
    .from(driveItems)
    .where(and(eq(driveItems.teamId, teamId), eq(driveItems.trashed, false), eq(driveItems.kind, 'folder')))
    .limit(300);
  const nameById = new Map(folderRows.map((f) => [f.googleId, f.name]));
  const folders = folderRows
    .filter((f) => f.googleId !== parentGoogleId)
    .slice(0, MAX_FOLDERS)
    .map((f) => {
      const parentName = f.parentGoogleId ? nameById.get(f.parentGoogleId) : undefined;
      return { id: f.googleId, chemin: parentName ? `${parentName} / ${f.name}` : f.name };
    });
  if (folders.length === 0) {
    return { created: 0, analysed: 0, message: "Aucun dossier de destination dans l'index. Crée d'abord quelques dossiers." };
  }

  const input = JSON.stringify({
    dossiers: folders,
    fichiers: todo.map((f) => ({
      id: f.id,
      nom: f.name,
      type: f.kind,
      extrait: (f.contentText ?? '').replace(/\s+/g, ' ').slice(0, 300),
    })),
  });

  const key = createHash('sha256')
    .update(todo.map((f) => `${f.id}:${f.modifiedAt ? f.modifiedAt.getTime() : 0}`).join('|'))
    .digest('hex')
    .slice(0, 32);

  const result = await runAgent<Answer>(
    drizzleControlStore(db as never),
    {
      agent: 'tri-drive',
      teamId,
      trigger: 'drive.tri',
      idempotencyKey: `drive-tri:${key}:${Math.floor(Date.now() / 3_600_000)}`,
      summarize: (value: Answer) => ({ propositions: value?.suggestions.length ?? 0 }),
    },
    async (ctx) => {
      const localProvider = localAiProvider('drive');
      if (localProvider) {
        const answer = await ctx.llm(
          'classer',
          { input },
          () => localProvider.chat({ system: SYSTEM, user: input, timeoutMs: 120_000 }),
          (r) => ({ provider: localProvider.name, model: localProvider.model, ...(r.ok && r.usage ? r.usage : {}) }),
        );
        const parsed = answer.ok ? AnswerSchema.safeParse(answer.data) : null;
        await ctx.decision('validation', { valide: Boolean(parsed?.success) });
        return parsed?.success ? parsed.data : null;
      }
      if (!anthropicPaidEnabled()) return null;
      const client = new Anthropic();
      const response = await ctx.llm(
        'classer',
        { input },
        () =>
          client.messages.create({
            model: MODEL,
            max_tokens: 1500,
            system: SYSTEM,
            messages: [{ role: 'user', content: input }],
          }),
        (r) => ({
          provider: 'anthropic',
          model: r.model,
          inputTokens: r.usage.input_tokens,
          outputTokens: r.usage.output_tokens,
        }),
      );
      const text = response.content.map((block) => (block.type === 'text' ? block.text : '')).join('');
      let data: unknown = null;
      try {
        data = JSON.parse(text.replace(/```(?:json)?/gi, '').trim());
      } catch {
        /* réponse non JSON */
      }
      const parsed = AnswerSchema.safeParse(data);
      await ctx.decision('validation', { valide: parsed.success });
      return parsed.success ? parsed.data : null;
    },
  );

  if (result.status !== 'succeeded' || !result.value) {
    return {
      created: 0,
      analysed: todo.length,
      message: `L'IA n'a pas renvoyé de réponse exploitable (statut : ${String(result.status)}).`,
    };
  }

  const folderPath = new Map(folders.map((f) => [f.id, f.chemin]));
  const byId = new Map(todo.map((f) => [f.id, f]));
  const seen = new Set<number>();
  const rows: (typeof driveSuggestions.$inferInsert)[] = [];
  for (const s of result.value.suggestions) {
    if (seen.has(s.id)) continue;
    const item = byId.get(s.id);
    if (!item || !s.folderId) continue;
    const target = folderPath.get(s.folderId);
    if (!target || s.folderId === item.parentGoogleId) continue;
    seen.add(s.id);
    let confidence = s.confidence ?? 50;
    if (confidence <= 1) confidence *= 100;
    rows.push({
      teamId,
      itemId: item.id,
      targetFolderGoogleId: s.folderId,
      targetFolderName: target,
      reason: s.reason ? s.reason.slice(0, 300) : null,
      confidence: Math.round(Math.min(100, Math.max(0, confidence))),
      status: 'pending',
    });
  }
  if (rows.length > 0) await db.insert(driveSuggestions).values(rows);

  return {
    created: rows.length,
    analysed: todo.length,
    message:
      rows.length === 0
        ? 'Analyse terminée : aucun déplacement proposé, les fichiers semblent déjà bien placés.'
        : undefined,
  };
}

function toDto(row: { s: typeof driveSuggestions.$inferSelect; i: typeof driveItems.$inferSelect }): DriveSuggestionDto {
  return {
    id: row.s.id,
    itemId: row.i.id,
    itemName: row.i.name,
    itemGoogleId: row.i.googleId,
    itemKind: row.i.kind,
    webViewLink: row.i.webViewLink,
    targetFolderGoogleId: row.s.targetFolderGoogleId,
    targetFolderName: row.s.targetFolderName,
    reason: row.s.reason,
    confidence: row.s.confidence,
  };
}

export async function listPendingSuggestions(teamId: number): Promise<DriveSuggestionDto[]> {
  const rows = await db
    .select({ s: driveSuggestions, i: driveItems })
    .from(driveSuggestions)
    .innerJoin(driveItems, eq(driveSuggestions.itemId, driveItems.id))
    .where(
      and(
        eq(driveSuggestions.teamId, teamId),
        eq(driveSuggestions.status, 'pending'),
        eq(driveItems.trashed, false),
      ),
    )
    .orderBy(desc(driveSuggestions.createdAt))
    .limit(100);
  return rows.map(toDto);
}

export async function acceptSuggestion(teamId: number, suggestionId: number) {
  const rows = await db
    .select({ s: driveSuggestions, i: driveItems })
    .from(driveSuggestions)
    .innerJoin(driveItems, eq(driveSuggestions.itemId, driveItems.id))
    .where(and(eq(driveSuggestions.id, suggestionId), eq(driveSuggestions.teamId, teamId)))
    .limit(1);
  const row = rows[0];
  if (!row) throw new Error('Proposition introuvable.');
  if (row.s.status !== 'pending') throw new Error('Cette proposition a déjà été traitée.');
  if (!row.s.targetFolderGoogleId) throw new Error('Dossier de destination manquant.');

  const access = await googleAccessForTeam(teamId, 'drive');
  await moveDriveFile(
    access.accessToken,
    row.i.googleId,
    row.s.targetFolderGoogleId,
    row.i.parentGoogleId ?? undefined,
  );
  await db
    .update(driveItems)
    .set({ parentGoogleId: row.s.targetFolderGoogleId })
    .where(eq(driveItems.id, row.i.id));
  await db
    .update(driveSuggestions)
    .set({ status: 'accepted', decidedAt: new Date() })
    .where(eq(driveSuggestions.id, suggestionId));
}

export async function rejectSuggestion(teamId: number, suggestionId: number) {
  await db
    .update(driveSuggestions)
    .set({ status: 'rejected', decidedAt: new Date() })
    .where(and(eq(driveSuggestions.id, suggestionId), eq(driveSuggestions.teamId, teamId)));
}