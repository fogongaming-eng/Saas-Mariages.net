# Consignes pour les agents qui travaillent dans ce dépôt

Ce fichier est lu automatiquement par les agents de code (OpenCode, Codex et les autres). Il ne remplace rien : il
dit où sont les règles.

1. **`CONSTITUTION.md`** : règles dures, au-dessus de tout. Elles ne se modifient que par le fondateur.
2. **`CLAUDE.md`** : règles de construction, liste « Interdit », charte graphique, définition de « terminé ». Elles
   valent pour tous les agents, quel que soit le modèle qui les fait tourner.
3. **`docs/equipe/`** : mémoire commune de l'équipe (leçons, décisions, carte du code). À lire au début de chaque
   tâche, à compléter par une demande de fusion quand on apprend quelque chose qui doit durer.
4. **`docs/ROADMAP.md`** et **`docs/VISION-PRODUIT.md`** : où en est le produit, ce que le fondateur a décidé ;
   **`docs/ARCHITECTURE-INDEPENDANTE.md`** : aucune dépendance à un quota commercial, choix techniques et étapes.
5. **`paperclip/aumatly/`** (consignes, compétences et réglages de l'équipe) et **`paperclip/routeur.json`** : « Démarrer
   Aumatly » les applique à l'équipe à chaque lancement. Aucun agent ne les modifie : un changement se propose au
   fondateur par une approbation (un agent ne modifie jamais ses propres consignes).

Le travail se fait sur une branche `agents/…` partie de `plan-de-controle`, avec des tests, puis une relecture par
un autre agent avant toute fusion. Aucune simulation présentée comme réelle, aucun chiffre inventé, aucune donnée
de couple ni contenu Gmail hors de l'application.
