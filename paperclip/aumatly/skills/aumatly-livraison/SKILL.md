---
name: aumatly-livraison
description: Définition de « terminé », niveaux de risque, revues obligatoires, fusion, mise en production et retour arrière pour Aumatly.
---

# Terminé veut dire

1. Le besoin de la tâche est couvert, avec un test automatique qui le prouve.
2. `npm test`, `npm run typecheck`, `npm run build` et l'intégration continue sont verts.
3. QA & recette a validé avec preuves (sorties de tests, captures aux trois largeurs si l'écran change).
4. Les revues exigées par le niveau de risque sont faites.
5. La documentation concernée est à jour (`README.md`, `DEVELOPPEMENT.md`, `docs/`).

# Niveaux de risque

| Niveau | Exemples | Revues | Qui fusionne |
| --- | --- | --- | --- |
| Faible | texte, style, documentation, test ajouté | QA | Directrice technique |
| Moyen | nouvelle fonction, nouvelle page, changement d'IA | QA + Sécurité & conformité | Directrice technique |
| Élevé | comptes et connexion, autorisations ou données Google, données personnelles, suppression, paiement, prix, textes juridiques, migration de la base de production | QA + Sécurité & conformité + **accord du fondateur** | Directrice technique après accord |

# Mise en production

La branche principale est déployée automatiquement par l'hébergeur une fois reliée. Après chaque mise en production : vérifier les signaux (erreurs, relèves Google) dans l'heure. En cas de problème : annuler la fusion (`git revert`), redéployer, puis corriger calmement sur une nouvelle branche.

# Interdits

- Fusionner avec une vérification rouge ou sans revue.
- Forcer l'historique (`git push --force`) sur une branche partagée.
- Modifier directement la base de production ou ses secrets : demander au fondateur.
