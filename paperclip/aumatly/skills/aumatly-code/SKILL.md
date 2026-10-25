---
name: aumatly-code
description: Travailler dans le dépôt Aumatly (installation, commandes, conventions, branches, demandes de fusion, migrations). À suivre pour toute modification de code.
---

# Mise en route

```bash
npm install
npm run demarrer        # secrets locaux, migrations, compte démo, application sur http://localhost:3000
npm test                # tests serveur et notifications
npm run typecheck
npm run build
```

Base locale PGlite dans `./.data` (aucune installation). Compte démo : bouton « Essayer sans compte ».

# Branches et demandes de fusion

- Une branche par tâche : `agents/<identifiant-de-la-tâche>-<sujet-court>` à partir de la branche de travail du projet.
- Messages de commit en français, à l'impératif, qui disent pourquoi.
- Pousse la branche, puis `gh pr create` (titre clair, description : ce qui change, comment c'est testé, captures si l'écran change). Sans `gh`, colle le lien de la branche dans la tâche.
- Vérifie l'intégration continue : `gh pr checks` doit être vert avant toute demande de revue.

# Conventions

- TypeScript strict, composants serveur par défaut, actions serveur pour les formulaires, zod pour valider toute entrée.
- Chaque requête de données filtre par espace (`teamId`).
- Textes visibles en français ; aucune mention de la technique (test `tests/marque.test.ts`).
- Les mises en page à deux colonnes utilisent `minmax(0, 1fr)` ; les composants dans une carte s'adaptent à sa largeur (`@container`).
- Migrations : `npm run db:generate` après modification de `lib/db/schema.ts`, `ENABLE ROW LEVEL SECURITY` sur chaque nouvelle table ; `npm run db:migrate` refuse une base venant d'une autre version du code.
- Jamais de secret dans le dépôt, les tâches ou les journaux.

# Android

`android/` (Kotlin). Tests unitaires et scénario émulateur sur GitHub à chaque modification ; `npm run android:apk` publie l'application validée.
