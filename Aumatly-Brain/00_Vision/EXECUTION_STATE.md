# EXECUTION STATE — Aumatly

> Archive d'octobre 2026, dépassée (la refonte du 8 novembre a retiré `app/refonte-v3.css` et la barre latérale en cinq
> groupes). Références actuelles : `docs/VISION-PRODUIT.md` (vision, cartographie, décisions) et `docs/ROADMAP.md`
> (avancement).

## 0. Règles de travail
- Lire ce fichier avant toute action.
- Respecter `Aumatly-Brain/01_Architecture/Design_System.md` (Dark Tactile Chromatic v2) et `Aumatly-Brain/01_Architecture/UI_Design_System.md`.
- Mettre à jour ce fichier après chaque changement (Done / In Progress / Todo / Santé).

## 1. Plan en 5 phases

### Phase 1 — Fondations & Design System v3
- Tokens CSS, `app/refonte-v3.css`, import global.
- Grille `.refonte-app`, surfaces L0/L1, typographie.

### Phase 2 — Navigation & Accueil V3 (terminée)
- Sidebar officielle en 5 groupes (Pilotage, Relation couple, Production, Business, Compte).
- Layout dashboard enveloppé dans `.refonte-app`.
- Page d'accueil cockpit : top bar, 4 KPIs avec halos, 4 dossiers tactiles v3, pipeline Kanban, À faire maintenant, brouillon IA.

### Phase 3 — Cœur métier : Pipeline Kanban interactif & Fiche Couple
- Kanban drag & drop, statuts, relances, fiche couple complète.

### Phase 4 — Production : Devis & tarifs, Contrats & paiements, Fichiers & Drive
- Flux devis/contrats/paiements, sync Drive réelle, actions fichier.

### Phase 5 — Relation couple, Business, Compte & polish
- Boîte triée, modèles, rapports, activité IA, profil/IA, connexions, équipe/abonnement, accessibilité/perf.

## 2. Done
- (précédent) Correction TactileDialog, sync Drive réelle, empty state Connecter Google Drive, tests/build verts.
- Création de `app/refonte-v3.css` avec les classes exactes du prototype.
- Import de `app/refonte-v3.css` dans `app/layout.tsx`.
- Remplacement intégral de `components/app/sidebar.tsx` par la sidebar officielle en 5 groupes.
- Remplacement de `app/(app)/dashboard/layout.tsx` par l'enveloppe `.refonte-app`.
- LOT 1 validé à 100 % : SYS-001 (dev-clean.ps1 + predev), SYS-002 (dashboard/error.tsx tactile), SYS-003 (dashboard/loading.tsx skeleton), SYS-004 (lib/workers/background-daemon.ts + instrumentation.ts), MAIL-001 (lib/mailbox/blacklist.ts + intégration triage). Tests : `npm run test` 212 + 6 + 41 verts ; `npm run typecheck` OK ; `npm run build` OK.
- Remplacement de `app/(app)/dashboard/page.tsx` par le cockpit V3 complet.
- Mise à jour du test obsolète `tests/shell-action-hub.test.tsx` pour la nouvelle API de la sidebar.
- Phase 1 (mandat maître) : purge DB exécutée (0 faux lead restant, base saine) ; shell plein écran avec header 56px et micro-grille 8px ; grilles KPI 4 colonnes et cockpit 68/32 ; validation typecheck/test/build OK ; `/dashboard` HTTP 200.
- `app/(app)/dashboard/page.tsx` converti en Server Component avec KPIs, dossiers, pipeline, tâches et brouillon IA réels via Drizzle.
- Création des pages réelles : `/dashboard/couples`, `/dashboard/contrats`, `/dashboard/connexions`.
- Audit Drizzle effectué (`lib/db/schema.ts`) : `leads`, `leadMessages`, `quotes`, `destinations`, `users`, `teams`.

