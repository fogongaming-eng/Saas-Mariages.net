# Chantier 8 — Petites attentions — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** L'Accueil salue avec le calendrier (un mot écrit par les cases, puis les vraies couleurs), réglable dans les
Paramètres ; la mise en place s'allume en bandes de cases ; la 404 et le chargement parlent le même langage.

**Architecture:** Deux modules purs (`lib/greeting/words.ts` choisit le mot, `lib/greeting/dot-font.ts` le dessine en
points sur sept lignes) ; le cadre `EmailActivity` gagne un mode compact et une salutation pilotée par trois états CSS
(`data-greeting="pre" | "write" | "morph"`) ; `HomeGreeting` décide côté navigateur (une fois par session) ; le réglage
« Salutation » vit dans un cookie lu par le serveur (aucun changement de schéma, voir la conception).

**Tech Stack:** Next.js 15, React 19, CSS modules, node:test, vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-14-petites-attentions-design.md`.

## Global Constraints

- Le mot s'écrit en moins d'une seconde, reste environ trois secondes, puis chaque case prend sa vraie couleur : quatre à
  cinq secondes en tout ; une fois par ouverture d'Aumatly.
- Mots : « Bienvenue » (premier passage d'un compte de moins de sept jours), « Bon retour » (sept jours sans visite),
  « Bonjour » de 5 h à 11 h, « Hello », « Salut », « Coucou » ou « Bonjour » de 11 h à 18 h, « Bonsoir » ensuite (heure
  de Paris).
- Réglage « Salutation » : `calendrier` (par défaut), `texte`, `aucune` ; cookie `aumatly_salutation`, un an.
- Mouvement réduit : pas de glissement ni d'écriture progressive ; un fondu.
- Couleurs par variables ; aucune modification de `lib/db/schema.ts` ni de migration (travail en cours du fondateur
  sur son Mac).
- 1366 et 390 px sans débordement de la page ; textes conformes à `tests/textes.test.ts`.

## Review Focus

- Téléphone : le mot doit être lu en entier (le calendrier défile), puis le calendrier s'arrête sur les semaines récentes.
- Retour sur l'Accueil dans la même session : pas de deuxième salutation, pas de clignotement des couleurs.
- Réglage « texte » ou « aucune » : le serveur rend directement la bonne version, sans saut d'affichage.
- Calendrier trop étroit pour le mot (début d'année, peu de semaines) : le mot se place sans tomber sur une case absente.
- 404 dans l'espace : la barre latérale reste, une seule action principale ramène à l'Accueil.

---

### Task 1: Le mot et sa police de points

**Files:**
- Create: `lib/greeting/words.ts`, `lib/greeting/dot-font.ts`
- Test: `tests/greeting.test.ts`

**Interfaces:**
- Produces: `greetingWord({ now, firstVisit, accountNew, lastVisit }): string` ; `greetingText(word, firstName)`
  (« Bonjour Camille ») ; `wordPixels(word): { width: number; cells: [column: number, row: number][] }` (sept lignes,
  une colonne entre deux lettres, trois pour une espace) ; `wordOffset(width, weeks): number` (centré, jamais sur la
  première ni la dernière colonne).

- [ ] Tests d'abord : premier passage d'un compte neuf → « Bienvenue » ; ancien compte, premier passage → mot de
  l'heure ; huit jours sans visite → « Bon retour » ; 9 h → « Bonjour » ; 20 h et 3 h → « Bonsoir » ; 14 h → un mot de
  la journée, le même toute la journée ; « Bonjour » fait 31 colonnes, « Bienvenue » 42, « Bon retour » 43, « 404 » 14 ;
  chaque lettre des mots prévus existe ; `wordOffset(42, 49) === 3`, `wordOffset(43, 48) >= 1`.
- [ ] Run: `npx tsx --test tests/greeting.test.ts` — Expected: FAIL (modules absents). Implémenter, relancer : PASS.

### Task 2: Le calendrier écrit le mot

**Files:**
- Modify: `components/app/email-activity.tsx`, `components/app/email-activity.module.css`
- Create: `components/app/home-greeting.tsx`
- Test: `tests/home-greeting-ui.test.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `EmailActivity` accepte `compact` (sans titre, bascule ni « Voir plus ») et `greeting: string | null` ;
  `HomeGreeting({ activity, categories, accountNew, mode })` : lit `sessionStorage['aumatly.salutation.session']` et
  `localStorage['aumatly.salutation.derniere']`, choisit le mot, joue `pre → write → morph`, puis marque la session.

