# Équipe d'agents ouverte — conception

Date : 15 novembre 2026. Demande du fondateur (14 nov., 23 h 28 et 23 h 38) : que l'entreprise ne travaille plus « en 1
pour 1 » entre lui et Claude mais « en 1 pour 50 », avec des agents qui suivent leurs tâches en continu ; que le
logiciel gère seul son développement et ne le sollicite que pour une nouvelle tâche ou une nouvelle fonctionnalité ;
que tout cela **sorte de l'abonnement Claude** (« sinon il se retrouve bloqué ») pour pouvoir continuer indéfiniment
sans Claude et y revenir au besoin ; et que les agents **communiquent, se donnent des tâches et partagent leurs
données** pour avancer ensemble vers un but commun : développer Aumatly. Réponses du fondateur (23 h 55) : Mac de
16 Go, clés gratuites OpenRouter et Google AI Studio, l'équipe tourne d'abord sur son Mac, le Décisionnaire recrute
seul jusqu'à 50 agents.

## Constat

- Paperclip (orchestrateur d'agents open source, MIT) est installé sur le Mac du fondateur (`~/.paperclip`), comme
  OpenCode (`~/.opencode`) et Ollama (`~/.ollama`). L'équipe Aumatly existe dans `paperclip/aumatly/` (10 agents,
  format `agentcompanies/v1`), mais tous ses agents passent par Claude Code (`claude_local`) et tout est importé en
  pause.
- Paperclip sait faire travailler des agents sur d'autres moteurs : `opencode_local` (OpenCode, livré avec le serveur
  sur macOS), avec des fournisseurs personnalisés compatibles OpenAI déclarés dans `PAPERCLIP_OPENCODE_PROVIDERS`, qui
  peut se poser dans l'environnement de chaque agent. Les agents s'y coordonnent par tâches (attribution, sous-tâches
  confiées à n'importe quel agent lisible, blocages, relectures), commentaires, documents partagés et versionnés, et
  se réveillent sur attribution, commentaire, passage de relais ou demande de relecture.
- Quotas gratuits (instantané de printemps 2026, à revérifier) : OpenRouter 20 requêtes par minute et 50 par jour
  (1 000 avec 10 $ de crédit) ; Gemini de 20 à 1 500 requêtes par jour selon le modèle. Sur 16 Go, le modèle local de
  code raisonnable est `qwen3.5:9b` (environ 7 Go), lent et plus faible que les modèles en ligne.

## Ce qui est décidé

1. **Le bureau reste Paperclip.** L'organigramme, l'objectif commun, les tâches, les échanges et les documents de
   l'équipe y vivent. Rien n'est réinventé : la coordination de Paperclip est exactement ce que demande le fondateur.
2. **Aucun agent ne dépend de Claude.** Chaque agent passe par OpenCode (`opencode_local`) et par un fournisseur
   unique, `aumatly`, qui pointe vers le **routeur de modèles d'Aumatly** (`scripts/agents/routeur.mjs`, Node sans
   dépendance, sur `127.0.0.1`). Trois classes de modèles : `aumatly/cerveau` (décider, planifier, relire),
   `aumatly/code` (écrire et corriger le code), `aumatly/rapide` (textes, tri, petites tâches).
3. **Le routeur ne bloque jamais.** Pour chaque classe, il essaie dans l'ordre les modèles gratuits en ligne dont la
   clé est présente (Gemini, OpenRouter, puis Mistral, Groq, Cerebras, GitHub Models si le fondateur ajoute leurs
   clés), saute un fournisseur saturé (quota du jour, limite à la minute, panne) pendant le temps indiqué, et finit
   toujours par le modèle local d'Ollama, une requête à la fois pour ne pas écraser le Mac. Claude reste un
   fournisseur possible (clé d'API, jamais l'abonnement), désactivé par défaut : y revenir, c'est ajouter la clé.
   Aucun contenu de requête n'est enregistré ; seuls les compteurs et les pauses des fournisseurs le sont.
