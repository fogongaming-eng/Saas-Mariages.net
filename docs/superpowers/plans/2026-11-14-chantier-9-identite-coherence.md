# Chantier 9 — Identité sensorielle et cohérence — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toutes les pages parlent la même langue, professionnelle et claire : surfaces neutres sans halo, Connexions
aux gestes des Paramètres, icônes réglées partout (jeu choisi par le fondateur sur une planche), plus de petites
incohérences.

**Architecture:** Corrections dans les composants communs d'abord (carte, cadre d'intégrations), pour que chaque page en
profite ; les icônes du menu et des Paramètres passent par les deux listes qui décrivent la navigation (`navigation.ts`,
`settings-index.ts`) ; la garde des textes étendue aux phrases construites.

**Tech Stack:** Next.js 15, React 19, Tailwind 4, node:test, vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-14-identite-coherence-design.md`.

## Global Constraints

- Couleurs par variables ; aucune couleur écrite en dur dans ce qui est touché ; le bleu seulement pour le focus.
- Une seule action principale par écran ; 1366 et 390 px sans débordement ; textes conformes à `tests/textes.test.ts`.
- Aucune modification de `lib/db/schema.ts` ni de migration. Le logo ne change pas.
- `components/ui/button.tsx`, `badge.tsx`, `dropdown-menu.tsx` restent tels quels (primitives du fondateur).

## Review Focus

- Pages qui comptaient sur le halo ou les coins de 16 px de la carte : rien ne doit déborder ni se coller.
- Connexions : chaque service garde un titre et un bouton « Connecter » dans la même ligne (parcours e2e, lecteurs
  d'écran) ; les fenêtres de Google et Discord s'ouvrent toujours depuis la ligne.
- Icônes : même épaisseur et même taille dans le menu, les Paramètres et les boutons, sur ordinateur comme sur téléphone.
- Garde des textes : elle doit lire les gabarits sans se tromper sur les expressions `${…}`.

---

### Task 1: Des surfaces sans halo

**Files:**
- Modify: `components/ui/card.tsx`
- Test: `tests/card-ui.test.tsx`

**Interfaces:**
- Produces: `Card` sans halo ni prop `glowColor`, coins `rounded-xl`, bordure et `bg-card`.

- [ ] Tests d'abord : la carte ne rend qu'un seul élément enveloppant son contenu (pas de halo), garde `bg-card`,
  `border`, `rounded-xl`, et transmet `className`.
- [ ] Run: `npx vitest run tests/card-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 2: Connexions aux gestes des Paramètres

**Files:**
- Modify: `components/ui/integrations.tsx`, `app/(app)/dashboard/automatisations/page.tsx`
- Test: `tests/integrations-ui.test.tsx`

**Interfaces:**
- Produces: `Integrations` = section avec titre `h2` de 16 px, phrase, contenu dans une surface `bg-card` ; plus de cadre
  gris ; `IntegrationRow` connecté = `Badge variant="success"`.

- [ ] Tests d'abord : la section est nommée par son titre de niveau 2, sans cadre gris ; une ligne connectée affiche
  « Connecté » par le badge d'état ; une ligne à relier garde son titre de niveau 3 et son bouton « Connecter ».
- [ ] Run: `npx vitest run tests/integrations-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 3: Icônes, une planche pour choisir

**Files:**
- Create: planche comparative (capture du menu réel avec deux ou trois jeux libres), envoyée au fondateur
- Modify, une fois le jeu choisi : `components/app/navigation.ts`, `components/app/settings-index.ts`, les pages touchées

- [ ] Préparer la planche : le menu et les Paramètres réels, avec le jeu actuel réglé (une épaisseur, une taille) et
  deux jeux libres, à 1366 et 390 px ; l'envoyer au fondateur.
- [ ] Après son choix seulement : migrer, avec une garde qui refuse un mélange de jeux (`tests/icones.test.ts`).

### Task 4: Petites incohérences

**Files:**
- Modify: `components/app/new-contract-dialog.tsx`, `app/(app)/dashboard/clients/import-button.tsx`,
  `app/(app)/dashboard/equipe/page.tsx`, `app/(app)/dashboard/tarifs/page.tsx`, `lib/db/seed.ts`, `tests/textes.test.ts`

- [ ] Tests d'abord : la garde des textes refuse une phrase d'en-tête construite de plus de 80 caractères (gabarit) et
  l'émoji dans un libellé de bouton ; elle échoue sur Profils et Clients avant la correction.
- [ ] Run: `npx tsx --test tests/textes.test.ts` — Expected: FAIL. Corriger les textes, relancer : PASS.

### Task 5: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e sur construction de production.
- [ ] Captures 1366 et 390 px des pages qui avaient le halo, de Connexions et du menu.
- [ ] ROADMAP, vision produit, commit, push, Mac.