- [ ] Tests d'abord : première ouverture → `data-greeting="write"`, les cases du mot portent `data-word`, puis
  « morph » au bout de 3,5 s et plus rien après la fin ; même session → pas de salutation et aucune case `data-word` ;
  mouvement réduit → mot affiché sans écriture progressive puis fondu ; mode compact → ni « Statistiques » ni « Voir
  plus ».
- [ ] Run: `npx vitest run tests/home-greeting-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 3: L'Accueil et le réglage « Salutation »

**Files:**
- Modify: `app/(app)/dashboard/page.tsx`, `components/app/settings-index.ts`
- Create: `app/(app)/dashboard/parametres/salutation/page.tsx`, `app/(app)/dashboard/parametres/salutation/salutation-form.tsx`, `lib/greeting/mode.ts`
- Test: `tests/greeting.test.ts` (mode), `tests/salutation-ui.test.tsx`, `e2e/parcours.spec.ts`

**Interfaces:**
- Produces: `greetingMode(value?: string): 'calendrier' | 'texte' | 'aucune'` ; action `saveGreetingModeAction(mode)`
  (zod, cookie d'un an) ; page « Salutation » à trois choix ; Accueil : titre « Bonjour Camille » visible en mode
  `texte`, réservé aux lecteurs d'écran sinon ; calendrier compact sous le titre ; phrase et « Nouvelle demande » dessous.

- [ ] Tests d'abord : `greetingMode` (valeur inconnue → `calendrier`) ; la page propose trois choix, le choix courant est
  coché, en choisir un appelle l'action ; e2e : choisir « Un texte au-dessus du calendrier » → l'Accueil montre
  « Bonjour … » en clair.
- [ ] Run: `npx vitest run tests/salutation-ui.test.tsx` et `npx tsx --test tests/greeting.test.ts` — Expected: FAIL.
  Implémenter, relancer : PASS.

### Task 4: La mise en place en bandes de cases

**Files:**
- Create: `components/app/setup-bands.tsx`
- Modify: `app/(app)/dashboard/page.tsx` (espace neuf)
- Test: `tests/setup-bands-ui.test.tsx`

**Interfaces:**
- Produces: `SetupBands({ google, profile, firstMail })` avec `profile: 'en_cours' | 'pret' | 'applique' | 'ecarte' |
  'echec' | null` : trois bandes (« Google relié », « Votre fiche validée », « Premier e-mail rangé »), une seule action
  à la fois (« Connecter Google », puis « Voir ma fiche » quand elle est prête), « Tout est prêt » à la fin.

- [ ] Tests d'abord : rien de fait → bande 1 éteinte et seule action « Connecter Google » ; Google relié et fiche prête →
  bande 1 allumée, action « Voir ma fiche » ; tout fait → trois bandes allumées, « Tout est prêt », aucune action
  principale.
- [ ] Run: `npx vitest run tests/setup-bands-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 5: La 404 et le chargement

**Files:**
- Create: `components/app/dot-word.tsx`, `app/(app)/dashboard/not-found.tsx`, `app/(app)/dashboard/[...introuvable]/page.tsx`, `app/(app)/dashboard/loading.tsx`
- Modify: `app/not-found.tsx`
- Test: `tests/dot-word-ui.test.tsx`, `e2e/parcours.spec.ts`

**Interfaces:**
- Produces: `DotWord({ word, label })` (grille de cases qui écrit le mot, `role="img"` nommé) ; `DotLoader` (vague de
  cases, « Chargement » pour les lecteurs d'écran, visible après un court délai).

- [ ] Tests d'abord : `DotWord` dessine exactement les cases de `wordPixels('404')` et porte son nom ; le chargement est
  annoncé (`role="status"`) ; e2e : `/dashboard/une-page-qui-n-existe-pas` → « Cette page n’existe pas » avec la barre
  latérale, et le lien principal ramène à l'Accueil.
- [ ] Run: `npx vitest run tests/dot-word-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 6: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e sur construction de production.
- [ ] Captures 1366 et 390 px (transitions ralenties) : Accueil qui salue, mode texte, mise en place, 404, chargement.
- [ ] Aide (article « Salutation »), ROADMAP, vision produit (partie 2), commit, push, Mac.
