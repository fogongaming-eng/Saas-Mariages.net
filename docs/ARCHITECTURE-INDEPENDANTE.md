# Architecture indépendante d'Aumatly

**Décision du fondateur (15 nov. 2026)** : Aumatly ne dépend d'aucun quota commercial, d'aucun crédit gratuit
temporaire, d'aucun plafond d'exécution imposé par un fournisseur, ni d'une fonctionnalité qui deviendrait payante en
grandissant. On supprime les limites des fournisseurs ; restent les limites physiques du matériel (mémoire, processeur,
carte graphique, électricité, réseau), qu'on dimensionne soi-même.

Ce document est la référence technique de cette décision, pour le fondateur comme pour l'équipe d'agents.
`CONSTITUTION.md` et la liste « Interdit » de `CLAUDE.md` restent au-dessus de lui.

## Principes non négociables

1. **Aucune dépendance obligatoire à une API d'IA payante ou à un quota gratuit.** Tout fonctionne avec des modèles aux
   poids ouverts exécutés sur nos machines. Un service commercial n'est qu'un accélérateur facultatif, jamais requis.
2. **Aucun plafond commercial d'exécution.** Le moteur d'exécution est auto-hébergé ; ses limites sont des réglages.
3. **Chaque composant se remplace sans reconstruire le reste**, grâce à des interfaces stables : API compatible OpenAI
   pour les modèles, Temporal pour l'exécution, SQL (Postgres) pour les données, MCP et API pour les outils.
4. **Nos données restent chez nous** : base Postgres à nous, dépôt privé, historique, modèles et réglages
   récupérables sans l'accord d'un fournisseur.

## Ce qui est déjà en place (vérifié dans le dépôt)

| Couche | Aujourd'hui | Où |
|---|---|---|
| Application | Next.js 15, TypeScript strict | `app/`, `lib/` |
| Exécution durable | Temporal, serveur libre (MIT) lancé en local : tri Gmail, envois Mariages.net | `lib/temporal/`, `temporal/` |
| IA du produit | `runAgent` (tracé, plafonné) ; Ollama et vLLM auto-hébergés ; Gemini ou Grok seulement si leur clé est posée | `lib/control/runner.ts`, `lib/ai/provider.ts` |
| Graphes d'IA | LangGraph, la bibliothèque MIT (pas sa plateforme commerciale) | `@langchain/langgraph`, `autonomous-engine/` |
| Données | Postgres (PGlite en local), Drizzle, migrations SQL versionnées | `lib/db/` |
| Équipe d'agents | Paperclip (MIT) sur le Mac ; moteurs libres OpenCode (MIT), Hermes Agent (MIT), Codex CLI (Apache 2.0) sur le modèle d'Ollama | `paperclip/`, `scripts/agents/` |
| Banc d'essai des moteurs | mêmes vraies tâches vérifiées pour chaque moteur ; chaque classe de travail reçoit le meilleur | `scripts/agents/banc-moteurs.mjs`, `scripts/agents/moteurs.mjs` |
| Routeur de modèles | classes `cerveau`, `code`, `rapide` ; repli jusqu'au modèle local ; en réserve depuis OpenCode 2 (aucun moteur ne l'appelle) | `scripts/agents/routeur.mjs`, `paperclip/routeur.json` |
| Évaluation | jeux de cas réels pour comparer des modèles sur nos tâches | `evals/` |

Conséquence de la décision : l'équipe d'agents n'a plus besoin que d'un réglage, l'accès au dépôt GitHub. Gemini, Groq
et OpenRouter gratuits restent des accélérateurs facultatifs du routeur (assistant « Configurer l'équipe d'agents »),
inutilisés tant qu'aucun moteur ne passe par le routeur. Ollama Cloud et Mistral, devenus payants en 2026, sont
désactivés. Les moteurs propriétaires ou payants (Claude Code, Gemini CLI, Cursor, Grok) ne sont pas candidats.

## Correspondance avec l'architecture de référence (document Manus partagé par le fondateur, 15 nov. 2026)

Le document décrit une entreprise menée par des agents : un « Company Brain » qui reçoit les événements, choisit le
travail et les agents, impose règles et validations, vérifie les résultats et apprend des mesures. Chez Aumatly :

