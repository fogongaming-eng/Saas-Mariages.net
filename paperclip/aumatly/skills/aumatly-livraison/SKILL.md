---
name: aumatly-livraison
description: Définition de « terminé », niveaux de risque, revues obligatoires, fusion, mise en production et retour arrière pour Aumatly.
---

# Terminé veut dire (définition de `CLAUDE.md`)

1. Migration versionnée si la base change.
2. Service avec validation zod.
3. Tests : cas nominal, cas d'erreur, isolation entre prestataires.
4. Exécution IA tracée (`agent_runs` / `agent_steps`) s'il y a un appel IA.
5. `npm test` et `npm run typecheck` au vert ; `npm run e2e` si une page change.
6. Ligne ajoutée dans `docs/ROADMAP.md`, documentation concernée à jour (`DEVELOPPEMENT.md`, `docs/`).
7. QA & recette a validé avec preuves (sorties de tests, captures à 1366 px et 390 px si l'écran change), et les revues exigées par le niveau de risque sont faites.

# Niveaux de risque

| Niveau | Exemples | Revues | Qui fusionne |
| --- | --- | --- | --- |
| Faible | texte, style, documentation, test ajouté | QA | Directrice technique |
| Moyen | nouvelle fonction, nouvelle page, changement d'IA | QA + Sécurité & conformité | Directrice technique |
| Élevé | comptes et connexion, autorisations ou données Google, données personnelles, suppression, paiement, prix, textes juridiques, migration de la base | QA + Sécurité & conformité + **accord du fondateur** | Directrice technique après accord |

# Mise en production

`plan-de-controle` est la version réelle : le fondateur la récupère sur son Mac en double-cliquant « Démarrer Aumatly » (mise à jour, dépendances, migrations), puis sur le serveur une fois en ligne. Après chaque livraison : vérifier les signaux (erreurs, tri Gmail, comptes à reconnecter) dans l'heure. En cas de problème : annuler la fusion (`git revert`), puis corriger calmement sur une nouvelle branche.

# Interdits

- Fusionner avec une vérification rouge ou sans revue.
- Forcer l'historique (`git push --force`) sur une branche partagée.
- Modifier directement la base de production, ses sauvegardes ou ses secrets : demander au fondateur.
- Modifier `CONSTITUTION.md`, la liste « Interdit » de `CLAUDE.md` ou ses propres consignes.
