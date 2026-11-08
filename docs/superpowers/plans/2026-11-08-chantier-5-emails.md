# Chantier 5 — E-mails : un cadre « Activité », « Voir plus » en plein écran, une ligne de chiffres — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La page E-mails montre un seul cadre « Activité » qui bascule entre le calendrier et les barres des mois (les cases
glissent vers leur mois puis s'empilent), un « Voir plus » plein écran avec toutes les statistiques, et une ligne de chiffres
(filtres) au-dessus de la liste à la place des huit cartes.

**Architecture:** La période devient douze mois civils partout (`periodStart`), pour que chaque case du calendrier ait sa barre.
`lib/mailbox/activity-layout.ts` (pur) donne à chaque jour sa place dans les deux vues (colonne et ligne ; mois, départ et
hauteur en fraction du mois le plus chargé). Le cadre place les cases en CSS (`email-activity.module.css`, unités de
conteneur) : changer `data-mode` suffit, les transitions font le reste, en deux étapes.

**Tech Stack:** Next.js 15, React 19, CSS modules, Radix Dialog, vitest + Testing Library, node:test, PGlite, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (Chantier 5, principes 1, 3 et 6).

## Global Constraints

- Un cadre « Activité » : bascule Calendrier ⇄ Statistiques ; les cases (une par jour) glissent vers la colonne de leur mois
  puis s'empilent en barres, dans le même style ; retour inverse ; fondu si mouvement réduit.
- « Voir plus » : plein écran avec toutes les statistiques (mois, jours de la semaine, heures, catégories, tableau).
- Les cartes de répartition et de classement résumées en une ligne de chiffres au-dessus de la liste.
- Mouvement : 150–250 ms par étape, ease-out ; chaque marque reste la même donnée ; `prefers-reduced-motion` → fondu simple.
- Couleurs par variables de la charte seulement ; une action principale par écran ; aucun point médian ni flèche « → » dans
  les nouveaux textes ; une phrase de 80 caractères au plus sous un titre.
- 1366 px et 390 px sans débordement horizontal de la page (le calendrier défile dans son cadre sur téléphone).

## Review Focus

- Téléphone : calendrier défilé vers la droite, puis « Statistiques » → les barres sont dans la partie visible ; rotation
  de l'écran en vue Statistiques → les barres restent visibles.
- Boîte dont tous les e-mails ont plus de douze mois → « Aucun e-mail reçu en douze mois », barres plates, aucun NaN.
- Un mois minuscule à côté d'un mois énorme (1 contre 600) → sa barre reste visible (3 % au moins), comme dans « Voir plus ».
- Clavier : en vue Statistiques, Tab passe par les douze mois (pas par les 300 jours cachés) ; Échap ferme « Voir plus ».
- Deux clics rapides sur la bascule pendant le fondu → l'affichage final est le dernier choisi, jamais resté transparent.

---

### Task 1: Douze mois civils partout

**Files:**
- Modify: `lib/mailbox/heatmap.ts`, `lib/mailbox/activity.ts`
- Test: `tests/mail-heatmap.test.ts`, `tests/mail-activity.server.ts`

**Interfaces:**
- Produces: `periodStart(today: string): string` (1er du mois, onze mois avant le mois de `today`) ;
  `buildHeatmap(days, today, from = periodStart(today))` : première colonne = lundi de la semaine de `from`, cases
  `before` (avant `from`) et `future` (après `today`) ; `months: { key: 'AAAA-MM', label, column }[]` (les douze mois) ;
  `mailActivity` compte jours, heures et jours de la semaine sur la même période.

- [ ] Tests d'abord : `periodStart('2026-11-07') === '2025-12-01'`, `periodStart('2026-01-31') === '2025-02-01'` ;
  calendrier du 2026-11-07 : 49 semaines, première `2025-12-01`, douze mois dont le premier en colonne 0, e-mail du
  2025-11-20 hors total ; période commençant un mardi (`2026-03-15` → `2025-04-01`) : la case du lundi 31 mars est `before` ;
  côté serveur, un e-mail du 2025-11-20 n'est ni dans `days` ni dans `hours`.
- [ ] Run: `npx tsx --test tests/mail-heatmap.test.ts` et `npx tsx --conditions=react-server --test tests/mail-activity.server.ts`
  Expected: FAIL (`periodStart` absent, 53 semaines).
- [ ] Implémenter, relancer : PASS.

### Task 2: La place de chaque jour dans les deux vues

**Files:**
- Create: `lib/mailbox/activity-layout.ts`
- Test: `tests/activity-layout.test.ts`

**Interfaces:**
- Consumes: `Heatmap` (Task 1).
- Produces: `activityLayout(map: Heatmap): ActivityLayout` avec
  `months: { key: string; label: string; name: string; total: number; byCategory: Record<string, number> }[]` (douze),
  `calendar: Record<day, { column: number; row: number }>`,
  `bars: Record<day, { month: number; start: number; size: number; top: boolean }>` (fractions de la plus haute barre).

- [ ] Tests d'abord : 2025-12-01 → colonne 0, ligne 0 ; 2026-11-07 → colonne 48, ligne 5 ; 5 déc. (4) puis 20 déc. (6)
  et 3 janv. (10) : `{month 0, start 0, size .4}`, `{month 0, start .4, size .6, top}`, `{month 1, start 0, size 1, top}` ;
  jour vide du 6 déc. → taille 0 posée sur le 5 ; mois de 1 e-mail face à 600 → somme de ses tailles = 0,03 ; boîte vide →
  toutes les tailles à 0, aucun NaN.