## 3. In Progress
- Aucune (phase chirurgicale terminée côté rendu et pages critiques).

## 4. Todo
- Phase 3 avancée : drag & drop Kanban interactif, statuts inline, relances.
- Phase 4 avancée : génération PDF de devis, paiements/acomptes.
- Phase 5 : polish, accessibilité, performance.

## 5. Santé projet
- `npx tsc --noEmit` : OK (exit 0).
- `npx vitest run` : 7 fichiers / 42 tests verts.
- `npm run build` : OK (build Next.js réussi, warning Temporal non bloquant).
- URL locale : http://localhost:3001 (serveur dev prêt en 2.1 s).
- Pages réelles créées : `/dashboard`, `/dashboard/couples`, `/dashboard/contrats`, `/dashboard/connexions` (+ pages existantes demandes, agenda, tarifs, emails, modeles, rapports, activite, profil, abonnement, fichiers).
## 6. Mission de sauvetage & fonctionnalités réelles (26/10/2026)

## 7. Phase 3 « Cœur Métier » (26/10/2026)
### Livrables
- `lib/agenda-conflicts.ts` : `detectDateConflicts`, messages de conflit.
- `lib/google/connection.ts` + `lib/mailbox/gmail-api.ts` : support envoi Gmail.
- `app/(app)/dashboard/actions.ts` : `updateLeadStatus(leadId, newStatus)` et `sendReplyToLead(leadId, replyText)`.
- `app/(app)/dashboard/couples/[id]/page.tsx` : fiche couple centralisée.
- `components/app/lead-kanban.tsx` : Kanban interactif (sans rechargement complet).
- `components/app/send-reply-dialog.tsx` : dialog « Relire & envoyer » avec envoi Gmail réel.
- `/dashboard/demandes` et `/dashboard` : Kanban branché ; `/dashboard/agenda` : dates en conflit surlignées en orange.
- `/dashboard` : tâches incluent les conflits de date ; brouillon IA envoyable via Gmail.

### Validation
- `npx tsc --noEmit` : OK (exit 0).
- `npx vitest run` : 7 fichiers / 42 tests verts.
- `npm run build` : OK (build Next.js réussi, 23 pages statiques, routes dynamiques dont `/dashboard/couples/[id]`).
- Smoke tests manuels à effectuer sur `/dashboard`, `/dashboard/demandes`, `/dashboard/couples/[id]`, et « Relire & envoyer ».
### Chantier 1 — Processus & port unique
- Processus Node zombies tués (ports 3000/3001) ; serveur dev unique relancé sur http://localhost:3000.
- `/dashboard/agenda` rendu défensif (try/catch) + requête Drizzle protégée.

### Chantier 2 — Moteur de tri e-mails
- `lib/mailbox/triage.ts` : détection renforcée (expéditeurs clés + mots-clés mariage) avant publicité.
- Script `scripts/rescan-emails.ts` créé et exécuté : 97 e-mails relus, 10 demandes extraites, 0 erreur.

### Chantier 3 — Unification token Google
- `lib/google/connection.ts` réutilise un token Google existant pour tous les services.
- `/api/drive/sync` renvoie `needsScopeUpdate` au lieu d’une erreur rouge ; bouton « Mettre à jour les accès Google » ajouté dans `FilesPage`.

### Chantier 4 — Import Excel / CSV
- Dépendance `xlsx` installée.
- Bouton « 📄 Importer Excel / CSV » + drag & drop sur `/dashboard/couples` via `CouplesImport` et action serveur `importCouples`.

### Chantier 5 — Responsive
- Media queries ajoutées dans `app/refonte-v3.css` et `app/(app)/dashboard/dashboard.module.css` (sidebar mobile, KPIs 2→1 colonnes, grilles adaptatives, overflow-x masqué).

### Santé
- `npx tsc --noEmit` : OK (exit 0).
- `npx vitest run` : 7 fichiers / 42 tests verts.
- Serveur dev : http://localhost:3000.

