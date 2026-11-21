# Équipe d'agents Aumatly (Paperclip, hors Claude)

Aumatly est développé en continu par une équipe d'agents IA qui écoute les prestataires, décide, développe, teste,
relit et livre. Elle travaille dans **Paperclip** (orchestrateur d'agents open source) sur le Mac du fondateur,
**sans l'abonnement Claude** (décision du fondateur, 14 nov. 2026) et sans aucune clé : chaque agent pense avec le
modèle installé sur le Mac (**Ollama**), avec le **moteur** libre qui réussit le mieux son type de travail au banc
d'essai d'Aumatly (**OpenCode**, **Hermes Agent** ou **Codex CLI**, voir « Moteurs des agents » plus bas). Elle ne
s'arrête donc jamais faute de quota, et elle ne coûte rien. Elle travaille sur une copie du dépôt clonée par
Paperclip, à partir de la branche `plan-de-controle` (la version réelle), jamais dans le dossier du fondateur.

## Mettre en route (une fois)

1. **Double-cliquer sur « Configurer l'équipe d'agents »** (dans le dossier d'Aumatly, à côté de « Démarrer
   Aumatly »). L'assistant ouvre chaque page dans le navigateur et dit quoi cliquer ; on crée la clé, on la copie, on
   revient et on appuie sur Entrée : il la vérifie auprès du service et la range dans `.env`, sans jamais l'afficher, puis
   vide le presse-papiers. Un seul réglage requis (décision du fondateur : aucune dépendance à un quota commercial,
   voir `docs/ARCHITECTURE-INDEPENDANTE.md`) :
   - **GitHub** (`AGENTS_GITHUB_TOKEN`) : formulaire prérempli (contenu et demandes de fusion en écriture, 365 jours, le maximum de GitHub) ; il
     reste à choisir le dépôt `Saas-Mariages.net`. Le lancement range ce jeton dans les secrets de Paperclip
     (`GITHUB_TOKEN`), où Paperclip le cherche pour cloner le dépôt privé, et le remplace s'il change.

   Puis, si on le veut, des **accélérateurs facultatifs** : quotas gratuits de services commerciaux, qui peuvent changer ;
   l'équipe tourne sans eux, sur le modèle installé sur l'ordinateur (« p » passe un réglage) :
   - **Google AI Studio** (`AGENTS_GEMINI_API_KEY`) : une clé créée dans un **nouveau projet**, donc sans facturation.
     La clé Gemini du produit (`GEMINI_API_KEY`) est refusée.
   - **Groq** (`AGENTS_GROQ_API_KEY`) : environ 1 000 requêtes par jour par modèle.
   - **OpenRouter** (`AGENTS_OPENROUTER_API_KEY`) : modèles « :free » seulement, 50 requêtes par jour sans crédit.

   **Avec Claude (mode guidé)** : Claude crée les comptes et les clés dans le navigateur de l'application Claude et écrit
   l'étape en cours dans `.data/assistant-guide` ; l'assistant, lancé d'un double-clic, n'ouvre alors aucune page et
   attend. Quand une clé s'affiche, le fondateur clique « Copier » : seule une valeur copiée pendant l'étape, au format de
   cette étape, est vérifiée puis rangée ; l'avancement (sans les clés) s'écrit dans `.data/assistant-guide.etat`. Les
   mots de passe, codes de vérification et le clic « Copier » restent au fondateur. À la fin, Aumatly démarre seul.
2. **Ollama** installé (https://ollama.com/download). Le modèle `qwen3.5:9b` (environ 7 Go sur le disque) se
   télécharge seul au premier lancement ; `AUMATLY_MODELE_LOCAL` en choisit un autre.
3. **Relancer « Démarrer Aumatly »** (l'assistant le propose à la fin). Les lignes `[équipe]` du Terminal disent ce qui
   se passe ; l'équipe est visible dans Paperclip : http://localhost:3100.

À chaque lancement, « Démarrer Aumatly » (`scripts/agents/equipe.mjs`), en parallèle de l'application :

- démarre le routeur de modèles (`http://127.0.0.1:4141`, cet ordinateur seulement) ;
- démarre Ollama s'il est installé et éteint, télécharge le modèle s'il manque, puis prépare `aumatly-local` (le même
  modèle avec le contexte de l'équipe : 65 536 jetons dès 16 Go, 32 768 en dessous), refait quand sa base ou son
  contexte a changé ;
- démarre Paperclip s'il ne répond pas, dans la version vérifiée avec ce paquet (`paperclipai@2026.1106.0`, avec un
  Node 24 téléchargé à part si celui du Mac est plus ancien) ;
- met l'équipe en route : import la première fois, mise à jour en place quand `paperclip/aumatly/` a changé, réveils
  et droits selon le paquet, puis réveil du Décisionnaire dès que Paperclip a vérifié qu'il répond.

Rien de cela ne bloque l'application : ce qui manque est dit en clair et Aumatly démarre quand même. Journaux :
`.data/routeur.log`, `.data/ollama.log`, `.data/paperclip.log` ; état de la dernière mise en route :
`~/.aumatly/equipe.json`. Fermer Aumatly arrête aussi ce qu'il a lancé (routeur, Ollama, Paperclip).

## L'équipe

Société **Aumatly** dans Paperclip (tâches préfixées `AUM`), décrite dans `paperclip/aumatly/` (format ouvert
`agentcompanies/v1`). Entre parenthèses, la classe de modèle et la fréquence du réveil automatique ; les autres
agents se réveillent quand on leur confie une tâche, leur répond ou leur demande une relecture.

```
Décisionnaire (cerveau, réveil 4 h) — recrute seul, jusqu'à 50 agents
├── Croissance (cerveau, réveil 24 h)
│   └── Contenu (rapide)
├── Directrice technique (cerveau, réveil 2 h)
│   ├── Architecte (cerveau)
│   ├── Dev Android (code)
│   ├── Dev connecteurs (code)
│   ├── Dev IA produit (code)
│   ├── Dev web interface (code)
│   ├── Dev web serveur (code)
│   ├── DevOps (code)
│   ├── Intégrations Google (code)
│   └── QA & recette (cerveau, réveil 4 h)
│       ├── Relecteur de code (cerveau)
│       └── Testeur de bout en bout (code)
├── Mémoire de l'équipe (rapide, réveil 24 h)
├── Produit & UX (cerveau, réveil 4 h)
│   ├── Designer UI (code)
│   ├── Rédacteur (rapide)
│   └── Support & retours (rapide, réveil 6 h)
└── Sécurité & conformité (cerveau, réveil 24 h)
```

- **Règles** : `CONSTITUTION.md` et `CLAUDE.md` priment (OpenCode lit `AGENTS.md`, qui y renvoie). Aucune simulation,
  aucun chiffre inventé.
- **Compétences du paquet** : `aumatly-collaboration` (travailler ensemble, voir plus bas), `aumatly-produit`,
  `aumatly-code`, `aumatly-livraison`, `aumatly-signaux`, plus celles de Paperclip (tâches, plans, mémoire).
- **Projet** « Produit Aumatly » : chaque changement se fait sur une branche `agents/…` partie de `plan-de-controle`,
  passe les tests (`npm test`, typecheck, e2e, vérification GitHub) et la relecture d'un autre agent avant fusion.
- **Première tâche** `AUM-1` (feuille de route de lancement, Décisionnaire) et **routines** : revue quotidienne des
  signaux (jours ouvrés, 9 h), retours des prestataires (9 h 30 et 15 h 30), revue hebdomadaire (lundi 10 h), veille
  sécurité (lundi 8 h), recette complète (jeudi 7 h). Tout tourne dès l'import.

## Donner du travail à l'équipe

Tout passe par **Paperclip** (http://localhost:3100, quand Aumatly est lancé) : c'est l'interface de développement
d'Aumatly. Open source (licence MIT), elle se modifie librement ; une interface plus à notre façon se demande à
l'équipe, comme n'importe quelle tâche.

1. **Une demande = une tâche.** Société Aumatly → **Issues** → **New issue**. Titre : le résultat voulu (« Les relances
   partent aussi le samedi »). Description : le contexte, pour qui, à quoi on verra que c'est réussi. Assignée au
   **Décisionnaire** (il découpe et répartit) ou directement au bon responsable (Directrice technique pour du code,
   Produit & UX pour un écran). L'agent assigné se réveille aussitôt.
2. **Suivre** : la tâche montre le plan, les sous-tâches confiées aux collègues, les documents (`plan`, `spec`,
   `resultats`) et les relectures ; le tableau de bord dit qui travaille sur quoi.
3. **Préciser, relancer** : un commentaire sur la tâche réveille l'agent qui l'a (une mention @ seule ne réveille
   personne). Si rien ne bouge quelques minutes après la création, un commentaire « Go » suffit.
4. **Décider** : quand l'équipe a besoin de vous (voir plus bas), elle crée une **approbation** (menu **Approvals**)
   avec les options et sa recommandation ; vous approuvez ou refusez, avec un mot si besoin.
5. **Arrêter** : le bouton pause d'un agent ou de la société dans Paperclip, ou `EQUIPE_AGENTS=pause`.

À éviter : la discussion intégrée de Paperclip (le chat du tableau de bord) lance l'outil `claude` de l'ordinateur,
donc l'abonnement Claude. Passez par des tâches et des commentaires, servis par l'équipe gratuite.

## Portail dev : parler à l'équipe comme à ChatGPT

**http://localhost:8080**, quand Aumatly est lancé (adresse rappelée dans le Terminal : « Portail dev prêt »). C'est
Open WebUI, une interface de discussion libre, installée une fois par « Démarrer Aumatly » dans
`~/Claude/outils/open-webui` (Python compris, environ 2 Go, sans Docker) et ouverte sur ce Mac seulement, sans compte.

- **Le Décisionnaire répond par défaut.** Une discussion devient une vraie tâche Paperclip qui lui est confiée (titre
  « Portail — … », dans le projet « Produit Aumatly ») ; chaque message suivant de la discussion est un commentaire sur
  cette tâche, qui la rouvre si elle était fermée. Sa réponse, ses commentaires suivants et ceux des collègues qui
  interviennent sur la tâche s'affichent dans la discussion. Ce qu'il fait en attendant (son tour, les fichiers lus,
  les commandes) s'affiche dans sa « réflexion », repliable.
- **Chaque agent se choisit comme un modèle** (menu en haut de la discussion) : Directrice technique, Dev web, QA… Même
  fonctionnement, la tâche lui est confiée directement.
- **« Équipe »** répond sans IA, tout de suite : qui travaille sur quoi, depuis quand, quelles tâches sont bloquées.
  « Mets la développeuse web en pause », « reprends dev-web », « arrête la séance de la QA » : l'action est proposée,
  puis faite seulement après « oui ».
- **Modèles directs** (« Modèle direct — cerveau », « code », « rapide ») : une question sans tâche ni agent, servie par
  le routeur de l'équipe (accélérateurs gratuits si une clé est dans `.env`, sinon le modèle de ce Mac).
- **Fichiers** : un fichier joint dans la discussion part en entier avec la demande (borné à 30 000 caractères).
- **Patience** : sur le Mac de 16 Go, un seul agent travaille à la fois et le modèle local met quelques minutes à
  répondre. Au-delà de 25 minutes, la discussion le dit et donne le lien de la tâche ; la réponse arrive à votre
  message suivant (« Régénérer » la montre aussi, sans rien renvoyer à l'agent). Le bouton stop arrête seulement le
  suivi dans la discussion : l'agent continue sa tâche.

Réglages dans `.env` : `AUMATLY_PORTAIL=0` coupe le portail, `AUMATLY_PORTAIL_WEB_PORT` change son port (8080),
`AUMATLY_PORTAIL_PORT` celui de la passerelle (4320). Journaux : `.data/open-webui.log`, `.data/portail-passerelle.log`,
`.data/open-webui-installation.log`. Pour le retirer : supprimer `~/Claude/outils/open-webui` (les discussions sont
dans son dossier `donnees`). La passerelle (`scripts/agents/passerelle.mjs`) n'écoute que cet ordinateur et demande
un jeton gardé dans `~/.aumatly/portail.json` ; Open WebUI ne reçoit aucun secret du produit. Licence d'Open WebUI :
son nom reste affiché (« Aumatly — portail dev (Open WebUI) »), comme elle le demande.

## Comment ils avancent ensemble

La compétence `aumatly-collaboration` fixe les règles communes :

- **Se confier du travail** : une sous-tâche assignée au collègue qui sait faire (il se réveille aussitôt), ou un
  commentaire suivi d'un passage de relais. Une simple mention ne réveille personne.
- **Partager ce qu'on sait** : les documents de la tâche (`plan`, `spec`, `resultats`) pendant le travail ; ce qui doit
  durer dans `docs/equipe/` (`MEMOIRE.md`, `DECISIONS.md`, `CARTE-DU-CODE.md`), lus au début de chaque tâche.
- **Se relire** : « en revue » avant « terminé », relecture par Relecteur de code et QA (Sécurité si c'est sensible,
  Produit & UX si un écran change). Personne ne fusionne son propre travail.
- **Lever les blocages** : statut « bloqué », ce qui manque, et une sous-tâche à la personne qui peut le lever.
- **Le Décisionnaire recrute** quand une équipe a plus de travail qu'elle ne peut en faire, jusqu'à 50 agents.

**Vous n'êtes sollicité que pour** une nouvelle fonctionnalité (décision produit) ou ce que la constitution vous
réserve (sécurité des comptes, autorisations Google, données personnelles et leur suppression, paiement, prix et
forfaits, textes juridiques, publication publique, dépense d'argent) : une **approbation** dans Paperclip, avec le
choix, les options et la recommandation de l'équipe.

## Modèles : jamais bloqués, jamais facturés

Les moteurs appellent directement le modèle préparé d'Ollama (`aumatly-local`, contexte de 64K dès 16 Go de mémoire
vive). Trois classes de travail répartissent les agents : `cerveau` (décider, planifier, relire), `code` (écrire et
corriger), `rapide` (textes, tri) ; le banc d'essai choisit le moteur de chacune.

Le routeur de modèles (`paperclip/routeur.json`, http://127.0.0.1:4141/sante) reste en place avec ses accélérateurs
gratuits facultatifs (Gemini, Groq, OpenRouter), mais depuis OpenCode 2 (15 nov. 2026) aucun moteur ne passe par lui :
les clés de ces accélérateurs ne changent donc rien au travail de l'équipe pour l'instant. Le rebrancher derrière les
moteurs est une évolution possible, à mesurer au banc avant de l'adopter.

Claude reste possible, jamais par l'abonnement : clé d'API `AGENTS_ANTHROPIC_API_KEY` et `"actif": true` pour le
fournisseur `claude` dans `paperclip/routeur.json`. C'est payant à l'usage : votre décision.

## Moteurs des agents : chacun là où il est le meilleur

Décision du fondateur (15 nov. 2026) : OpenCode n'est plus mis partout ; on trie les moteurs d'après leurs
performances réelles. Trois moteurs libres tournent sur le modèle du Mac, sans clé :

| Moteur | Licence | Comment il pense |
|---|---|---|
| OpenCode | MIT | modèle préparé d'Ollama (`ollama/aumatly-local:latest`) |
| Hermes Agent (Nous Research) | MIT | Ollama, dans un dossier Hermes à part (`~/.aumatly/hermes`, jamais votre `~/.hermes`) ; il exige un contexte d'au moins 64 000 jetons |
| Codex CLI | Apache 2.0 | Ollama ; le fournisseur local est imposé à chaque appel, Codex ne peut pas utiliser votre compte ChatGPT |

**Le banc d'essai** (`scripts/agents/banc-moteurs.mjs`) donne à chaque moteur installé les mêmes vraies tâches, dans
une société Paperclip à part (« Aumatly — banc d'essai des moteurs ») : du code qui doit passer des tests (classe
`code`), une analyse de demandes dont la réponse est vérifiée au chiffre près (`cerveau`), une réponse à un couple
sous contraintes (`rapide` : longueur, vouvoiement, aucun prix, signature). Réussir, c'est faire le travail **et**
fermer la tâche dans Paperclip, comme un agent de l'équipe doit le faire. « Démarrer Aumatly » le lance tout seul, en
arrière-plan et un essai à la fois, quand des résultats manquent ou ont plus de 7 jours ; résultats dans
`.data/banc-moteurs.json`. Un essai que le moteur n'a pas pu faire (moteur introuvable, option refusée, échec dès le
départ, sans aucune séance menée à son terme) est noté « non compté » : il ne pèse ni pour ni contre le moteur, ses
autres essais attendent le prochain lancement, et il est refait alors. Chaque essai a sa propre tâche (titre avec le
moteur et l'heure : Paperclip rend sinon la tâche ouverte de même titre), et les agents du banc sont créés avec
l'exécution classique de Paperclip (`runner: legacy`), la seule qui accepte la commande et les options des moteurs.
Un agent que Paperclip retient (en pause, ou gardé « en vérification » parce que le test de son moteur a échoué) n'est
plus attendu 90 minutes : sa vérification est relancée une fois, puis l'essai est noté « non compté » au bout de
12 minutes, avec la raison donnée par Paperclip.

**Hermes et la vérification de Paperclip** (21 nov. 2026) : Paperclip ne laisse travailler un agent Hermes que si le
test de son moteur ne signale rien. Les réglages d'Aumatly y répondent (clé factice « ollama », le modèle local n'en
demande pas ; fournisseur « auto », qui laisse Hermes suivre son dossier à part). Reste un point hors d'Aumatly : ce
test compare avec le Hermes personnel (`~/.hermes/config.yaml`), réglé sur le fournisseur « nous » sur le Mac du
fondateur. Tant que ce fichier dit « nous », Paperclip retient les agents Hermes et le banc note leurs essais « non
comptés » ; avec `provider: "auto"` (ou sans ligne `provider`) dans ce fichier, Hermes passe la vérification.

**Codex et la vérification de Paperclip** (21 nov. 2026) : Paperclip ne lance sa sonde « hello » de Codex que si la
commande s'appelle exactement `codex` ; sans sonde, il retenait l'agent. La commande de Codex écrite par le lanceur est
donc `~/.aumatly/bin/codex/codex` (toujours derrière le garde-fou de mémoire). Sa sonde laisse 45 secondes au modèle
local : elle peut échouer quand un autre agent occupe le Mac ; Paperclip la refait chaque minute.

**Paperclip arrêté en cours de route** : « Démarrer Aumatly » le relance (cinq fois par heure au plus) et le banc
attend son retour au lieu de s'arrêter. Paperclip tourne en mode production : il écrit son journal directement (le 21
nov. 2026, le fil qui mettait son journal en forme avait disparu et l'avait arrêté net).

**Le protocole Paperclip dans les consignes mêmes** (`scripts/agents/protocole.mjs`) : au premier banc réel, OpenCode
avait fait le travail et vérifié les tests, mais ne savait pas fermer sa tâche ; la compétence « paperclip » (près de
800 lignes en anglais) est trop longue pour le modèle local, qui a inventé des commandes puis lancé `npx
paperclip@latest`, un paquet npm sans rapport. Chaque agent (équipe et banc) a donc, à la fin de ses consignes,
les trois commandes curl exactes (prendre la tâche, la fermer, la bloquer) avec les variables que Paperclip fournit,
et l'interdiction d'installer quoi que ce soit pour parler à Paperclip.

**L'affectation** : chaque agent reçoit le moteur qui a le meilleur taux de réussite pour sa classe de travail (sur
les 5 derniers essais), puis le plus rapide ; tant qu'aucun moteur n'a réussi une classe, OpenCode la garde. Le
Terminal l'annonce : `[équipe] Moteur de chaque classe — cerveau : …`. Un moteur qui se dégrade perd sa place au banc
suivant ; un nouveau moteur installé est essayé au lancement suivant.

Réglages facultatifs dans `.env` : `AUMATLY_MOTEURS=opencode,codex` (moteurs autorisés), `AUMATLY_BANC=0` (pas de
banc), `AUMATLY_CONTEXTE_LOCAL` (contexte du modèle, défaut 65536 dès 16 Go), `AUMATLY_HERMES` et `AUMATLY_CODEX`
(chemins des moteurs s'ils ne sont pas trouvés).

## Pause, arrêt, mise à jour

- **Pause** : `EQUIPE_AGENTS=pause` dans `.env`, puis relancer → la société passe en pause dans Paperclip. Retirer la
  ligne et relancer la remet au travail. Une pause décidée dans Paperclip (société ou agent) est respectée.
- **Mise à jour** : quand `paperclip/aumatly/` change (mise à jour du dépôt), le lancement suivant met l'équipe à jour
  en place : consignes, compétences, agents manquants recréés, réveils et droits. La société, ses tâches et ses
  échanges restent. Le dépôt fait foi : une consigne changée dans le dépôt remplace celle de Paperclip.
- **Aucun agent ne modifie ses propres consignes** (`paperclip/aumatly/`, `paperclip/routeur.json`) ni `CONSTITUTION.md`
  ou `CLAUDE.md` : il le propose par une approbation.
- **Ancienne équipe sous Claude** : archivée à la première mise en route (récupérable dans Paperclip), jamais supprimée.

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

## Dépôt privé

Paperclip clone le dépôt avec le seul jeton rangé dans les secrets de la société (`GITHUB_TOKEN`, ou `GH_TOKEN`,
`PAPERCLIP_GITHUB_TOKEN`) ; il écarte volontairement les accès git du Mac. « Démarrer Aumatly » y range le jeton de
`.env` (`AGENTS_GITHUB_TOKEN`) et le remplace quand il change ; un secret posé à la main dans Paperclip n'est jamais
touché. L'état de la mise en route (`~/.aumatly/equipe.json`) ne garde qu'une empreinte du jeton. Sans jeton, chaque
tâche échoue au clonage (« Configured project workspace is unavailable ») et le lancement le rappelle.

## Commandes à la main

```bash
npm run agents:routeur                    # le routeur seul (Démarrer Aumatly le lance déjà)
npm run agents:paperclip -- --activer     # mise en route ou mise à jour de l'équipe, comme au lancement
npm run agents:paperclip -- --apercu      # ce qu'un import créerait, sans rien créer
npm run agents:paperclip -- --brancher    # le projet d'une société existante travaille sur plan-de-controle
```

`PAPERCLIP_API_URL` (défaut `http://localhost:3100`) désigne un autre Paperclip ; `PAPERCLIP_API_KEY` n'est utile que
pour un Paperclip en mode authentifié ; `AUMATLY_OPENCODE`, `AUMATLY_HERMES` et `AUMATLY_CODEX` imposent un chemin
vers chaque moteur (sinon celui du Mac, ou, pour OpenCode, celui de Paperclip).

## Limites et garde-fous

**Mémoire vive (le vrai plafond d'un Mac de 16 Go).** Le modèle local `qwen3.5:9b-q4_K_M` prend 6,5 Go une fois
chargé avec le contexte de 64K de l'équipe (exigé par Hermes dès 16 Go) ; mesuré le 21 nov. 2026 sur le Mac de 16 Go,
Aumatly arrêté : 15 223 jetons lus en 109 secondes (139 par seconde), puis 15 mots par seconde écrits. S'y ajoutent
Aumatly, Paperclip, macOS et un moteur par agent au travail. Le lancement règle donc tout
d'après la mémoire de l'ordinateur et l'annonce dans le Terminal (`[équipe] Mémoire vive : …`) :

| Mémoire vive | Agents au travail en même temps | Modèle local |
|---|---|---|
| 12 Go ou moins | 1 | `qwen3.5:4b-q4_K_M` (environ 3 Go) |
| 16 Go | 1 | `qwen3.5:9b-q4_K_M` |
| 24 Go | 2 | `qwen3.5:9b-q4_K_M` |
| 32 Go | 3 | `qwen3.5:9b-q4_K_M` |
| plus | 4 | `qwen3.5:9b-q4_K_M` |

**Version GGUF du modèle, nommée explicitement.** Mesuré le 15 nov. 2026 sur le Mac de 16 Go : `qwen3.5:9b` s'y
installe en version MLX (nvfp4) ; avec le contexte de 64K de l'équipe, Ollama occupait 17 Go, soit plus que la mémoire
de l'ordinateur (11,7 Go d'échange disque, plus de 5 minutes pour lire les consignes d'un agent, 11 minutes pour un pas
de travail). La version GGUF (`-q4_K_M`) ne garde la mémoire du contexte que pour ses couches d'attention : 6,5 Go. Le lancement
refait le modèle de l'équipe (`aumatly-local`) quand sa base a changé de format, et le banc d'essai note ses résultats
par modèle de base : un autre modèle se mesure de nouveau.

Un seul agent à la fois jusqu'à 16 Go : mesuré le 15 nov. 2026, deux agents qui se partagent le modèle local attendent
chacun plus de 5 minutes par requête, OpenCode abandonne et recommence sans fin ; seul, un agent attend environ
2 min 30 sa première réponse (lecture de ses consignes, environ 20 000 jetons), puis quelques secondes les suivantes.

**Patience face au modèle local : 30 minutes pour chaque moteur.** Quand l'ordinateur est chargé, la première réponse
peut dépasser 5 minutes ; OpenCode 2 (`headerTimeout`) et Codex (`stream_idle_timeout_ms`) abandonnaient alors à
5 minutes et recommençaient (13 minutes pour le premier pas d'une séance du banc). Le lancement leur donne la même
patience qu'Hermes (`agent.local_stream_stale_timeout`) : 30 minutes (`DELAI_MODELE_LOCAL_MS` dans
`scripts/agents/moteurs.mjs`), pour que le banc compare les moteurs et non leurs délais. Pour OpenCode, le réglage passe
par `OPENCODE_CONFIG_CONTENT` (variable de chaque agent OpenCode) que l'adaptateur de Paperclip fusionne dans la
configuration de chaque séance ; `OPENCODE_ALLOW_ALL_MODELS` évite en plus le « opencode models » lancé avant chaque
séance (un OpenCode de plus en mémoire).

Le garde-fou (`scripts/agents/creneau.mjs`) se place devant chaque moteur : un agent de trop attend qu'un collègue ait fini
au lieu de saturer la mémoire ; un créneau laissé par un programme arrêté est repris. Le routeur n'envoie qu'une
requête à la fois au modèle local ; quand Aumatly démarre Ollama lui-même, Ollama ne garde aussi qu'un modèle chargé.
Dans tous les cas, Ollama libère la mémoire après quelques minutes sans travail. `AUMATLY_AGENTS_SIMULTANES` et
`AUMATLY_MODELE_LOCAL` imposent d'autres valeurs.

**Débit (quotas gratuits, relevés au 15 nov. 2026, ils changent souvent).** Gemini : selon le modèle ; Groq : environ
1 000 requêtes par jour par modèle ; OpenRouter : 20 par minute et 50 par jour sur ses modèles gratuits. Une tâche d'agent
demande des dizaines de requêtes : ces fournisseurs se relaient (un fournisseur occupé ou à court de quota passe la main
au suivant), puis le modèle local prend le relais (environ 10 mots par seconde, plus lent sur les longues consignes). Les modèles gratuits d'OpenRouter changent toutes les quelques semaines : le routeur relit leur liste
toutes les 12 h et ne garde que ceux qui savent appeler des outils, donc un modèle disparu ne bloque plus personne.
GitHub Models (fermé le 30 juillet 2026), Cerebras (carte bancaire exigée), Ollama Cloud (payant à l'usage depuis
novembre 2026) et Mistral (son offre gratuite n'active plus les clés d'API) ne sont plus utilisés.

**À décider par le fondateur (rien n'est fait sans son accord) :**
- **10 $ de crédit OpenRouter** : écarté (budget nul, 15 nov. 2026) ; l'équipe garde les 50 requêtes gratuites par jour
  d'OpenRouter, derrière Gemini et Groq.
- **Un serveur allumé 24 h sur 24** pour que l'équipe travaille Mac éteint (offres gratuites possibles, avec création
  de compte, parfois une carte bancaire en garantie).

**Qualité.** Les modèles gratuits et le modèle local sont moins forts que Claude : les tests, la recette et les
relectures croisées sont le garde-fou ; rien n'entre dans `plan-de-controle` sans eux.
