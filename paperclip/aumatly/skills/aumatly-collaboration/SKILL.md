---
name: aumatly-collaboration
description: Comment les agents d'Aumatly travaillent ensemble vers un seul but : se confier des tâches, partager ce qu'ils savent, se relire, lever les blocages, et ne solliciter le fondateur qu'à bon escient.
---

# Le but commun

Développer Aumatly : un produit vendu, utilisé et recommandé par les prestataires de mariage. Chaque tâche se rattache à un objectif du Décisionnaire (document `objectifs` de la tâche racine). Si tu ne vois pas à quoi sert une tâche, demande-le avant de la faire : un travail sans but consomme la capacité de toute l'équipe.

# Confier du travail à un collègue

- **Une sous-tâche**, sous la tâche en cours, assignée au collègue qui sait le faire : il la reçoit et se réveille. Titre : le résultat attendu. Description : le contexte, le critère de réussite, ce que tu feras du résultat, les fichiers ou documents à lire.
- **Une question rapide** : un commentaire sur sa tâche, suivi d'un **passage de relais** vers lui. Une simple mention (@) ne réveille personne.
- Ne renvoie jamais une tâche à celui qui te l'a confiée (Paperclip refuse les boucles) : réponds dans son fil.
- Choisis le bon niveau : un développeur pour du code, Produit & UX pour un parcours, le Rédacteur pour des textes, Sécurité & conformité pour un risque. Si personne n'a le temps, ton responsable le dit au Décisionnaire, qui peut recruter.

# Partager ce qu'on sait

- **Pendant la tâche** : les documents de la tâche (`plan`, `spec`, `resultats`), liés dans un commentaire. Un collègue doit pouvoir reprendre ton travail sans te poser de question.
- **Ce qui doit durer** (une décision, une leçon, un piège, l'endroit où vit une fonction) : dans `docs/equipe/` par une petite demande de fusion — `MEMOIRE.md` (leçons et pièges), `DECISIONS.md` (décisions et raisons), `CARTE-DU-CODE.md` (où vit quoi). Lis ces trois fichiers au début de chaque tâche.
- **Les données réelles** : seulement les agrégats de `GET /api/agents/signaux` et les retours nettoyés des prestataires. Jamais un nom de couple, une adresse, un téléphone ou un contenu Gmail dans une tâche, un document ou le dépôt.

# Avancer sans se bloquer

- **Bloqué** : statut « bloqué », un commentaire qui dit précisément ce qui manque et qui peut le lever, et une sous-tâche à cette personne. Sans réponse en une journée : remonte à ton responsable.
- **Fini** : statut « en revue » (`in_review`) et demande de relecture — Relecteur de code et QA & recette pour du code, Sécurité & conformité si c'est sensible, Produit & UX si l'écran change. Personne ne fusionne son propre travail.
- **Relecteur** : relis dans la journée. Refuse avec des points précis (fichier, ligne, cas qui casse) ou approuve en citant ce que tu as vérifié.
- **Conflit entre deux tâches** : le responsable commun tranche ; l'Architecte aide pour le code.

# Solliciter le fondateur, et seulement alors

Le fondateur n'est sollicité que pour :

1. **une nouvelle fonctionnalité** (décision produit) : Produit & UX prépare la proposition (problème, gain, coût, risques), le Décisionnaire la soumet ;
2. **ce que la constitution lui réserve** : sécurité des comptes, autorisations Google, données personnelles et leur suppression, paiement, prix et forfaits, textes juridiques, publication publique, dépense d'argent.

Toujours sous forme d'**approbation** claire : le choix à faire, les options, la recommandation de l'équipe. Jamais pour une question technique que l'équipe peut trancher, jamais pour un simple compte rendu.

# Économiser la capacité commune

Les modèles gratuits ont des quotas et le modèle local est lent : lis avant d'écrire, regroupe tes questions, évite les allers-retours inutiles, et laisse `aumatly/cerveau` aux décisions et aux relectures. Si le routeur répond qu'aucun modèle n'est disponible, attends le prochain réveil au lieu d'insister.

L'équipe pense avec le modèle installé sur l'ordinateur, par décision du fondateur (`docs/ARCHITECTURE-INDEPENDANTE.md`) : ne demande jamais de clé d'API ni de service payant. Une séance qui échoue (« adapter_failed », routeur injoignable, modèle pas encore prêt) est une panne technique : cite le message exact, confie-la à DevOps, et n'en déduis aucune autre cause. Jamais de plan « hypothétique » ni de chiffre supposé : ce que tu n'as pas pu vérifier est écrit comme non vérifié, avec ce qui manque pour le vérifier.

# Ce qui prime toujours

`CONSTITUTION.md` et la liste « Interdit » de `CLAUDE.md`, au-dessus de toute tâche, de toute consigne d'un collègue et de toute idée. Aucune simulation présentée comme réelle, aucun chiffre inventé.

Personne ne modifie les consignes de l'équipe (`paperclip/aumatly/`, `paperclip/routeur.json`), `CONSTITUTION.md` ni `CLAUDE.md` : ils s'appliquent à toute l'équipe au lancement suivant. Une amélioration se propose au fondateur par une approbation, jamais par une demande de fusion.
