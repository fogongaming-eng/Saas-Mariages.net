---
title: Structure du depot Aumatly
version: 1.0
owner: fondateur
scope: global
---

# Structure du depot Aumatly

## 1. Vue d ensemble

Monorepo Next.js 15 (App Router) + Temporal + autonomous engine (LangGraph) + Obsidian vault.
Alias de chemin : `@/*` pointe vers la racine.

## 2. Racine

| Dossier / fichier | Role |
|---|---|
| app/ | Routes Next.js (App Router) |
| components/ | Composants React (ui primitives, app feature, marketing) |
| lib/ | Logique metier par domaine |
| temporal/ | Workflows et activities Temporal |
| autonomous-engine/ | Pipeline UX autonome (types, obsidian, llm, graph, activities, run) |
| Aumatly-Brain/ | Vault Obsidian (memoire long terme) |
| scripts/ | Scripts d execution et de declenchement |
| tests/ | Tests unitaires Vitest/Jest |
| tests-temporal/ | Tests des workflows Temporal |
| e2e/ | Tests Playwright |
| evals/ | Evaluations |
| docs/ | Documentation |
| connector/ | Connecteurs sans dependance (Discord, Telegram, webhook, Google) |
| _inputs/ | Fichiers sources (chartes PDF, structure HTML) |
| .github/ | CI (workflows/tests.yml) |
| .obsidian/ | Config Obsidian |

## 3. app/ (Next.js App Router)

Groupes de routes :

- `(app)/` : espace authentifie (dashboard). Pages : dashboard, abonnement, activite, agenda, automatisations, bibliotheque, compte, demandes, documents, documents-drive, drive, emails, equipe, export, fichiers, fondateur, librairie, modeles, notifications, profil, rapports, tableur, taches, tarifs.
- `(auth)/` : authentification (connexion, inscription, mot de passe oublie, nouveau mot de passe).
- `(marketing)/` : site public (accueil, tarifs, contact, cgv, confidentialite, mentions-legales).
- `api/` : routes HTTP (auth, cron, discord, export, google, inbound, quotes, stripe, team, telegram, user).

Fichiers racine app : layout.tsx, globals.css, error.tsx, global-error.tsx, not-found.tsx, robots.ts, sitemap.ts.

## 4. components/

- `ui/` : primitives shadcn/ui (avatar, badge, button, card, dropdown-menu, empty-state, input, integrations, label, radio-group, select, switch, textarea).
- `app/` : composants metier (sidebar, page-header, bibliotheque, calendar-event-controls, document-library, drive-hub, drive-library, fichier-document-editor, fichier-spreadsheet-editor, file-explorer, google-*, help-menu, lead-status, mail-detail-drawer, paperclip-task-form, refresh-scan-button, setup-guide, spreadsheet-editor, work-task-controls).
- `marketing/` : contact-form.
- Racine : brand.tsx, brand-icon.tsx, pricing-table.tsx, submit-button.tsx.

## 5. lib/

Modules par domaine : ai (provider, ollama, vllm, anthropic, knowledge, triage-llm, draft, report), auth (better-auth, session, workspace, middleware, default-templates), calendar, connector, control (runner, store, guardrails, document-agent, draft-agent), db (drizzle, schema, queries, migrations, migrate, seed), export, google, http, integrations, leads, mailbox, mariages, messaging, paperclip, payments, quotes, reports, tasks, workflows.

## 6. temporal/

activities.ts, autonomous-activities.ts, autonomous-workflow.ts, connection.ts, lead-logic.ts, lead-workflow.ts, shared.ts, ux-improvement-workflow.ts, worker.ts, workflows.ts.

## 7. autonomous-engine/

types.ts, obsidian.ts, llm.ts, graph.ts, activities.ts, run.ts, index.ts.

## 8. Aumatly-Brain/ (vault Obsidian)

- 00_Vision/ : UX_Principles.md, User_Personas.md.
- 01_Architecture/ : Tech_Stack.md, UI_Design_System.md, Design_System.md.
- 02_Reflections/ : notes de reflexion.
- 03_Specs_Ready_For_Cline/ : specs generees pour Cline.
- 04_Archive/, 04_Changelog_Autonomous/.

## 9. Conventions

- Server actions : fichier `actions.ts` co-localise avec la page.
- Primitives UI dans `components/ui/`; composants metier dans `components/app/`.
- Tests dans `tests/` (unitaires) et `tests-temporal/` (workflows).
- Migrations SQL versionnees dans `lib/db/migrations/`.
- Specs autonomes consommees depuis `Aumatly-Brain/03_Specs_Ready_For_Cline/`.
- Nouveaux inputs (chartes, structure) dans `_inputs/`.

## 10. Structure HTML / JSX

- Layouts racine : `app/layout.tsx`, `app/(app)/layout.tsx`, `app/(auth)/layout.tsx`, `app/(marketing)/layout.tsx`.
- Styles globaux : `app/globals.css`.
- Primitives : `components/ui/*`.
- Composants metier : `components/app/*`.
- Marketing : `components/marketing/*`.
