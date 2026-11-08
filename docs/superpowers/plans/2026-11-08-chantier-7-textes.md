# Chantier 7 — Textes — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tous les titres, sous-titres, boutons, états vides et messages suivent le principe 3 (une phrase utile de 80
caractères au plus sous un titre, au « vous », sans mécanique interne) ; plus de point médian ni de libellé en capitales ;
les options rares rangées dans « … ».

**Architecture:** Une garde (`tests/textes.test.ts`) lit les pages et composants de l'espace (`app/(app)`, `components/app`)
et refuse les points médians hors commentaires, les classes `uppercase` (sauf `first-letter:uppercase`) et les phrases
d'en-tête (`description="…"` de `PageHeader`) de plus de 80 caractères. Les textes sont réécrits jusqu'à ce qu'elle passe ;
les en-têtes chargés sont revus en capture.

**Tech Stack:** node:test, Next.js 15, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (Chantier 7, principes 1 et 3).

## Global Constraints

- Au plus une phrase utile sous un titre (≤ 80 caractères), au « vous », orientée vers ce que la personne obtient ; jamais de
  mécanique interne (« lus en direct », « tenu à jour », « rempli par Aumatly ») ni de nom de menu entre chevrons dans une
  phrase.
- Une seule action principale par écran ; options rares dans « … » ou sous « Plus d'options ».
- Listes d'informations séparées par des virgules, pas par des points médians ; libellés en casse normale.

## Review Focus

- Les informations perdues en raccourcissant une phrase d'en-tête (règle des prix, modèle de relance) restent dites là où
  elles servent.
- Les textes testés ailleurs (vitest, e2e) suivent la réécriture, sans affaiblir ce que les tests vérifient.
- 390 px : les en-têtes raccourcis tiennent sans débordement.

---

### Task 1: La garde des textes

**Files:**
- Create: `tests/textes.test.ts`

**Interfaces:**
- Produces: trois tests node (points médians, capitales, phrases d'en-tête ≤ 80 caractères) listant chaque fichier fautif.

- [ ] Écrire la garde ; Run: `npx tsx --test tests/textes.test.ts` — Expected: FAIL (62 points médians, 8 capitales,
  15 phrases trop longues).

### Task 2: Réécriture

**Files:**
- Modify: les fichiers listés par la garde ; tests vitest et e2e qui citent un texte réécrit.

- [ ] Réécrire chaque phrase d'en-tête (≤ 80 caractères), chaque suite d'informations (virgules), chaque libellé en
  capitales ; garder ailleurs une information utile retirée d'un en-tête.
- [ ] Run: `npx tsx --test tests/textes.test.ts` — Expected: PASS ; `npx vitest run` — Expected: PASS.

### Task 3: En-têtes chargés et livraison

- [ ] Captures 1366 et 390 px des pages principales : une action principale par écran, options rares dans « … ».
- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e sur construction de production.
- [ ] ROADMAP, commit, push, Mac.
