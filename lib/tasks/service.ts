import { and, eq, inArray } from 'drizzle-orm';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { workTaskDependencies, workTasks, type WorkTaskStatus } from '@/lib/db/schema';

type Db = PgDatabase<any, any>;

export class WorkTaskError extends Error {}

export const WorkTaskInputSchema = z.object({
  title: z.string().trim().min(1, 'Indiquez le nom de la tâche.').max(200),
  description: z.string().trim().max(4000).optional().default(''),
  parentId: z.number().int().positive().nullable().optional(),
  dueDate: z.iso.date().nullable().optional(),
  dependsOnTaskIds: z.array(z.number().int().positive()).max(30).default([]),
});

async function validateTaskLinks(db: Db, teamId: number, taskId: number | null, parentId: number | null, dependencyIds: number[]) {
  if (new Set(dependencyIds).size !== dependencyIds.length) throw new WorkTaskError('Une tâche ne peut être sélectionnée qu’une fois.');
  if (taskId !== null && dependencyIds.includes(taskId)) throw new WorkTaskError('Une tâche ne peut pas dépendre d’elle-même.');

  const linkedIds = [...new Set([...dependencyIds, ...(parentId ? [parentId] : [])])];
  if (linkedIds.length) {
    const rows = await db.select({ id: workTasks.id, status: workTasks.status }).from(workTasks)
      .where(and(eq(workTasks.teamId, teamId), inArray(workTasks.id, linkedIds)));
    if (rows.length !== linkedIds.length) throw new WorkTaskError('Une tâche liée n’existe pas dans cet espace.');
    if (parentId && rows.find((row) => row.id === parentId)?.status === 'terminee') {
      throw new WorkTaskError('Rouvrez le parent avant d’ajouter une sous-tâche.');
    }
  }

  let ancestorId = parentId;
  while (ancestorId) {
    if (dependencyIds.includes(ancestorId)) throw new WorkTaskError('Une sous-tâche ne peut pas dépendre de son parent ou d’un ancêtre.');
    const [ancestor] = await db.select({ parentId: workTasks.parentId }).from(workTasks)
      .where(and(eq(workTasks.id, ancestorId), eq(workTasks.teamId, teamId))).limit(1);
    ancestorId = ancestor?.parentId ?? null;
  }

  if (taskId === null || dependencyIds.length === 0) return;
  const edges = await db.select({ taskId: workTaskDependencies.taskId, dependsOnTaskId: workTaskDependencies.dependsOnTaskId })
    .from(workTaskDependencies).where(eq(workTaskDependencies.teamId, teamId));
  const prerequisites = new Map<number, number[]>();
  for (const edge of edges) {
    if (edge.taskId === taskId) continue;
    prerequisites.set(edge.taskId, [...(prerequisites.get(edge.taskId) ?? []), edge.dependsOnTaskId]);
  }
  const pending = [...dependencyIds];
  const visited = new Set<number>();
  while (pending.length) {
    const current = pending.pop()!;
    if (current === taskId) throw new WorkTaskError('Cette dépendance créerait une boucle.');
    if (visited.has(current)) continue;
    visited.add(current);
    pending.push(...(prerequisites.get(current) ?? []));
  }
}

export async function createWorkTask(db: Db, teamId: number, input: unknown) {
  const parsed = WorkTaskInputSchema.safeParse(input);
  if (!parsed.success) throw new WorkTaskError(parsed.error.issues[0]?.message ?? 'Tâche invalide.');
  const data = parsed.data;
  const parentId = data.parentId ?? null;
  await validateTaskLinks(db, teamId, null, parentId, data.dependsOnTaskIds);
  const [task] = await db.insert(workTasks).values({
    teamId,
    parentId,
    title: data.title,
    description: data.description || null,
    dueDate: data.dueDate ?? null,
  }).returning();
  if (!task) throw new WorkTaskError('La tâche n’a pas pu être créée.');
  if (data.dependsOnTaskIds.length) {
    await db.insert(workTaskDependencies).values(data.dependsOnTaskIds.map((dependsOnTaskId) => ({
      teamId, taskId: task.id, dependsOnTaskId,
    })));
  }
  return task;
}

