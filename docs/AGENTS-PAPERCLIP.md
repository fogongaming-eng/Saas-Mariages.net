# Équipe d'agents Aumatly (Paperclip, hors Claude)

Aumatly est développé en continu par une équipe d'agents IA qui écoute les prestataires, décide, développe, teste,
relit et livre. Elle travaille dans **Paperclip** (orchestrateur d'agents open source) sur le Mac du fondateur,
**sans l'abonnement Claude** (décision du fondateur, 14 nov. 2026) : chaque agent passe par **OpenCode** et par le
**routeur de modèles d'Aumatly**, qui enchaîne des modèles gratuits en ligne puis le modèle local d'**Ollama**. Avec
Ollama installé, elle ne s'arrête donc jamais faute de quota, et elle ne coûte rien. Elle travaille sur une copie du dépôt clonée par
Paperclip, à partir de la branche `plan-de-controle` (la version réelle), jamais dans le dossier du fondateur.

## Mettre en route (une fois)

1. **Double-cliquer sur « Configurer l'équipe d'agents »** (dans le dossier d'Aumatly, à côté de « Démarrer
   Aumatly »). L'assistant ouvre chaque page dans le navigateur et dit quoi cliquer ; on crée la clé, on la copie, on
   revient et on appuie sur Entrée : il la vérifie auprès du service et la range dans `.env`, sans jamais l'afficher, puis
   vide le presse-papiers. Cinq réglages, gratuits et sans carte bancaire (« p » passe un réglage, à reprendre plus tard
   en relançant l'assistant) :
   - **Google AI Studio** (`AGENTS_GEMINI_API_KEY`) : une clé créée dans un **nouveau projet**, donc sans facturation.
     La clé Gemini du produit (`GEMINI_API_KEY`, facturée) est refusée.
   - **Ollama Cloud** (`AGENTS_OLLAMA_API_KEY`) : grands modèles ouverts (gpt-oss 120B) sur les serveurs d'Ollama, une
     requête à la fois, quotas par session de 5 h et par semaine.
   - **Groq** (`AGENTS_GROQ_API_KEY`, environ 1 000 requêtes par jour) et **Mistral** (`AGENTS_MISTRAL_API_KEY`,
     crédits gratuits chaque mois).
   - **GitHub** (`AGENTS_GITHUB_TOKEN`) : formulaire prérempli (contenu et demandes de fusion en écriture, un an) ; il
     reste à choisir le dépôt `Saas-Mariages.net`. Le lancement range ce jeton dans les secrets de Paperclip
     (`GITHUB_TOKEN`), où Paperclip le cherche pour cloner le dépôt privé, et le remplace s'il change.
   - En option : **OpenRouter** (`AGENTS_OPENROUTER_API_KEY`), modèles « :free » seulement, 50 requêtes par jour sans
     crédit : un appoint, plus un pilier.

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
  modèle avec un contexte de 32 768 jetons, nécessaire aux consignes et aux outils d'un agent) ;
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

Trois classes, chacune avec sa liste de repli (`paperclip/routeur.json`) : `cerveau` (décider, planifier, relire),
`code` (écrire et corriger), `rapide` (textes, tri). Le routeur essaie les modèles gratuits dont une clé d'équipe est
présente, met en pause un fournisseur saturé le temps qu'il indique (jusqu'au lendemain pour un quota du jour), et
finit toujours par le modèle local, une requête à la fois pour ne pas écraser le Mac. Aucun contenu de requête n'est
enregistré. État en direct : http://127.0.0.1:4141/sante.

Claude reste possible, jamais par l'abonnement : clé d'API `AGENTS_ANTHROPIC_API_KEY` et `"actif": true` pour le
fournisseur `claude` dans `paperclip/routeur.json`. C'est payant à l'usage : votre décision.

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
pour un Paperclip en mode authentifié ; `AUMATLY_OPENCODE` impose un chemin vers OpenCode (sinon celui du Mac,
`~/.opencode/bin/opencode`, ou celui de Paperclip).

## Limites et garde-fous

**Mémoire vive (le vrai plafond d'un Mac de 16 Go).** Le modèle local `qwen3.5:9b` prend environ 8,4 Go une fois
chargé ; s'y ajoutent Aumatly, Paperclip, macOS et un OpenCode par agent au travail. Le lancement règle donc tout
d'après la mémoire de l'ordinateur et l'annonce dans le Terminal (`[équipe] Mémoire vive : …`) :

| Mémoire vive | Agents au travail en même temps | Modèle local |
|---|---|---|
| 12 Go ou moins | 1 | `qwen3.5:4b` (environ 3 Go) |
| 16 Go | 2 | `qwen3.5:9b` |
| 24 Go | 3 | `qwen3.5:9b` |
| 32 Go | 4 | `qwen3.5:9b` |
| plus | 6 | `qwen3.5:9b` |

Le garde-fou (`scripts/agents/creneau.mjs`) se place devant OpenCode : un agent de trop attend qu'un collègue ait fini
au lieu de saturer la mémoire ; un créneau laissé par un programme arrêté est repris. Le routeur n'envoie qu'une
requête à la fois au modèle local ; quand Aumatly démarre Ollama lui-même, Ollama ne garde aussi qu'un modèle chargé.
Dans tous les cas, Ollama libère la mémoire après quelques minutes sans travail. `AUMATLY_AGENTS_SIMULTANES` et
`AUMATLY_MODELE_LOCAL` imposent d'autres valeurs.

**Débit (quotas gratuits, relevés au 15 nov. 2026, ils changent souvent).** Gemini : selon le modèle ; Ollama Cloud :
une requête à la fois, quotas par session de 5 h et par semaine ; Groq : environ 1 000 requêtes par jour ; Mistral :
crédits du mois ; OpenRouter (facultatif) : 20 par minute et 50 par jour sur ses modèles gratuits. Une tâche d'agent
demande des dizaines de requêtes : ces fournisseurs se relaient (un fournisseur occupé ou à court de quota passe la main
au suivant), puis le modèle local prend le relais (environ 10 mots par seconde, plus lent sur les longues consignes). Les modèles gratuits d'OpenRouter changent toutes les quelques semaines : le routeur relit leur liste
toutes les 12 h et ne garde que ceux qui savent appeler des outils, donc un modèle disparu ne bloque plus personne.
GitHub Models (fermé le 30 juillet 2026) et Cerebras (carte bancaire exigée) ne sont plus utilisés.

**À décider par le fondateur (rien n'est fait sans son accord) :**
- **10 $ de crédit OpenRouter** : écarté (budget nul, 15 nov. 2026) ; Ollama Cloud, Groq et Mistral, gratuits, le
  remplacent.
- **Un serveur allumé 24 h sur 24** pour que l'équipe travaille Mac éteint (offres gratuites possibles, avec création
  de compte, parfois une carte bancaire en garantie).

**Qualité.** Les modèles gratuits et le modèle local sont moins forts que Claude : les tests, la recette et les
relectures croisées sont le garde-fou ; rien n'entre dans `plan-de-controle` sans eux.