| Couche du document | Chez Aumatly |
|---|---|
| Company Brain (orchestrateur, machine à états) | le Décisionnaire dans Paperclip ; les tâches suivent `todo → in_progress → in_review → done / blocked` |
| Agents spécialisés par domaine | 21 rôles du paquet (`paperclip/aumatly/`), répartis en classes `cerveau`, `code`, `rapide` |
| Choix de l'exécutant | le banc d'essai : chaque classe reçoit le moteur qui réussit le mieux nos vraies tâches |
| Couche d'intégration découplée | `connector/` (Discord, Telegram, Google…), robot Mariages.net, Temporal pour les processus longs |
| Système de référence, mémoire | Postgres (état métier), `docs/equipe/` (mémoire de l'équipe), dépôt Git (code et décisions) |
| Registre des décisions | `agent_runs` / `agent_steps` (IA du produit), séances et commentaires Paperclip (équipe), `.data/banc-moteurs.json` (moteurs) |
| Contrôles (validation humaine, idempotence, arrêt d'urgence) | `CONSTITUTION.md`, approbations Paperclip, clés d'idempotence, `AGENTS_DISABLED` |
| Métriques et apprentissage | banc d'essai périodique et boucle d'amélioration ci-dessous |

Le document recommande de commencer par peu d'agents robustes et de ne les subdiviser que si leurs responsabilités,
permissions ou critères de qualité diffèrent : c'est la règle de recrutement du Décisionnaire (50 agents au plus).

## Ce qui est écarté, et pourquoi

| Outil | Raison |
|---|---|
| n8n | Licence « Sustainable Use », pas une licence libre : un produit où les clients configurent leurs automatisations sort de l'usage permis sans licence commerciale. Pas au cœur d'Aumatly. |
| LangGraph Platform, LangSmith | Offres commerciales distinctes de la bibliothèque. On garde la bibliothèque seule. |
| Temporal Cloud | Payant à l'action. On garde le serveur libre auto-hébergé. |
| DBOS | Alternative sérieuse (MIT, sur Postgres), mais un seul moteur d'exécution : Temporal est déjà en place. |
| API de modèles en ligne | Quotas et prix qui changent (Ollama Cloud et Mistral sont devenus payants en 2026) : accélérateurs facultatifs seulement. |

## Modèles : registre

Licences vérifiées le 15 nov. 2026. Mémoire indicative une fois le modèle chargé.

| Modèle | Licence | Mémoire | Où il tourne |
|---|---|---|---|
| `qwen3.5:9b-q4_K_M` (modèle actuel de l'équipe, version GGUF) | Apache 2.0 | 6,5 Go en 64K (mesuré le 21 nov. 2026) ; la version MLX de `qwen3.5:9b` en prenait 17 | Mac de 16 Go (1 agent à la fois, 15 000 jetons lus en moins de 2 minutes) |
| `qwen3.5:4b-q4_K_M` | Apache 2.0 | environ 3 Go | ordinateurs de 12 Go ou moins |
| `gpt-oss-20b` | Apache 2.0 | environ 14 Go | Mac de 32 Go, ou carte graphique de 16 Go |
| `gpt-oss-120b` | Apache 2.0 | 65 à 80 Go | serveur à carte graphique de 80 Go |
| DeepSeek-R1 (versions distillées) | MIT | selon la taille | raisonnement, essais |

Les nouveautés (par exemple la série Qwen3.8, Apache 2.0) entrent par la boucle d'amélioration ci-dessous, jamais
directement en production.

## Serveurs d'inférence

Tous exposent une API compatible OpenAI : le routeur passe de l'un à l'autre sans toucher aux agents.

- **Ollama** : développement et Mac du fondateur (en place).
- **llama.cpp** : machines modestes sans carte graphique (par exemple une VM gratuite).
- **vLLM** : serveur à carte graphique, beaucoup de requêtes simultanées. Le produit sait déjà l'appeler
  (`lib/ai/vllm.ts`) ; pour l'équipe, il suffira d'ajouter un fournisseur local dans `paperclip/routeur.json`.

## Limites physiques et coûts : ce qu'on ne supprime pas

| Poste | Facture d'un fournisseur logiciel supprimée ? | Coût qui reste |
|---|---|---|
| Orchestration (Temporal) | Oui | serveur, stockage |
| Modèles d'IA locaux | Oui | mémoire, carte graphique, électricité |
| Base Postgres | Oui | stockage, sauvegardes |
| Équipe d'agents (Paperclip) | Oui | la machine qui la fait tourner |
| API de services externes (Google, Mariages.net…) | Non | leurs conditions et quotas |
| Connexion Internet | Non | l'abonnement |

1 000 agents enregistrés ne sont pas 1 000 agents qui calculent en même temps : le garde-fou de mémoire
(`scripts/agents/creneau.mjs`) fait travailler ce que la machine peut porter, les autres attendent leur tour.

## Boucle d'amélioration de l'infrastructure (travail de l'équipe d'agents)

L'équipe cherche en continu de meilleurs choix et sait migrer quand c'est rentable, en cinq temps :

1. **Veille** : nouveaux modèles, moteurs, logiciels et licences (Architecte, Sécurité pour les licences).
2. **Banc d'essai** : le candidat tourne à part sur nos cas réels (`evals/` pour les modèles du produit,
   `scripts/agents/banc-moteurs.mjs` pour les moteurs de l'équipe) : qualité, vitesse, mémoire, erreurs.
3. **Comparaison** : coût par tâche réussie face au choix actuel.
4. **Déploiement progressif** : une petite part du travail d'abord, résultats comparés.
5. **Bascule ou retour arrière** : le candidat ne remplace l'actuel que s'il fait mieux.

Garde-fous : l'équipe propose et teste ; tout ce qui coûte de l'argent, touche la sécurité ou les données passe par une
approbation du fondateur ; aucun agent ne modifie ses propres limites ni ne supprime une sauvegarde ou un contrôle.

## Étapes

| Étape | Infrastructure | Coût | Décision |
|---|---|---|---|
| Maintenant | Mac du fondateur : application, Temporal, Postgres, Paperclip, Ollama (`qwen3.5:9b`) | 0 € | prise |
| 1. Travail Mac éteint | VM gratuite (Oracle Always Free : 2 cœurs, 12 Go) pour l'application, Temporal et Postgres ; petit modèle sur processeur (lent) | 0 €, carte bancaire en garantie | fondateur |
| 2. Premiers revenus | serveur à carte graphique loué + vLLM + `gpt-oss-120b` ; le routeur l'ajoute comme fournisseur | location mensuelle | fondateur |
| 3. Plusieurs serveurs | infrastructure décrite en fichiers (OpenTofu), mesures (Prometheus, Grafana), mémoire vectorielle (pgvector) | selon la taille | fondateur |

D'ici l'étape 3, l'observabilité passe par les traces existantes (`agent_runs`, `agent_steps`) et l'état du routeur
(http://127.0.0.1:4141/sante).
