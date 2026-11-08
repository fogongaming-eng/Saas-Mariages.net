# Chantier 2 — Fondations visuelles, menu, Accueil — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une base visuelle unique (jetons, en-tête, onglets soulignés, lignes de liste, états vides, chiffres neutres), un menu à huit entrées avec une barre du haut « cloche + avatar », et un Accueil calme bâti autour de « À faire ».

**Architecture:** Les jetons vivent dans `app/globals.css` (bloc `.dark`) ; les composants communs dans `components/app/` (en-tête, onglets, ligne de liste, chiffre) et `components/ui/empty-state.tsx` ; le menu dans `components/app/navigation.ts` (source unique) ; le menu du compte dans `components/app/account-menu.tsx`. L'Accueil se reconstruit sur ces pièces et abandonne `refonte-v3.css` et `dashboard.module.css`.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind 4 (variables CSS), Radix (menus), vitest + Testing Library, tests `node:test` (tsx), Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (sections Principes, Architecture de l'information, Composants communs, Chantier 2).

## Global Constraints

- Fond #050505 ; surfaces étagées #0C0C0C → #111111 → #171717 ; séparations #1F1F1F–#292929 ; texte #F0F0F0, secondaire #8F8F8F, tertiaire #5C5C5C ; bleu #438BFF réservé au focus et à la sélection ; vert, orange, rouge réservés aux états. Contraste du texte ≥ 4,5:1.
- Couleurs uniquement par les variables (`bg-card`, `text-muted-foreground`…) : aucune couleur écrite en dur (`[#…]`, `text-white`, `bg-white`) dans les pages et composants de l'espace.
- Une seule action principale par écran (bouton blanc) ; le reste en bouton discret ou dans « … ».
- Au plus une phrase sous un titre (≤ 80 caractères), au « vous », sans mécanique interne ni chevrons.
- Mouvement 150–250 ms, ease-out ; `prefers-reduced-motion` respecté.
- Menu : Accueil · Demandes (onglets Demandes, Clients) · E-mails · Agenda · Tâches · Devis et contrats (onglets Prestations, Contrats et paiements) · Tableur · Fichiers (onglets Drive, Documents). Bas : Paramètres ; Espace fondateur pour `ADMIN_EMAILS`.
- Barre du haut : cloche, puis avatar (compte, abonnement, aide, déconnexion). « Profiter de l'offre » quitte la barre latérale.
- Pages vérifiées à 1366 px et 390 px sans débordement horizontal.
- Les primitives `components/ui/button.tsx`, `badge.tsx`, `dropdown-menu.tsx` ne changent pas.

## Review Focus

- Profil de l'équipe (ouvert par QR code, sans compte e-mail) → menu du compte sans « Compte » ; son accueil reste ses tâches.
- Ancien lien `/dashboard/agenda/taches` ou `/dashboard/taches` (redirection 308 gardée par le navigateur) → la page des tâches s'ouvre, entrée « Tâches » allumée, jamais de boucle de redirection.
- Accueil avec 0 action à faire → une phrase calme, pas de liste vide ; plus de 8 actions → 8 affichées et « Tout voir ».
- Pipeline au clavier : le menu « Déplacer » s'ouvre, change le statut, et l'erreur serveur remet la carte à sa place.
- Téléphone 390 px : barre du haut (marque, cloche, avatar, menu) sans débordement ; menu du compte lisible.

---

### Task 1: Jetons de la charte

**Files:**
- Modify: `app/globals.css` (bloc `.dark`, `@theme inline`)
- Test: `tests/charte.test.ts` (ajouté à la liste `npm test` si la liste est explicite)

**Interfaces:**
- Produces: variables `--card #0c0c0c`, `--secondary #111111`, `--muted #171717`, `--popover #171717`, `--accent #222222`, `--border #292929`, `--border-subtle #1f1f1f` (classe `border-subtle`), `--subtle-foreground #5c5c5c` (classe `text-subtle-foreground`) ; inchangés : `--background #050505`, `--foreground #f0f0f0`, `--muted-foreground #8f8f8f`, `--ring #438bff`.

- [ ] Test d'abord : lit le bloc `.dark` ; valeurs ci-dessus ; contraste (WCAG) de `--foreground` et `--muted-foreground` sur `--background`, `--card`, `--secondary`, `--muted`, `--popover` ≥ 4,5 ; `--subtle-foreground` ≥ 3 sur `--background` (texte non essentiel seulement) ; `--border-subtle` et `--border` dans la plage #1F1F1F–#292929.
- [ ] Le voir échouer, écrire les jetons, le voir passer.

### Task 2: Composants communs

**Files:**
- Modify: `components/app/page-header.tsx`, `components/app/section-tabs.tsx`, `components/ui/empty-state.tsx`
- Create: `components/app/list-row.tsx`, `components/app/stat-card.tsx`
- Test: `tests/fondations-ui.test.tsx`

**Interfaces:**
- Produces: `PageHeader({ title, description?, children? })` (inchangé : h1 24 px semi-gras sans `text-white`, une ligne atténuée, actions à droite) ; `SectionTabs()` (onglets soulignés, sans cadre) ; `EmptyState({ icon, title, children?, action? }: { …; action?: React.ReactNode })` ; `ListRow({ href, title, meta?, leading?, trailing?, actions? }: { href: string; title: string; meta?: React.ReactNode; leading?: React.ReactNode; trailing?: React.ReactNode; actions?: React.ReactNode })` rendu en `<li>` de 56 px minimum, lien sur toute la ligne, actions hors du lien (révélées au survol et au focus, toujours visibles sur écran tactile) ; `StatCard({ label, value, hint? })`.

