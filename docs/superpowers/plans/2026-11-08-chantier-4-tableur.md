# Chantier 4 — Tableur au menu, ouvert directement — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L'entrée « Tableur » ouvre aussitôt le tableur Aumatly (onglets Demandes, E-mails, Tarifs, Devis) ; « Tous les tableaux » ouvre un sélecteur en liste verticale avec recherche, « + Nouveau tableau » et les propositions discrètes.

**Architecture:** `lib/sheets/tables.ts` expose `aumatlyWorkbookId(teamId)` (premier tableur Aumatly des liaisons Google) ; `app/(app)/dashboard/tableur/page.tsx` ouvre ce tableur sans `?id`, garde `?id` pour les autres ; `components/app/tables/tables-browser.tsx` passe en lignes (`ListRow`) et sert dans un panneau `TablesPicker` (« Tous les tableaux »).

**Tech Stack:** Next.js 15, PGlite (tests serveur), vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (Chantier 4).

## Global Constraints

- Entrée Tableur : ouvre directement le tableur Aumatly avec ses onglets (Demandes, E-mails, Tarifs, Devis).
- « Tous les tableaux » : liste verticale (une ligne par tableau : logo, nom, date, auteur), recherche, « + Nouveau tableau » ; propositions « Voulez-vous créer… ? » discrètes dans ce sélecteur.
- L'onglet Fichiers › Tableaux n'existe plus (fait au chantier 2) ; les tableurs restent visibles dans Drive.
- Jetons de la charte, une action principale, 1366 et 390 px sans débordement.

## Review Focus

- Google relié mais tableur Aumatly absent (supprimé dans Drive) → la liste s'affiche, avec « + Nouveau tableau ».
- Google non relié → une phrase et « Connecter Google », pas d'éditeur vide.
- `?id` d'un tableau inconnu ou mal formé → la liste, pas d'erreur.
- Recherche sans résultat dans le sélecteur → une phrase claire.
- Téléphone : le sélecteur occupe l'écran, la liste défile.

---

### Task 1: Liste verticale des tableaux

**Files:**
- Modify: `components/app/tables/tables-browser.tsx`
- Test: `tests/tables-ui.test.tsx`

**Interfaces:**
- Produces: `TablesBrowser` inchangé en propriétés ; rendu en `<ul aria-label="Vos tableaux">` de `ListRow` (logo, nom, « Modifié … par … », marques Aumatly / partagé / mise à jour en attente ; « … » : Ouvrir, Ouvrir dans Google Sheets, Renommer, Supprimer) ; propositions en lignes compactes au-dessus.

- [ ] Tests : une ligne par tableau dans l'ordre reçu ; le lien de la ligne ouvre `/dashboard/tableur?id=…` ; le menu garde ses actions ; proposition compacte (« Créer » / « Non merci ») ; recherche sans résultat.

### Task 2: Ouvert directement, sélecteur « Tous les tableaux »

**Files:**
- Modify: `lib/sheets/tables.ts`, `app/(app)/dashboard/tableur/page.tsx`
- Create: `components/app/tables/tables-picker.tsx`
- Test: `tests/tables.server.ts`, `tests/tables-ui.test.tsx`

**Interfaces:**
- Produces: `aumatlyWorkbookId(teamId: number) → Promise<string | null>` ; `TablesPicker({ children })` : bouton « Tous les tableaux » qui ouvre un panneau latéral contenant `TablesBrowser`.
- Page : sans `?id` et tableur Aumatly connu → éditeur de ce tableur, en-tête « Tableur » + « Tous les tableaux » ; `?id` valide → éditeur de ce tableau, même en-tête ; sinon la liste en pleine page.

- [ ] Tests : `aumatlyWorkbookId` (liaison avec tableur → son id ; sans liaison → null ; isolation entre espaces) ; sélecteur (le bouton ouvre le panneau « Tous les tableaux » avec la recherche et « + Nouveau tableau »).

### Task 3: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e (construction de production).
- [ ] Captures 1366/390 : tableur ouvert, sélecteur ouvert.
- [ ] ROADMAP, commit, push, Mac.