export async function setWorkTaskDependencies(db: Db, teamId: number, taskId: number, dependencyIds: number[]) {
  const [task] = await db.select().from(workTasks).where(and(eq(workTasks.teamId, teamId), eq(workTasks.id, taskId))).limit(1);
  if (!task) throw new WorkTaskError('Tâche introuvable dans cet espace.');
  await validateTaskLinks(db, teamId, taskId, task.parentId, dependencyIds);
  await db.delete(workTaskDependencies).where(and(eq(workTaskDependencies.teamId, teamId), eq(workTaskDependencies.taskId, taskId)));
  if (dependencyIds.length) {
    await db.insert(workTaskDependencies).values(dependencyIds.map((dependsOnTaskId) => ({ teamId, taskId, dependsOnTaskId })));
  }
}

export async function setWorkTaskStatus(db: Db, teamId: number, taskId: number, status: WorkTaskStatus) {
  const [task] = await db.select().from(workTasks).where(and(eq(workTasks.teamId, teamId), eq(workTasks.id, taskId))).limit(1);
  if (!task) throw new WorkTaskError('Tâche introuvable dans cet espace.');
  if (status === 'terminee') {
    const dependencies = await db.select({ id: workTasks.id, status: workTasks.status })
      .from(workTaskDependencies)
      .innerJoin(workTasks, eq(workTaskDependencies.dependsOnTaskId, workTasks.id))
      .where(and(eq(workTaskDependencies.teamId, teamId), eq(workTaskDependencies.taskId, taskId), eq(workTasks.teamId, teamId)));
    if (dependencies.some((dependency) => dependency.status !== 'terminee')) {
      throw new WorkTaskError('Terminez d’abord les tâches prérequises.');
    }
    const [openChild] = await db.select({ id: workTasks.id }).from(workTasks)
      .where(and(eq(workTasks.teamId, teamId), eq(workTasks.parentId, taskId), eq(workTasks.status, 'a_faire'))).limit(1);
    const [activeChild] = await db.select({ id: workTasks.id }).from(workTasks)
      .where(and(eq(workTasks.teamId, teamId), eq(workTasks.parentId, taskId), eq(workTasks.status, 'en_cours'))).limit(1);
    if (openChild || activeChild) throw new WorkTaskError('Terminez d’abord les sous-tâches.');
  }
  const [updated] = await db.update(workTasks).set({ status, updatedAt: new Date() })
    .where(and(eq(workTasks.id, taskId), eq(workTasks.teamId, teamId))).returning();
  if (!updated) throw new WorkTaskError('La tâche n’a pas pu être mise à jour.');
  return updated;
}

export async function listWorkTasks(db: Db, teamId: number) {
  const [tasks, dependencies] = await Promise.all([
    // Étapes d'organisation seulement : les tâches de production (recettes…) ont leurs propres vues.
    db.select().from(workTasks).where(and(eq(workTasks.teamId, teamId), eq(workTasks.kind, 'tache'))).orderBy(workTasks.dueDate, workTasks.createdAt),
    db.select().from(workTaskDependencies).where(eq(workTaskDependencies.teamId, teamId)),
  ]);
  const dependencyIds = [...new Set(dependencies.map((dependency) => dependency.dependsOnTaskId))];
  const dependencyTasks = dependencyIds.length
    ? await db.select({ id: workTasks.id, title: workTasks.title, status: workTasks.status })
      .from(workTasks).where(and(eq(workTasks.teamId, teamId), inArray(workTasks.id, dependencyIds)))
    : [];
  const dependencyById = new Map(dependencyTasks.map((task) => [task.id, task]));
  return tasks.map((task) => ({
    ...task,
    dependencies: dependencies.filter((dependency) => dependency.taskId === task.id)
      .map((dependency) => dependencyById.get(dependency.dependsOnTaskId)).filter((value) => value !== undefined),
  }));
}
