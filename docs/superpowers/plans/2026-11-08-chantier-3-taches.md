# Chantier 3 — Tâches à part, modifiables et supprimables — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Les tâches ont leur page, groupée par urgence, avec un panneau découpé (Détails, Planning, Équipe, Échanges) ; on les modifie et on les supprime (avec « Annuler » pendant 8 s) ; l'Agenda ne montre plus que des événements.

**Architecture:** Suppression douce (`work_tasks.deleted_at`, `deleted_by_id`) dans `lib/production/service.ts` (`updateTask`, `deleteTask`, `restoreTask`, filtres partout) ; actions serveur dans `app/(app)/dashboard/taches/production-actions.ts` ; regroupement pur dans `lib/production/groups.ts` ; notifications « Annuler » dans `components/ui/toaster.tsx` ; page reconstruite dans `components/app/production/task-workspace.tsx` (liste + panneau `TactileSheet`).

**Tech Stack:** Next.js 15, Drizzle + migration SQL versionnée, zod, PGlite (tests serveur), vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (Chantier 3, Principes : annulation plutôt que confirmation).

## Global Constraints

- Groupes : En retard, Aujourd'hui, À venir, Terminées ; « Les miennes / Toute l'équipe » ; « Nouvelle tâche ».
- Modifier : titre, description, date, durée, personne. Supprimer : corbeille + « Annuler » 8 s ; réservé au créateur ou au propriétaire de l'espace ; trace dans le fil de l'équipe.
- Panneau latéral découpé : Détails, Planning, Équipe, Échanges.
- Agenda : rendez-vous, mariages, dates bloquées et événements Google seulement.
- Toute requête sur `work_tasks` filtre `team_id` et exclut les tâches supprimées.
- Définition de terminé : migration, service zod, tests nominal / erreur / isolation, UI et e2e.
- Jetons de la charte, une action principale, textes au « vous », 1366 et 390 px sans débordement.

## Review Focus

- Suppression puis « Annuler » après que l'autre personne a reçu l'indication → la tâche revient, l'indication de suppression disparaît du fil.
- Personne qui réalise la tâche sans l'avoir créée → « Supprimer » absent ; l'action serveur refuse aussi.
- Ancien lien `?tache=ID` vers une tâche supprimée → la page s'ouvre sans panneau, sans erreur.
- Modifier l'échéance d'une tâche planifiée → le créneau se recalcule ; tâche terminée → seuls titre et description changent.
- Liste vide dans un groupe → le groupe n'apparaît pas ; tout vide → état vide avec « Nouvelle tâche ».

---

### Task 1: Suppression douce et modification (service)

**Files:**
- Create: `lib/db/migrations/00xx_*.sql` (par `npm run db:generate`)
- Modify: `lib/db/schema.ts` (`deletedAt`, `deletedById` ; `TEAM_EVENT_KINDS` + `tache_modifiee`, `tache_supprimee`), `lib/production/service.ts`, `lib/production/proposals.ts`, `lib/sheets/tables.ts`, `app/(app)/dashboard/recherche/page.tsx`, `app/(app)/dashboard/layout.tsx`
- Test: `tests/production-edit.server.ts` (ajouté à `npm test`)

**Interfaces:**
- Produces: `TaskUpdateSchema` ; `updateTask(actor: Actor, taskId: number, input: { title?; description?; deadlineAt?: Date | null; durationMinutes?: number | null; assigneeId?: number | null }) → Promise<void>` ; `deleteTask(actor, taskId) → Promise<void>` ; `restoreTask(actor, taskId) → Promise<void>`.
- Règles : modifier = personne qui réalise, créateur, propriétaire ; changer la personne = créateur ou propriétaire (créneau remis à zéro) ; durée ou échéance changées → nouveau placement ; tâche terminée → titre et description seulement ; supprimer / rétablir = créateur ou propriétaire ; « rétablir » efface l'indication « Supprimée » envoyée.

- [ ] Tests d'abord : nominal (créateur modifie → valeurs et placement ; supprime → absente de `listTasks`, `scheduledBetween`, compteurs ; rétablit → revient, indication retirée), erreur (titre vide ; personne qui réalise sans être créatrice ne supprime pas ; tâche déjà supprimée), isolation (autre espace : modifier, supprimer, rétablir refusés).

### Task 2: Notifications « Annuler »

**Files:**
- Create: `components/ui/toaster.tsx`
- Modify: `app/(app)/dashboard/layout.tsx` (fournisseur)
- Test: `tests/toaster-ui.test.tsx`

**Interfaces:**
- Produces: `ToasterProvider`, `useToast() → { show(input: { message: string; action?: { label: string; onClick: () => void }; durationMs?: number }) }` ; rendu en bas, `role="status"`, 8 s par défaut, un seul message à la fois (le suivant remplace).

- [ ] Tests : affichage ; « Annuler » appelle l'action et ferme ; disparition après 8 s (horloge simulée) ; un nouveau message remplace l'ancien.

### Task 3: Page des tâches

**Files:**
- Create: `lib/production/groups.ts`
- Modify: `components/app/list-row.tsx` (`onSelect` en plus de `href`), `components/app/production/task-workspace.tsx`, `components/app/production/task-forms.tsx`, `app/(app)/dashboard/taches/production-actions.ts`, `app/(app)/dashboard/taches/page.tsx`, `components/app/team-flux.tsx`
- Test: `tests/task-groups.test.ts`, `tests/task-workspace-ui.test.tsx`, `tests/fondations-ui.test.tsx`

**Interfaces:**
- Produces: `groupTasks(tasks: TaskSummary[], now: Date) → { key: 'retard' | 'aujourdhui' | 'a_venir' | 'terminees'; label: string; tasks: TaskSummary[] }[]` (groupes vides retirés ; tri : retard par échéance, aujourd'hui par créneau, à venir par créneau ou échéance puis sans date, terminées de la plus récente) ; actions `updateTaskAction`, `deleteTaskAction(taskId)`, `restoreTaskAction(taskId)`.
- Page : en-tête commun (« Tâches », phrase d'état, bascule, « Nouvelle tâche ») ; lignes (case « Terminer », titre, client, quand, personne ; « … » : Modifier, Supprimer) ; panneau latéral à onglets Détails (description, client, devis, modifier, terminer, supprimer), Planning (créneau, durée, déplacer), Équipe (personne, envoyée par, confier), Échanges (fil).

- [ ] Tests : regroupement (quatre groupes, tri, groupes vides absents) ; page (groupes visibles ; panneau à quatre onglets ; « Supprimer » absent pour la personne qui réalise ; suppression → ligne retirée + « Tâche supprimée. » + « Annuler » rétablit ; modification enregistrée).

### Task 4: Agenda sans tâches

**Files:**
- Modify: `app/(app)/dashboard/agenda/page.tsx`, `components/app/agenda-calendar.tsx`, `e2e/parcours.spec.ts`

- [ ] Plus de tâches dans le calendrier, plus de légende « Tâches », plus de « Nouvelle tâche » ni de carte « Tâches restantes » ; phrase d'en-tête : « Vos rendez-vous, mariages, dates bloquées et événements Google Agenda. » ; e2e « équipe » vérifie les tâches sur `/dashboard/taches`.

### Task 5: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e (construction de production).
- [ ] Captures 1366/390 : tâches (liste, panneau ouvert, suppression avec « Annuler »), agenda.
- [ ] ROADMAP, commit, push, Mac.
