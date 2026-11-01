---
name: aumatly-code
description: Travailler dans le dépôt Aumatly (installation, commandes, conventions, branches, demandes de fusion, migrations). À suivre pour toute modification de code.
---

# Mise en route

```bash
npm install
npm test                # tests serveur, interface et connecteur
npm run test:ui         # composants d'interface
npm run typecheck
npm run e2e             # parcours de bout en bout sur la version de production (ordinateur 1366 px, téléphone 390 px)
npm run build
```

Sans `POSTGRES_URL`, l'application et les tests utilisent une base PGlite locale (`./.data`), sans installation. `npm run demarrer` lance tout comme sur le Mac du fondateur (moteur PostgreSQL d'Aumatly, migrations, application sur http://localhost:3000) : à réserver aux vérifications complètes. Compte de démonstration : `SEED_DEMO=1 npm run db:seed` crée `demo@aumatly.fr` (données fictives, jamais présentées comme réelles).

# Branches et demandes de fusion

- La version réelle est `plan-de-controle`. Une branche par tâche : `agents/<identifiant-de-la-tâche>-<sujet-court>` à partir de `plan-de-controle`.
- Messages de commit en français, à l'impératif, qui disent pourquoi.
- Pousse la branche, puis `gh pr create --base plan-de-controle` (titre clair, description : ce qui change, comment c'est testé, captures si l'écran change). Sans `gh`, colle le lien de la branche dans la tâche.
- Ne pousse jamais directement sur `plan-de-controle` ni sur `main`, et ne réécris jamais l'historique d'une branche partagée.

# Conventions (détail dans `CLAUDE.md`)

- Avant de coder : plan en cinq lignes au plus dans la tâche. Une tranche = migration + service + interface ou point d'entrée + tests.
- TypeScript strict, composants serveur par défaut, actions serveur pour les formulaires, zod pour valider toute entrée.
- Toute table d'un prestataire porte `team_id` et chaque requête filtre dessus. Seule exception : l'espace fondateur (`lib/admin/service.ts`), en lecture.
- Migrations : fichier SQL versionné par `npm run db:generate` après modification de `lib/db/schema.ts` (jamais de push automatique), avec le bloc qui retire les droits des rôles `anon` et `authenticated` (voir `0024_retours_et_erreurs.sql`). Teste-la sur une base vide et sur une base déjà migrée (`tests/upgrade.server.ts`).
- Toute action automatique porte une clé d'idempotence ; tout appel IA passe par `runAgent`.
- Interface : charte sombre (variables de `app/globals.css`, aucune couleur écrite en dur), une seule action évidente par écran, états vides explicites, vrais logos des services, aucune mention de la technique. Vérifiée à 1366 px et à 390 px sans débordement horizontal.
- Jamais de secret dans le dépôt, les tâches ou les journaux ; jamais de lecture de `.env`.

# Android

`android/` (Kotlin). Tests unitaires et scénario émulateur sur GitHub à chaque modification (`.github/workflows/android.yml`) ; `npm run android:apk` publie l'application validée (refuse une version dont le scénario n'est pas entièrement « OK »). Côté serveur : `lib/calls/`, `app/api/appels/`, `docs/IDENTIFICATION-APPELS.md`.