## 8. Phase 4 « Production & Business » (26/10/2026)
### Livrables
- `lib/db/schema.ts` : statut des devis (`BROUILLON`, `ENVOYÉ`, `VU`, `SIGNÉ`) + acompte reçu sur les demandes.
- Migration `0019_phase4_business.sql` : colonnes `quotes.status`, `leads.deposit_received`.
- `lib/quotes/pdf.ts` + route `/api/quotes/[id]/pdf` : génération PDF imprimable (aperçu/téléchargement).
- `app/(app)/dashboard/demandes/[id]/quote-form.tsx` : boutons Aperçu, Télécharger PDF, Joindre au brouillon d'e-mail.
- `app/(app)/dashboard/contrats` : tableau financier (montant, acompte 30 %, reçu, solde, échéance J-15, badges), modale Nouveau contrat.
- `lib/google/drive.ts` : dossiers par couple `Nom - Date` avec sous-dossiers `01_Devis_Contrats`, `02_Pieces_Jointes_Emails`, `03_Livrables`.
- `app/(app)/dashboard/rapports` : entonnoir de conversion, délai moyen, CA prévisionnel vs signé.
- `app/(app)/dashboard/activite` : journal IA (e-mails classés, brouillons, conflits de dates).
### Validation
- `npx tsc --noEmit` : OK (exit 0).
- `npx vitest run` : 7 fichiers / 42 tests verts.
- `npm run test` : 212 + 6 + 41 tests verts.
- `npm run build` : OK.
### Santé
- Migrations locales réinitialisées après conflit PGlite ; journal ordonné.
## 9. Matrice des 1 000 Points de Contrôle (Grand Livre)

Registres modulaires dans `Aumatly-Brain/05_Master_Backlog/` :

| Registre | Fichier | Statut |
|---|---|---|
| 01_SYS | `01_SYS_100.md` | 6 cochés / 100 |
| 02_DATA | `02_DATA_100.md` | 1 coché / 100 |
| 03_AUTH | `03_AUTH_100.md` | En attente |
| 04_MAIL | `04_MAIL_100.md` | 1 coché / 100 |
| 05_IA | `05_IA_100.md` | En attente |
| 06_UI | `06_UI_100.md` | 1 coché / 100 |
| 07_UX | `07_UX_100.md` | En attente |
| 08_BIZ | `08_BIZ_100.md` | En attente |
| 09_DRIVE | `09_DRIVE_100.md` | En attente |
| 10_QA | `10_QA_100.md` | En attente |

Voir `MASTER_TICKETS.md` pour le détail historique des tickets déjà validés.

## 10. Refonte totale V3 (audit 9 captures) — 26/10/2026
### Livrables
- Purge physique de la base locale : faux leads Supabase/Devin/n8n/Zalando/Wispr/OpenRouter/Anything supprimés ; blacklist étendue.
- Shell plein écran : suppression du cadre 1280px, sidebar 250px, fond #050505 avec micro-grille 8px, main fluide.
- Connexion Google unifiée en 1 clic : suppression des checkboxes, tous les scopes (Gmail, Drive, Calendar, Sheets, Docs) dans le formulaire.
- `/dashboard/fichiers` : encart de reconnexion Google Drive supprimé.
- `/dashboard/agenda` : bouton « Connecter Google Agenda » remplacé par le statut de synchronisation.
- `/dashboard/emails` : lignes cliquables ouvrant un tiroir tactile avec corps du message et requalification (demande/couple/administratif/publicité).
- `/dashboard` : KPIs renommés (Taux de conversion, CA signé saison en cours), dossiers déportés en bas.
### Validation
- `npm run typecheck` : OK (exit 0).
- `npm run test` : 212 + 6 + 41 verts.
- `npx vitest run` : 7 fichiers / 42 tests verts.
- `npm run build` : OK.

