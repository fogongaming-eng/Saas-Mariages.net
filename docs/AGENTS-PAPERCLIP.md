# Équipe d'agents Aumatly (Paperclip)

Aumatly est accompagné d'une équipe d'agents IA qui écoute les prestataires, décide, développe, teste et livre. Elle tourne dans **Paperclip** (orchestrateur d'agents open source) sur le Mac du fondateur, avec l'abonnement Claude déjà connecté sur ce Mac.

## Ce qui est en place

Société **Aumatly** dans Paperclip (http://localhost:3100, tâches préfixées `AUM`), importée depuis le dossier `paperclip/aumatly/` de ce dépôt (format ouvert `agentcompanies/v1`).

```
Décisionnaire (direction générale, Claude Opus 5)
├── Directrice technique (Claude Opus 5)
│   ├── Dev web (Claude Sonnet 5)
│   ├── Dev Android (Claude Sonnet 5)
│   ├── Intégrations Google (Claude Sonnet 5)
│   └── QA & recette (Claude Sonnet 5)
├── Sécurité & conformité (Claude Opus 5) — peut bloquer une livraison
├── Produit & UX (Claude Sonnet 5)
│   └── Support & retours (Claude Sonnet 5)
└── Croissance (Claude Sonnet 5)
```

- **Compétences** : `aumatly-produit` (le produit, ses clients, ses contraintes Google et RGPD), `aumatly-code` (travailler dans le dépôt), `aumatly-livraison` (définition de « terminé », niveaux de risque, revues, fusion, retour arrière), `aumatly-signaux` (lire l'usage réel et répondre aux retours), plus les compétences de fonctionnement de Paperclip (tâches, plans, mémoire).
- **Projet** « Produit Aumatly » : son espace de travail est ce dépôt GitHub. Chaque tâche de code se fait sur une branche dédiée, avec tests, revue et demande de fusion.
- **Première tâche** : `AUM-1 Établir la feuille de route de lancement` (Décisionnaire), en attente.
- **Routines** : revue quotidienne des signaux (jours ouvrés, 9 h), retours des prestataires (9 h 30 et 15 h 30), revue hebdomadaire et nouvelles idées (lundi 10 h), veille sécurité (lundi 8 h), recette complète (jeudi 7 h).

## Ce qui reste à la main du fondateur

L'import est volontairement prudent : **rien ne tourne tant que vous ne l'avez pas décidé.**

| Réglage à l'import | Pourquoi | Pour changer |
| --- | --- | --- |
| Agents en pause | aucun travail ni coût sans votre accord | tableau de bord Paperclip → bandeau « imported agents are paused » → **Resume all** |
| Chaque action d'un agent demande une autorisation | un agent qui écrit du code et lance des commandes sur votre Mac sans demander, c'est votre choix, pas le nôtre | fiche de l'agent → Configuration → **Skip permissions**. Nécessaire pour Dev web, Dev Android, Intégrations Google et QA ; à éviter pour les autres |
| Routines en pause | pas de réveil automatique avant que l'équipe soit prête | Routines → reprendre chaque routine |
| Aucun agent ne peut en recruter d'autres | toute embauche passe par vous | la société exige déjà votre approbation pour chaque nouvel agent |
| `AUM-1` en attente | la première réunion démarre quand vous voulez | passer la tâche en « Todo » |

Recommandé pour commencer : relancer le Décisionnaire et la Directrice technique, passer `AUM-1` en « Todo », lire le plan qu'il soumet, puis activer les développeurs.

## Brancher les signaux réels

Les agents lisent l'usage réel d'Aumatly (demandes, délais de réponse, comptes Google à reconnecter, erreurs, retours des prestataires) par `GET /api/agents/signaux`. Uniquement des chiffres agrégés et les messages écrits par les prestataires : aucune donnée de couple, aucun contenu Gmail.

1. Chez l'hébergeur d'Aumatly : `AGENTS_API_TOKEN` = `openssl rand -hex 32`.
2. Dans Paperclip → Aumatly → projet « Produit Aumatly » → variables : `AUMATLY_URL` (adresse publique en https) et le secret `AUMATLY_AGENTS_TOKEN` (même valeur).

Sans ces deux valeurs, les agents le disent dans leurs tâches et ne fabriquent aucun chiffre.

## Dépôt privé

Les agents travaillent sur une copie du dépôt GitHub privé, clonée par Paperclip avec les accès git de ce Mac. Si un agent signale qu'il ne peut pas cloner : créer un jeton GitHub (accès en lecture et écriture au seul dépôt `Saas-Mariages.net`) et l'enregistrer dans Paperclip → Aumatly → Secrets sous le nom `GITHUB_TOKEN`.

## Réimporter ou installer ailleurs

```bash
npm run agents:paperclip -- --apercu   # ce qui serait créé
npm run agents:paperclip               # crée une nouvelle société « Aumatly » (agents et routines en pause)
```

`PAPERCLIP_API_URL` (défaut `http://localhost:3100`) désigne un autre Paperclip ; `PAPERCLIP_API_KEY` n'est utile que pour un Paperclip en mode authentifié. Le script affiche l'identifiant de la société (`PAPERCLIP_COMPANY_ID`).

## Coûts

Les agents utilisent l'abonnement Claude connecté sur le Mac : leur travail compte dans les limites de cet abonnement. Opus pour les décisions et la sécurité, Sonnet pour l'exécution. Réveils seulement sur tâche, sur routine ou sur votre demande ; plusieurs exécutions en parallèle seulement pour Dev web.