- [ ] Run: `npx tsx --test tests/activity-layout.test.ts` — Expected: FAIL (module absent). Implémenter, relancer : PASS.

### Task 3: Le cadre « Activité » et sa bascule

**Files:**
- Modify (réécriture): `components/app/email-activity.tsx`
- Create: `components/app/email-activity.module.css`
- Test: `tests/email-activity-ui.test.tsx` (réécrit)

**Interfaces:**
- Consumes: `activityLayout` (Task 2).
- Produces: `EmailActivity({ activity, categories, decisions, total })` ; `CategoryStat`, `DecisionStat` exportés ;
  le détail d'un jour (fenêtre déplacée depuis `email-stats.tsx`) ; bouton « Voir plus » (ouvre Task 4).
- Vue : `section` « Activité » ; groupe « Affichage de l’activité » (Calendrier, Statistiques, `aria-pressed`) ;
  `data-mode="calendar" | "bars"` sur le graphique ; en Statistiques, cases retirées de l'accessibilité, douze boutons de mois
  (« Novembre 2026 : 15 e-mails (Publicités 10, Demandes 5) »), clic = détail épinglé sous le graphique.
- CSS : `--cell` borné 11–16 px selon la largeur (unités de conteneur), `--scroll` = défilement au moment de la bascule ;
  aller : glisser (`left`, 250 ms, décalage de 3 ms par semaine) puis empiler (`top`, `height`, `width`, couleur, 250 ms) ;
  retour dans l'ordre inverse ; mouvement réduit : transitions coupées, fondu de 150 ms piloté par le composant.

- [ ] Tests d'abord : titre « Activité » et « 15 e-mails reçus en douze mois » ; 342 jours ; survol → détail ; clic sur un
  jour → fenêtre du jour avec « Voir les e-mails de ce jour » (`?jour=2026-11-07`) ; « Statistiques » → `aria-pressed`,
  calendrier caché, douze mois, la case du 7 nov. porte `--m: 11` et `--h: 0.8`, clic sur un mois → son détail ; retour au
  calendrier ; mouvement réduit → `data-fading` puis la vue Statistiques après 150 ms, et deux clics rapides finissent sur le
  dernier choix sans rester transparents.
- [ ] Run: `npx vitest run tests/email-activity-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 4: « Voir plus » en plein écran

**Files:**
- Create: `components/app/email-overview.tsx`
- Test: `tests/email-overview-ui.test.tsx`

**Interfaces:**
- Consumes: `activityLayout().months`, `MailActivity`, `CategoryStat[]`, `DecisionStat[]`.
- Produces: `EmailOverview({ open, onOpenChange, activity, categories, decisions, total })` : fenêtre plein écran
  « Statistiques des e-mails » (« Les douze derniers mois, à l’heure de Paris. », bouton « Fermer ») ; chiffres clés
  (`StatCard`) ; Par mois ; Par jour de la semaine ; Par heure ; Par catégorie (douze mois, part, phrase d'aide, libellé Gmail,
  lien vers la liste) ; Comment vos e-mails ont été triés (toute la boîte : règles, IA, à vérifier, avec liens) ; tableau mois ×
  catégories avec total, toujours visible.

- [ ] Tests d'abord : la fenêtre « Statistiques des e-mails » occupe l'écran (`inset-0`) ; « Par jour de la semaine, surtout
  le samedi » ; « Par heure, pic vers 9 h » ; barre « De 9 h à 10 h : 10 e-mails » ; catégories : lien « Voir les e-mails :
  Demandes » vers `?categorie=demande` ; tri : lien « Voir les e-mails : À vérifier » vers `?verifier=1` ; tableau
  « E-mails reçus par mois » de 13 lignes et 8 colonnes ; « Fermer » referme.
- [ ] Run: `npx vitest run tests/email-overview-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.

### Task 5: Une ligne de chiffres au-dessus de la liste, page réécrite

**Files:**
- Create: `components/app/mail-filters.tsx`
- Modify: `app/(app)/dashboard/emails/page.tsx`, `lib/support/articles.ts`, `e2e/parcours.spec.ts`
- Delete: `components/app/email-stats.tsx`
- Test: `tests/mail-filters-ui.test.tsx`

**Interfaces:**
- Produces: `MailFilters({ filters, extra })` : `nav` « Catégories d’e-mails » ; liens « Tous », chaque catégorie, « À vérifier »
  avec leur nombre, l'actif en `aria-current="page"` ; `extra` = filtre du jour ou du tri en puce retirable.
- Page : titre « E-mails », une phrase ; « Actualiser » seul en en-tête ; sans e-mail, un seul état vide (pas de cadre, pas
  de ligne, pas de liste) ; sinon cadre « Activité », ligne de chiffres + recherche, liste, pages sans point médian.

- [ ] Tests d'abord : ordre et nombres (« Tous 1 234 », « Demandes 12 », …, « À vérifier 3 ») ; lien actif ; puce
  « Reçus le samedi 7 novembre » et son lien « Retirer le filtre ».
- [ ] Run: `npx vitest run tests/mail-filters-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.
- [ ] e2e : titre « E-mails », « Aucun e-mail pour l’instant », ni cadre « Activité » ni ligne de chiffres sans e-mail.

### Task 6: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e sur construction de production.
- [ ] Aperçu avec une boîte réaliste (script dans `.data/`) : captures 1366 et 390 px (calendrier, mi-transition,
  Statistiques, « Voir plus »), pas de débordement.
- [ ] Article d'aide, ROADMAP, commit, push, Mac.