4. **Une organisation qui avance ensemble.** Une vingtaine de rôles au départ, en équipes avec un responsable chacune
   (direction, technique, qualité, sécurité, produit, croissance, mémoire de l'équipe). Une compétence commune,
   `aumatly-collaboration`, fixe les règles : demander à un collègue par une sous-tâche ou un passage de relais (une
   simple mention ne réveille personne), partager ce qu'on sait dans les documents de la tâche et, pour ce qui dure,
   dans `docs/equipe/` (mémoire, décisions, carte du code) par une demande de fusion ; demander une relecture avant
   « terminé » ; signaler un blocage avec la personne qui peut le lever.
5. **Le Décisionnaire recrute seul, jusqu'à 50 agents** (la société n'exige plus l'accord du fondateur pour embaucher) :
   il ouvre un poste quand une équipe a plus de travail qu'elle ne peut en faire et met en pause un agent sans travail.
6. **Le fondateur n'est sollicité que pour** une nouvelle fonctionnalité (décision produit) ou ce que la constitution
   lui réserve (sécurité des comptes, autorisations Google, données personnelles, paiement, suppression, prix, textes
   juridiques, publication). Tout le reste avance sans lui.
7. **Qualité avant fusion.** Chaque changement se fait sur une branche `agents/…`, passe les tests (`npm test`,
   `typecheck`, e2e, et la vérification GitHub), puis la relecture d'un autre agent (Qualité, et Sécurité quand c'est
   sensible) avant d'entrer dans `plan-de-controle`.
8. **Tout démarre avec Aumatly.** « Démarrer Aumatly » lance aussi le routeur, s'assure que le modèle local est là
   (téléchargé une fois), démarre Paperclip s'il est installé et met l'équipe à jour. `EQUIPE_AGENTS=pause` dans `.env`
   arrête l'équipe sans rien désinstaller.

## Approches considérées

- **A. Paperclip + OpenCode + routeur de modèles d'Aumatly (retenue)** : garde l'organisation et la coordination de
  Paperclip, change seulement le moteur ; le routeur maison (sans dépendance) assure la bascule entre fournisseurs
  gratuits et le modèle local, ce qu'aucun agent ne fait seul.
- B. Construire notre propre orchestrateur (Temporal + LangGraph déjà dans la pile) : tout le travail de Paperclip à
  refaire (organigramme, tâches, réveils, documents, relectures), des semaines avant le premier agent utile.
- C. Passerelle LiteLLM au lieu du routeur maison : plus complète, mais Python à installer et à tenir à jour sur le
  Mac ; notre besoin (une liste de repli par classe, des pauses sur quota, une file pour le modèle local) tient en un
  fichier Node testé.

## Contraintes

- Budget nul : uniquement des quotas gratuits et le modèle local ; aucun abonnement ni crédit sans accord.
- Les clés sont collées par le fondateur dans `.env` (`AGENTS_OPENROUTER_API_KEY`, `AGENTS_GEMINI_API_KEY`, à défaut
  les clés générales) ; elles ne sont jamais lues ni affichées par un agent.
- Le routeur n'écoute que sur `127.0.0.1` ; un jeton optionnel (`AUMATLY_ROUTEUR_TOKEN`) peut l'exiger.
- Les fondations ne bougent pas : `CONSTITUTION.md` et `CLAUDE.md` priment pour chaque agent ; `AGENTS_DISABLED`
  coupe toujours l'IA du produit ; aucune donnée de couple ni contenu Gmail ne sort de l'application.

## Limites dites franchement

- Le débit dépend des quotas gratuits : avec deux clés, quelques centaines à quelques milliers de requêtes par jour,
  puis le modèle local, lent sur 16 Go. Ajouter des clés gratuites (Mistral, Cerebras, Groq, GitHub Models) multiplie
  la capacité sans coût.
- Sur le Mac, l'équipe ne travaille que quand il est allumé ; un serveur gratuit 24 h sur 24 viendra ensuite.
- Paperclip, OpenCode et les modèles changent vite : le routeur et le script de mise à jour vérifient et disent ce qui
  manque au lieu de supposer.
