# Équipe d'agents Aumatly (Paperclip)

Aumatly est accompagné d'une équipe d'agents IA qui écoute les prestataires, décide, développe, teste et livre. Elle tourne dans **Paperclip** (orchestrateur d'agents open source) sur le Mac du fondateur, avec l'abonnement Claude déjà connecté sur ce Mac. Elle travaille sur une copie du dépôt clonée par Paperclip, à partir de la branche `plan-de-controle` (la version réelle), jamais dans le dossier du fondateur.

## L'équipe

Société **Aumatly** dans Paperclip (http://localhost:3100, tâches préfixées `AUM`), décrite dans le dossier `paperclip/aumatly/` de ce dépôt (format ouvert `agentcompanies/v1`).

```
Décisionnaire (direction générale, Claude Opus 5.5)
├── Directrice technique (Claude Opus 5.5)
│   ├── Dev web (Claude Sonnet 5.5)
│   ├── Dev Android (Claude Sonnet 5.5)
│   ├── Intégrations Google (Claude Sonnet 5.5)
│   └── QA & recette (Claude Sonnet 5.5)
├── Sécurité & conformité (Claude Opus 5.5) — peut bloquer une livraison
├── Produit & UX (Claude Sonnet 5.5)
│   └── Support & retours (Claude Sonnet 5.5)
└── Croissance (Claude Sonnet 5.5)
```

- **Règles** : `CONSTITUTION.md` et `CLAUDE.md` priment (Claude Code les lit à chaque démarrage dans le dépôt). Aucune simulation, aucun chiffre inventé ; tout ce qui est risqué (Google, données personnelles, prix, paiement, textes juridiques) passe par l'accord du fondateur.
- **Compétences** : `aumatly-produit` (le produit, ses clients, ses contraintes), `aumatly-code` (travailler dans le dépôt), `aumatly-livraison` (définition de « terminé », niveaux de risque, revues, fusion, retour arrière), `aumatly-signaux` (lire l'usage réel et répondre aux retours), plus les compétences de fonctionnement de Paperclip (tâches, plans, mémoire).
- **Projet** « Produit Aumatly » : chaque tâche de code se fait sur une branche `agents/…` partie de `plan-de-controle`, avec tests, revue et demande de fusion vers `plan-de-controle`.
- **Première tâche** : `AUM-1 Établir la feuille de route de lancement` (Décisionnaire), en attente.
- **Routines** : revue quotidienne des signaux (jours ouvrés, 9 h), retours des prestataires (9 h 30 et 15 h 30), revue hebdomadaire et nouvelles idées (lundi 10 h), veille sécurité (lundi 8 h), recette complète (jeudi 7 h).

## La boucle avec le produit

1. Le prestataire écrit à l'équipe depuis l'application : menu d'aide → **Une idée ? Un souci ?** (10 messages par heure au plus).
2. Les agents lisent l'usage réel par `GET /api/agents/signaux` : demandes, délais de réponse, comptes Google à reconnecter, état du tri Gmail de chaque boîte, IA (exécutions, coût, escalades), devis, envois Mariages.net, retours, erreurs serveur regroupées. Uniquement des agrégats et les retours nettoyés (adresses et téléphones retirés) : aucun nom de couple, aucune adresse, aucun contenu Gmail, aucun nom d'espace.
3. Ils décident, développent, testent et livrent sur `plan-de-controle`.
4. Ils répondent au retour par `PATCH /api/agents/retours/<id>` (`pris_en_charge`, `livre` ou `refuse`, avec une note obligatoire pour les deux derniers) ; le prestataire voit le statut et la note dans la même fenêtre. Le fondateur peut aussi répondre depuis l'espace fondateur.

Les erreurs serveur (pages, actions, routes) sont enregistrées par `instrumentation.ts` (`onRequestError`) dans `error_events`, sans contenu de requête et avec un message nettoyé.

## Brancher les signaux réels

1. Dans le `.env` d'Aumatly : `AGENTS_API_TOKEN` = 32 caractères au moins (`openssl rand -hex 32`), puis redémarrer Aumatly. Sans lui, l'accès reste fermé (réponse 401).
2. Dans Paperclip → Aumatly → projet « Produit Aumatly » → variables : `AUMATLY_URL` (http://localhost:3000 tant qu'Aumatly tourne sur le Mac, l'adresse publique en https une fois en ligne) et le secret `AUMATLY_AGENTS_TOKEN` (même valeur).

L'espace fondateur → Paperclip indique si le jeton est en place. Sans ces deux valeurs, les agents le disent dans leurs tâches et ne fabriquent aucun chiffre.

## Ce qui reste à la main du fondateur

L'import est volontairement prudent : **rien ne tourne tant que vous ne l'avez pas décidé.**

| Réglage à l'import | Pourquoi | Pour changer |
| --- | --- | --- |
| Agents en pause | aucun travail ni coût sans votre accord | tableau de bord Paperclip → bandeau « imported agents are paused » → **Resume all** |
| Chaque action d'un agent demande une autorisation | un agent qui écrit du code et lance des commandes sur votre Mac sans demander, c'est votre choix, pas le nôtre | fiche de l'agent → Configuration → **Skip permissions**. Nécessaire pour qu'un agent travaille sans vous (Dev web, Dev Android, Intégrations Google, QA) ; à éviter pour les autres |
| Routines en pause | pas de réveil automatique avant que l'équipe soit prête | Routines → reprendre chaque routine |
| Aucun agent ne peut en recruter d'autres | toute embauche passe par vous | la société exige déjà votre approbation pour chaque nouvel agent |
| `AUM-1` en attente | la première réunion démarre quand vous voulez | passer la tâche en « Todo » |

Recommandé pour commencer : relancer le Décisionnaire et la Directrice technique, passer `AUM-1` en « Todo », lire le plan qu'il soumet, puis activer les développeurs.

## Installer, réinstaller, rebrancher

```bash
npm run agents:paperclip -- --apercu      # ce qui serait créé
npm run agents:paperclip                  # crée une nouvelle société « Aumatly » (agents et routines en pause)
npm run agents:paperclip -- --brancher    # société déjà importée : son projet travaille sur plan-de-controle
```

`PAPERCLIP_API_URL` (défaut `http://localhost:3100`) désigne un autre Paperclip ; `PAPERCLIP_API_KEY` n'est utile que pour un Paperclip en mode authentifié ; `--brancher` demande `PAPERCLIP_COMPANY_ID` (affiché à l'import) et vérifie auprès de Paperclip que la branche a bien changé.

Les modèles Claude Opus 5.5 et Sonnet 5.5 demandent une version récente de Claude Code sur le Mac (`claude update`) ; sinon Paperclip l'indique (`claude_cli_version_incompatible`).

## Dépôt privé

Paperclip clone le dépôt GitHub privé avec les accès git de ce Mac. Si un agent signale qu'il ne peut pas cloner : créer un jeton GitHub (accès en lecture et écriture au seul dépôt `Saas-Mariages.net`) et l'enregistrer dans Paperclip → Aumatly → Secrets sous le nom `GITHUB_TOKEN`.

## Coûts

Les agents utilisent l'abonnement Claude connecté sur le Mac : leur travail compte dans les limites de cet abonnement. Opus pour les décisions et la sécurité, Sonnet pour l'exécution. Réveils seulement sur tâche, sur routine ou sur votre demande ; plusieurs exécutions en parallèle seulement pour Dev web.
