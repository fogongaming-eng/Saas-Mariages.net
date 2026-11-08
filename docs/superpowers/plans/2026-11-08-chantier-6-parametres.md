# Chantier 6 — Paramètres : une seule recherche — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La recherche des réglages n'existe qu'une fois, dans la barre latérale des Paramètres ; l'accueil des Paramètres
liste les catégories avec l'état réel de chacune, sans second champ ni compteur d'usage.

**Architecture:** `components/app/settings-home.tsx` perd son champ et sa logique de recherche ; la page
`app/(app)/dashboard/parametres/page.tsx` perd le cadre « Réponses IA ce mois » (déjà affiché dans Abonnement, « Réponses
rédigées par l’IA », et dans Intelligence artificielle) ; les titres de groupe passent en casse normale dans l'accueil et
dans la barre latérale (`settings-nav.tsx`).

**Tech Stack:** Next.js 15, vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (Chantier 6, principes 1 et 3).

## Global Constraints

- Une seule recherche : celle de la barre latérale des réglages ; la page d'accueil des réglages liste les catégories sans
  second champ ni compteur d'usage (déplacé dans Abonnement et Intelligence artificielle).
- Une phrase de 80 caractères au plus sous le titre ; pas de point médian ; pas de libellé en capitales.
- 1366 px et 390 px sans débordement.

## Review Focus

- Téléphone : la recherche des réglages reste accessible (dans le menu replié des Paramètres).
- Profil ouvert par QR code : « Mon compte » reste masqué dans l'accueil comme dans la barre latérale.
- Compteur d'usage : toujours visible dans Abonnement et dans Intelligence artificielle après son retrait de l'accueil.

---

### Task 1: Accueil des Paramètres sans second champ ni compteur

**Files:**
- Modify: `components/app/settings-home.tsx`, `components/app/settings-nav.tsx`, `app/(app)/dashboard/parametres/page.tsx`
- Test: `tests/settings-ui.test.tsx`, `e2e/parcours.spec.ts`

**Interfaces:**
- Produces: `SettingsHome({ statuses, details, hidden })` inchangé en propriétés ; rendu : une section par groupe
  (titre `h2` en casse normale), lignes avec état, aucun champ de recherche.

- [ ] Tests d'abord : accueil sans `searchbox`, chaque groupe a son titre sans classe `uppercase`, l'état réel s'affiche,
  « Mon compte » masqué quand demandé ; barre latérale : titres de groupe sans `uppercase` ; e2e : plus de « Réponses IA ce
  mois » sur l'accueil, la recherche de la barre latérale trouve « Profils » avec « qr » (ordinateur et téléphone).
- [ ] Run: `npx vitest run tests/settings-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 2: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e sur construction de production.
- [ ] Captures 1366 et 390 px de l'accueil des Paramètres.
- [ ] ROADMAP, commit, push, Mac.