- [ ] Tests : en-tête (h1, phrase, actions) ; onglets (`aria-current="page"` sur l'onglet actif, aucun cadre `rounded-xl border` autour) ; état vide avec action ; ligne : nom accessible du lien = titre, actions pas imbriquées dans le lien ; chiffre : libellé et valeur.
- [ ] Les voir échouer (ListRow, StatCard absents ; onglets encadrés), écrire, les voir passer.

### Task 3: Menu à huit entrées et barre du haut

**Files:**
- Modify: `components/app/navigation.ts`, `components/app/sidebar.tsx`, `app/(app)/dashboard/layout.tsx`, `app/(app)/dashboard/taches/page.tsx`, `app/(app)/dashboard/agenda/taches/page.tsx`, `app/(app)/dashboard/abonnement/page.tsx`, `tests/home.test.ts`, `tests/sidebar-profile.test.tsx`, `e2e/parcours.spec.ts`
- Create: `components/app/account-menu.tsx`
- Test: `tests/navigation.test.ts`, `tests/account-menu-ui.test.tsx`

**Interfaces:**
- Produces: `NAVIGATION` à huit entrées (ordre des Global Constraints) ; entrée Tâches `{ href: '/dashboard/taches', label: 'Tâches', counter: 'tasks', also: ['/dashboard/agenda/taches'] }` ; Tableur `{ href: '/dashboard/tableur', label: 'Tableur' }` ; Agenda sans onglets ; Fichiers onglets Drive, Documents. `sectionOf(pathname)` choisit le lien le plus précis (le plus long). `AccountMenu({ userLabel, userEmail, userImage, planName, supportEmail, recentFeedback?, hideAccount? })`.
- La page des tâches est servie à `/dashboard/taches` ; `/dashboard/agenda/taches` affiche la même page (réexport, sans redirection : pas de boucle avec l'ancienne 308).

- [ ] Tests : huit entrées dans l'ordre ; `sectionOf('/dashboard/agenda/taches')` → Tâches ; `sectionOf('/dashboard/tableur')` → Tableur ; Fichiers sans onglet Tableaux ; menu du compte : « Compte », « Abonnement » (avec l'offre), « Aide et support », « Une idée ? Un souci ? », « Se déconnecter » (appelle `signOut`) ; `hideAccount` retire « Compte » ; barre latérale sans bloc profil ni « Profiter de l'offre ».
- [ ] Abonnement : les limites (réponses IA, demandes du mois, profils) passent de la pastille à la page.
- [ ] e2e « abonnement » et « menu » adaptés (huit entrées, menu du compte).

### Task 4: Accueil

**Files:**
- Modify: `app/(app)/dashboard/page.tsx`, `components/app/lead-kanban.tsx`, `app/layout.tsx` (retire `refonte-v3.css`)
- Delete: `app/(app)/dashboard/dashboard.module.css`, `app/refonte-v3.css` (si plus aucun usage)
- Create: `lib/home/todo.ts`
- Test: `tests/home-todo.test.ts`, `tests/lead-kanban-ui.test.tsx`

**Interfaces:**
- Produces: `buildTodo(input: { leads; draftedLeadIds: Set<number>; conflicts; openReminders: number; myTasksToday; now: Date }) → TodoItem[]` avec `TodoItem = { key: string; title: string; meta: string; href: string }`, triés : réponses à préparer, relances dues, dates en double, tâches du jour ; au plus 8.
- Accueil propriétaire : « Bonjour {prénom} » + une phrase d'état ; un seul bouton principal « Nouvelle demande » ; « À faire » (ListRow) avec « Tout voir » vers `/dashboard/notifications` quand il y a plus ; quatre StatCard (Nouvelles demandes, Délai de réponse sur 30 jours, Taux de signature, Signé depuis le 1er janvier) ; Pipeline ; propositions de tâches conservées. Plus de dossiers en dégradé, de bandeau « éléments à traiter » ni de bloc « Brouillon IA » (devenu une ligne d'« À faire »).
- Pipeline : plus de `<select>` ; menu « Déplacer » (DropdownMenu) par carte, mise à jour optimiste, retour à la place d'origine si le serveur refuse.

- [ ] Tests : `buildTodo` (ordre, plafond 8, libellés « Répondre à … » / « Relire la réponse prête pour … » / « Relancer … » ; vide → []) ; pipeline : le menu liste les statuts sauf l'actuel, un choix appelle l'action, une erreur remet la carte.

### Task 5: Couleurs en dur remplacées par les jetons

**Files:**
- Modify: `app/(app)/dashboard/demandes/page.tsx` (et liste en ListRow), `components/app/agenda-calendar.tsx`, `components/app/drive-explorer.tsx`, `components/app/drive-preview-dialog.tsx`, `components/app/drive-galaxy.tsx`, `app/(app)/dashboard/equipe/team-forms.tsx`, `app/(app)/dashboard/demandes/[id]/page.tsx`, `app/(app)/dashboard/clients/[id]/page.tsx`
- Test: `tests/charte.test.ts` (garde : aucune classe `[#…]`, `text-white`, `bg-white` dans `app/(app)` et `components/app`)

- [ ] Garde d'abord (échoue sur les fichiers listés), puis remplacement par les jetons ; Demandes en lignes de 56 px avec PageHeader.

### Task 6: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e (construction de production) → verts.
- [ ] Captures 1366/390 : accueil, demandes, agenda, fichiers, menu du compte ouvert ; aucun débordement.
- [ ] ROADMAP, commit, push `plan-de-controle`, mise à jour du Mac.
