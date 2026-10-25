---
name: aumatly-produit
description: Contexte produit d'Aumatly (clients, promesse, fonctions, contraintes légales et Google). À lire avant toute décision ou tout texte destiné aux prestataires.
---

# Aumatly en bref

- **Clients** : prestataires de mariage présents sur Mariages.net (photographes, vidéastes, lieux, traiteurs, DJ, fleuristes, wedding planners), souvent seuls, débordés en saison, peu techniques.
- **Promesse** : répondre à chaque demande en deux minutes, ne plus perdre de contrat faute de relance, garder la main sur tout.
- **Fonctions** : liaison Google en un clic (relève Gmail des demandes Mariages.net, réponses envoyées depuis l'adresse du prestataire, option dans l'agenda, tableur, journal), brouillons préparés par l'IA d'après son profil, devis Word remplis avec son catalogue (montants calculés par le code), relances, application Android qui affiche le nom du couple quand il appelle, notifications Telegram et Discord, rapports hebdomadaires, export CSV.
- **Modèle** : gratuit pendant le lancement, puis forfaits (voir `lib/plans.ts`).

# Contraintes non négociables

- **Mariages.net** : Aumatly ne se connecte jamais au compte Mariages.net et n'automatise pas le site ; il travaille à partir des e-mails reçus. Aumatly n'est ni affilié ni approuvé par Mariages.net.
- **Google** : autorisations au plus juste ; données Gmail utilisées uniquement pour les fonctions visibles du prestataire (règles « Limited Use ») ; jamais pour entraîner une IA ; la politique de confidentialité décrit exactement chaque usage.
- **RGPD** : Aumatly est sous-traitant des données des couples ; minimisation, suppression sur demande, aucune donnée personnelle dans les journaux ni dans les échanges entre agents.
- **Confiance** : rien ne part sans l'accord du prestataire, sauf les automatismes qu'il a activés lui-même.

# Où lire

`README.md`, `DEVELOPPEMENT.md`, `docs/MISE-EN-PRODUCTION.md`, `docs/LIAISON-GOOGLE.md`, `docs/IDENTIFICATION-APPELS.md`, `docs/EXPERIENCE-CLIENT.md`.
