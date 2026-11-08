# Chantier 1 — Arrivée : implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (choisi : exécution dans la session, sans arrêt entre chantiers, à la demande du fondateur). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un prestataire arrive sur un espace prêt : plus de « Mise en place », une fenêtre de bienvenue claire en trois blocs, un accueil d'espace neuf calme, et l'aide qui arrive au bon moment.

**Architecture:** Le guide `SetupGuide` et sa logique d'étapes disparaissent. `ProfileReview` est remplacé par `WelcomeSheet` (même action `saveProfileAction`, même suggestion `profileSuggestionFor`), qui affiche un résumé lisible et passe un bloc en édition sur place. Un composant `Hint` (indice refermable, mémorisé par navigateur) porte l'aide contextuelle.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript strict, Tailwind 4 (variables de `app/globals.css`), Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-08-refonte-experience-design.md` (chantier 1, principes 1 à 6).

## Global Constraints

- Charte sombre : couleurs uniquement par variables CSS ; bleu réservé au focus ; aucune couleur écrite en dur.
- Textes au « vous », une phrase utile au plus sous un titre, ≤ 80 caractères ; aucun jargon technique ni « Paramètres › … » dans une phrase.
- Aucun avertissement technique montré au prestataire (IA absente : champ simplement « À compléter »).
- Pages vérifiées à 1366 px et 390 px sans débordement horizontal.
- `localStorage` seulement pour les commodités par navigateur, toujours dans un `try/catch`.

## Review Focus

- Fiche sans prénom ni nom d'entreprise → titre « Bienvenue » ; « C'est parfait » reste refusé tant que le nom est vide (champ requis visible dans le bloc ouvert).
- Bloc ouvert puis validation sans « Terminé » → les valeurs saisies dans le bloc ouvert sont bien enregistrées.
- Collecte qui échoue ou reste longue → « Découvrir en attendant » referme la fenêtre ; elle revient une seule fois quand la fiche est prête.
- Indice refermé → ne revient pas sur ce navigateur ; navigation privée (stockage refusé) → l'indice s'affiche sans planter.
- Profil de l'équipe (non propriétaire) → aucune fenêtre de bienvenue ni indice de propriétaire.

---

### Task 1: Retirer « Mise en place »

**Files:**
- Delete: `components/app/setup-guide.tsx`, `lib/onboarding.ts`, `lib/onboarding-data.ts`, `tests/onboarding.test.ts`
- Modify: `app/(app)/dashboard/layout.tsx` (import, `loadSetupSteps` dans le `Promise.all`, rendu `<SetupGuide …/>`), `components/app/sidebar.tsx:143` (commentaire), `package.json` (liste des tests unitaires si `tests/onboarding.test.ts` y figure)

- [ ] Supprimer les fichiers et leurs usages ; `npx tsc --noEmit -p .` → 0 erreur.
- [ ] `grep -rn "Mise en place\|SetupGuide\|setupSteps" app components lib` → aucun résultat hors commentaires de schéma.

### Task 2: Fenêtre de bienvenue `WelcomeSheet`

**Files:**
- Create: `components/app/welcome-sheet.tsx` (remplace `components/app/profile-review.tsx`, supprimé)
- Modify: `app/(app)/dashboard/layout.tsx` (rendu, prop `firstName`)
- Test: `tests/welcome-sheet-ui.test.tsx` (remplace `tests/profile-review-ui.test.tsx`)

**Interfaces:**
- Produces: `WelcomeSheet({ teamId, teamName, firstName, status, profile, suggestion }: { teamId: number; teamName: string; firstName: string | null; status: 'en_cours' | 'pret'; profile: ReviewProfile | null; suggestion: ReviewSuggestion | null })`, types `ReviewProfile`, `ReviewSuggestion` (mêmes formes qu'aujourd'hui), export `WELCOME_BLOCKS`.
- Consumes: `saveProfileAction(state, formData)` de `app/(app)/dashboard/actions.ts` (champs `teamName` + `PROFILE_FIELDS`).

Blocs (ordre et libellés exacts) :
- « Votre activité » : Nom de l'entreprise (`teamName`, requis), Métier (`trade`), Ville (`city`), Zone d'intervention (`serviceArea`), Présentation (`description`).
- « Vos coordonnées » : Téléphone (`phone`), Site web (`website`), Adresse de réponse (`replyEmail`), Signature (`signature`).
- « Vos offres et votre ton » : Offres (`offers`), Tarifs (`pricing`), Ton des réponses (`tone` : Chaleureux, Professionnel, Décontracté).

Textes exacts : titre « Bienvenue, {prénom} » (« Bienvenue » sans prénom) ; phrase « Votre fiche est prête. Elle sert à répondre en votre nom : un coup d'œil suffit. » ; valeur absente « À compléter » ; provenance « Préparée à partir de {sources} » (« a, b et c ») ; boutons « Modifier » / « Terminé » par bloc, « Plus tard », « C'est parfait » ; après enregistrement, toast « Fiche enregistrée. » ; collecte : « Bienvenue, {prénom} » + « Votre fiche se prépare à partir de votre compte Google. » + squelette + « Découvrir en attendant ».

- [ ] **Step 1: tests** — `tests/welcome-sheet-ui.test.tsx` :
  - « résumé en trois blocs » : `getByRole('dialog', { name: 'Bienvenue, Camille' })` ; régions `Votre activité`, `Vos coordonnées`, `Vos offres et votre ton` ; texte `06 12 34 56 78` ; au moins un « À compléter » ; « Préparée à partir de votre signature Gmail et 12 e-mails que vous avez envoyés » ; aucun texte `Montant retiré` ni `IA`.
  - « Modifier un bloc puis C'est parfait » : clic « Modifier » de « Vos coordonnées », saisie Ville impossible (pas dans ce bloc) mais Téléphone remplacé par `07 00 00 00 00`, clic « C'est parfait » sans « Terminé » → `saveProfileAction` reçoit `phone=07 00 00 00 00`, `teamName=Atelier Lumière`, `city=Lyon`, `tone=chaleureux` ; puis `status` « Fiche enregistrée. » et plus de dialogue.
  - « Plus tard » : la fenêtre ne revient pas au rendu suivant.
  - « Collecte » : dialogue « Bienvenue, Camille » avec « Votre fiche se prépare » ; « Découvrir en attendant » le referme ; page `/dashboard/profil` → rien.
  - « Sans prénom » : `getByRole('dialog', { name: 'Bienvenue' })`.
- [ ] **Step 2:** `npx vitest run tests/welcome-sheet-ui.test.tsx` → échoue (module absent).
- [ ] **Step 3:** implémenter `WelcomeSheet` : valeurs dans un état `Record<champ, string>` (profil enregistré, sinon suggestion) ; le formulaire porte tous les champs en `input type=hidden` sauf ceux du bloc ouvert (champs contrôlés) ; textes longs en résumé limité à 3 lignes (`line-clamp-3`, `whitespace-pre-line`).
- [ ] **Step 4:** tests au vert ; brancher dans `layout.tsx` ; supprimer `profile-review.tsx` et son test.

### Task 3: Accueil d'un espace neuf

**Files:**
- Modify: `app/(app)/dashboard/page.tsx` (branche `allLeads.length === 0`)
- Test: `e2e/parcours.spec.ts` (« nouvel arrivant »)

Textes exacts : titre « Bienvenue, {prénom} » ; Google relié → « Tout est prêt : vos prochaines demandes arriveront ici, avec une réponse préparée. » + bouton secondaire « Ajouter une demande » ; Google non relié → « Reliez votre compte Google : vos demandes, votre agenda et vos fichiers arrivent tout seuls. » + bouton principal « Connecter Google » (lien `/api/google/start`) + lien « Ajouter une demande à la main ».

- [ ] Remplacer la liste en trois étapes par ce bloc ; e2e : `heading` /Bienvenue/, lien « Connecter Google », lien « Ajouter une demande à la main », et `getByRole('dialog', { name: 'Mise en place d’Aumatly' })` → 0.

### Task 4: Indice contextuel et alertes téléphone

**Files:**
- Create: `components/app/hint.tsx`
- Modify: `app/(app)/dashboard/demandes/page.tsx`
- Test: `tests/hint-ui.test.tsx`

**Interfaces:**
- Produces: `Hint({ id, title, children, action }: { id: string; title: string; children: React.ReactNode; action?: { label: string; href: string } })` — rien au premier rendu serveur ; affiché après montage si `localStorage['aumatly.indice.' + id]` absent ; bouton « Fermer l'indice » qui mémorise.

- [ ] Tests : affiché puis fermé ; ne revient pas au rendu suivant ; stockage qui lève une erreur → affiché, la fermeture marche quand même pour la session.
- [ ] Demandes : propriétaire, au moins une demande, aucune liaison d'alerte (destinations activées hors `google`) → `Hint id="alertes-telephone"` titre « Être prévenu à chaque nouvelle demande », texte « Un message sur Telegram, Discord ou WhatsApp dès qu'une demande arrive. », action « Choisir une application » → `/dashboard/automatisations#connexions`.

### Task 5: Vérifier et livrer

- [ ] e2e : retirer les fermetures du guide (`Mise en place d’Aumatly`) des parcours ; adapter « fiche » aux nouveaux libellés si un parcours la touche.
- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e (worktree) → verts.
- [ ] Captures 1366/390 : arrivée (collecte, fenêtre, bloc ouvert), accueil neuf, demandes avec indice ; aucun débordement.
- [ ] ROADMAP, commit, push `plan-de-controle`, mise à jour du Mac.
