---
name: aumatly-produit
description: Contexte produit d'Aumatly (clients, promesse, fonctions, contraintes légales et Google). À lire avant toute décision ou tout texte destiné aux prestataires.
---

# Aumatly en bref

- **Clients** : prestataires de mariage présents sur Mariages.net (photographes, vidéastes, lieux, traiteurs, DJ, fleuristes, wedding planners), souvent seuls, débordés en saison, peu techniques.
- **Promesse** : répondre à chaque demande en deux minutes, ne plus perdre de contrat faute de relance, garder la main sur tout.
- **Fonctions** :
  - liaison Google en un écran (Agenda, Drive, Docs, Sheets ; Gmail seulement si le prestataire coche la case) ;
  - tri Gmail compte par compte : demandes Mariages.net, couples suivis, administratif, publicité, rangés par libellés (le tri n'envoie, n'archive ni ne supprime rien) ;
  - brouillons de réponse préparés par l'IA d'après son profil, relus par le prestataire ; la réponse part par la messagerie d'Aumatly ou s'ouvre toute prête dans la sienne, jamais depuis sa boîte Gmail ;
  - devis Word remplis avec son catalogue (montants calculés par le code, jamais par l'IA), contrats et acompte ;
  - relances, agenda (conflits de dates), fichiers Drive, documents, tableur, couples (import CSV/Excel), rapports, export CSV ;
  - notifications Telegram, Discord, téléphone (ntfy) ;
  - robot Mariages.net : n'agit qu'après validation, dans la session du prestataire, sur son ordinateur, un envoi à la fois, et s'arrête devant toute vérification humaine.
- **Modèle** : gratuit pendant le lancement, puis forfaits (`lib/plans.ts`, modifiables par le fondateur seulement).

# Contraintes non négociables

- **`CONSTITUTION.md` et la liste « Interdit » de `CLAUDE.md`** : elles priment sur toute idée, même excellente.
- **Mariages.net** : jamais de contournement de la protection anti-robot, jamais de mot de passe Mariages.net demandé ou stocké, jamais d'envoi sans validation explicite. Aumatly n'est ni affilié ni approuvé par Mariages.net.
- **Google** : autorisations au plus juste ; Gmail lu seulement après la case cochée ; données Gmail utilisées uniquement pour les fonctions visibles du prestataire (règles « Limited Use ») ; jamais pour entraîner une IA ; la politique de confidentialité décrit exactement chaque usage.
- **IA** : tout appel passe par `runAgent` (`lib/control/runner.ts`), tracé et plafonné ; sortie validée par zod puis par les garde-fous.
- **RGPD** : Aumatly est sous-traitant des données des couples ; minimisation, suppression sur demande, aucune donnée personnelle dans les journaux ni dans les échanges entre agents.
- **Confiance** : rien ne part sans l'accord du prestataire, sauf les automatismes qu'il a activés lui-même.

# Où lire

`CONSTITUTION.md`, `CLAUDE.md`, `DEVELOPPEMENT.md` (où modifier quoi), `docs/ROADMAP.md` (où on en est), `docs/LIAISON-GOOGLE.md`, `docs/EXPERIENCE-CLIENT.md`, `docs/ARCHITECTURE-IA.md`, `docs/FONCTION-DEVIS.md`, `docs/infra/moteur-postgres.md`.
