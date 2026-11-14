# Chantier 10 — Centre des automatisations — plan d'exécution

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ce qu'Aumatly fait seul se règle à un seul endroit, Paramètres › Automatisations ; un envoi sans relecture ne
s'active qu'après un avertissement accepté, s'inscrit au Journal et se retire en un clic.

**Architecture:** Un catalogue pur décrit les trois automatisations existantes (colonnes de `teams`), leur risque, leur
avertissement versionné et leur disponibilité ; un service zod change une automatisation à la fois (mise à jour
conditionnelle + ligne `activity_logs` au code structuré) ; la page des Paramètres et sa fenêtre de confirmation
s'appuient dessus ; Connexions, l'accueil des Paramètres, le Journal, Demandes et l'aide sont raccordés.

**Tech Stack:** Next.js 15 (actions serveur), React 19, Tailwind 4, Drizzle + PGlite, zod, node:test, vitest + Testing
Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-14-centre-automatisations-design.md`.

## Global Constraints

- Aucune modification de `lib/db/schema.ts` ni de migration (travail du fondateur sur son Mac).
- Codes d'action : `AUTOMATION_ON:<id>:<version>` et `AUTOMATION_OFF:<id>` ; identifiants `brouillon`,
  `premiere-reponse`, `relances` ; version des deux avertissements : `2026-11-14`.
- Seul le propriétaire (`role === 'owner'`) modifie ; désactiver est toujours possible ; activer exige la disponibilité et,
  pour un envoi sans relecture, la version exacte de l'avertissement.
- Couleurs par variables ; une seule action principale par écran ; 1366 et 390 px sans débordement ; textes conformes à
  `tests/textes.test.ts` (pas de point médian, description de page de 80 caractères au plus, pas d'émoji).
- `components/ui/button.tsx`, `badge.tsx`, `dropdown-menu.tsx` restent tels quels.

## Review Focus

- Double clic sur « Activer » ou deux onglets : une seule ligne au Journal, l'état final cohérent.
- Automatisation activée puis devenue indisponible (e-mail retiré du serveur, phase de lancement) : l'interrupteur
  montre l'état enregistré et se désactive en un clic ; il ne se rallume jamais sans fenêtre.
- Fenêtre fermée par Échap, la croix ou un clic dehors : rien n'est activé, la case est décochée à la réouverture.
- Membre non propriétaire, ou requête forgée vers l'action serveur : refus côté serveur, pas seulement dans l'interface.
- Le Journal d'un autre espace ne montre jamais ces lignes ; la page Demandes n'annonce que les envois réellement actifs.

---

### Task 1: Catalogue et journal des automatisations

**Files:**
- Create: `lib/automations/catalog.ts`, `lib/automations/journal.ts`
- Test: `tests/automations.test.ts`

**Interfaces:**
- Produces (`catalog.ts`): `AUTOMATION_IDS`, `type AutomationId`, `type AutomationContext = { emailReady: boolean;
  autoSendAllowed: boolean; followUpAllowed: boolean }`, `type AutomationConsent = { version; question; changes;
  safeguards; risk; acceptance; confirm }`, `type Automation = { id; column: 'autoDraft' | 'autoReply' | 'autoFollowUp';
  title; description; journalName; consent: AutomationConsent | null }`, `AUTOMATIONS`, `automationById(id: string):
  Automation | null`, `unavailableReason(a, ctx): string | null`, `partialNote(a, ctx): string | null`,
  `isEffective(a, enabled: boolean, ctx): boolean`.
- Produces (`journal.ts`): `automationAction(id, enabled, version?): string`, `parseAutomationAction(action): { id;
  enabled; version: string | null } | null`, `automationActionLabel(action): string | null`, `type AutomationHistory =
  { enabled: boolean; at: Date; by: string | null }`, `historySentence(h: AutomationHistory): string`.

- [ ] Tests d'abord : identifiants uniques et colonnes distinctes ; `brouillon` sans avertissement, les deux envois
  avec un avertissement de version `2026-11-14` et une case d'acceptation ; `unavailableReason` : e-mail non configuré
  ferme les deux envois, profil prudent ferme la première réponse seulement, offre sans relances ferme les relances, le
  brouillon est toujours disponible ; `partialNote` des relances quand le profil est prudent ; `isEffective` faux si
  indisponible ; aller-retour `automationAction` ↔ `parseAutomationAction` (version gardée à l'activation, absente à la
  désactivation), codes inconnus → `null` (`SIGN_IN`, `AUTOMATION_ON:inconnu:x`) ; libellés « Envoi automatique de la
  première réponse activé » et « Brouillon à chaque demande désactivé » ; `historySentence` → « Activé le 14 nov. 2026 à
  18:05 par Camille Martin. » (heure de Paris), sans « par » quand personne n'est connu.
- [ ] Run: `npx tsx --test tests/automations.test.ts` — Expected: FAIL (modules absents). Implémenter, relancer : PASS.
- [ ] Commit : « Automatisations : catalogue, avertissements versionnés et codes du Journal ».

### Task 2: Service des automatisations

**Files:**
- Create: `lib/automations/service.ts`
- Test: `tests/automations.server.ts` (ajouté à la liste `--conditions=react-server` du script `test`)

**Interfaces:**
- Consumes: Task 1.
- Produces: `type AutomationActor = { teamId: number; userId: number; role: string }`, `type AutomationChange =
  { ok: true; changed: boolean } | { ok: false; error: string }`, `setAutomation(actor, ctx, input: unknown):
  Promise<AutomationChange>` (entrée zod `{ id, enabled, consent? }`), `saveFollowUpDays(actor, input: unknown):
  Promise<AutomationChange>` (entrée `{ days: string[] }`, trois au plus, vides ignorés, entiers de 1 à 60),
  `automationHistory(teamId): Promise<Partial<Record<AutomationId, AutomationHistory>>>` (dernière ligne par
  automatisation, nom ou e-mail de la personne).

- [ ] Tests d'abord, sur PGlite migrée (modèle `tests/support.server.ts`) : le propriétaire active la première réponse
  avec la bonne version → colonne vraie, une ligne `AUTOMATION_ON:premiere-reponse:2026-11-14` à son nom ; sans version
  ou avec une ancienne → refus « relisez », rien ne change ; e-mail non configuré → refus avec la raison ; membre →
  refus ; réactiver ce qui est actif → `changed: false`, toujours une seule ligne ; désactiver → `AUTOMATION_OFF`,
  possible même quand indisponible ; brouillon sans version ; identifiant inconnu → « Réglage inconnu. » ; isolation :
  l'espace B garde ses colonnes et un Journal vide, `automationHistory(B)` vide ; délais : « 3, 7, vide » → `[3, 7]`,
  « 0 » ou « 90 » → refus ; `automationHistory(A)` donne la dernière action par automatisation.
- [ ] Run: `npx tsx --conditions=react-server --test tests/automations.server.ts` — Expected: FAIL. Implémenter (mise à
  jour `where id = équipe and colonne <> valeur returning`, la ligne du Journal seulement si une ligne a changé),
  relancer : PASS.
- [ ] Commit : « Automatisations : service validé, une seule ligne au Journal par changement ».

### Task 3: Page Paramètres › Automatisations

**Files:**
- Create: `app/(app)/dashboard/parametres/automatisations/page.tsx`, `actions.ts`, `automation-center.tsx`
- Modify: `components/ui/tactile-dialog.tsx` (libellé caché de la croix : « Fermer »)
- Test: `tests/automation-center-ui.test.tsx`

**Interfaces:**
- Consumes: Tasks 1 et 2.
- Produces: `setAutomationAction(input: { id: string; enabled: boolean; consent?: string }): Promise<{ ok: true } | { ok:
  false; error: string }>`, `saveFollowUpDaysAction(state, formData)` ; `type AutomationView = { id; title;
  description; enabled; unavailable: string | null; note: string | null; history: string | null; consent:
  AutomationConsent | null }` ; `AutomationCenter({ items, canEdit, days })`.

- [ ] Tests d'abord (action serveur simulée) : deux sections « Préparer pour vous » et « Envoyer à votre place » ;
  chaque interrupteur nommé par son titre ; activer la première réponse ouvre la fenêtre sans appeler l'action ;
  « Activer l'envoi » inactif tant que la case n'est pas cochée ; Annuler → interrupteur toujours éteint, action non
  appelée ; confirmer → action appelée avec `{ id: 'premiere-reponse', enabled: true, consent: '2026-11-14' }`,
  interrupteur allumé, message « inscrit au Journal » ; réouverture après Annuler → case décochée ; désactiver un envoi
  actif → action appelée aussitôt, sans fenêtre ; brouillon → action aussitôt ; automatisation indisponible et éteinte
  → interrupteur inactif et raison lisible ; active mais indisponible → interrupteur actif (on peut l'éteindre) et note
  « En attente » ; non-propriétaire → tout inactif et note ; erreur de l'action → message d'erreur, état d'avant.
- [ ] Run: `npx vitest run tests/automation-center-ui.test.tsx` — Expected: FAIL. Implémenter, relancer : PASS.
- [ ] Commit : « Paramètres › Automatisations : avertissement à accepter, retrait en un clic ».

### Task 4: Raccords

**Files:**
- Modify: `app/(app)/dashboard/automatisations/page.tsx` (section « Réponses et relances » retirée),
  `app/(app)/dashboard/actions.ts` (`saveAutomationsAction` retirée), `components/app/settings-index.ts`,
  `components/app/navigation.ts`, `app/(app)/dashboard/parametres/page.tsx`, `app/(app)/dashboard/activite/page.tsx`,
  `app/(app)/dashboard/demandes/page.tsx`, `lib/support/articles.ts`, `e2e/parcours.spec.ts`
- Delete: `app/(app)/dashboard/automatisations/settings-form.tsx`
- Test: `tests/settings-index.test.ts`, `tests/help-articles.test.ts`

**Interfaces:**
- Consumes: Tasks 1 à 3.

- [ ] Tests d'abord : « automatique », « relance automatique » et « sans relecture » trouvent d'abord Automatisations ;
  l'entrée existe et sa page porte son titre ; un article d'aide mène à `/dashboard/parametres/automatisations` et
  l'article des relances aussi.
- [ ] Run: `npx tsx --test tests/settings-index.test.ts tests/help-articles.test.ts` — Expected: FAIL. Raccorder,
  relancer : PASS.
- [ ] e2e : compte neuf → Paramètres › Automatisations depuis l'accueil des réglages ; la première réponse est fermée
  avec sa raison (pas d'envoi d'e-mails dans les tests) ; éteindre puis rallumer le brouillon ; le Journal montre
  « Brouillon à chaque demande désactivé » ; Connexions n'a plus « Réponses et relances » ; liste des réglages complétée.
- [ ] Commit : « Automatisations raccordées : Connexions, réglages, Journal, Demandes et aide ».

### Task 5: Vérifier et livrer

- [ ] `npx tsc --noEmit -p .`, `npm test`, `npx vitest run`, e2e sur construction de production.
- [ ] Captures 1366 et 390 px : page Automatisations, fenêtre ouverte, Connexions, Journal, Demandes.
- [ ] Relecture finale (auto-relecture), ROADMAP, vision produit, commit, push, Mac.
