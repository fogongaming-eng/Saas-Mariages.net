# Architecture IA et coûts — audit du 22 octobre 2026

## État actuel

- **Déterministe d'abord** : parsing, dédoublonnage, routage initial, validations, webhooks, planification et garde-fous sont déjà codés. Les connecteurs Gmail, Google, Telegram, Discord et Mariages.net ne dépendent pas du fournisseur IA.
- **Traçabilité** : les appels d'agents passent par `runAgent` ; les exécutions conservent modèle, jetons, coût, latence et erreurs. L'adaptateur commun choisit Ollama si `OLLAMA_MODEL` est défini, sinon vLLM si `VLLM_MODEL` est défini ; Claude n'est utilisé que si aucun fournisseur local n'est configuré. Un modèle local indisponible entraîne un brouillon déterministe, jamais un basculement payant inattendu.
- **Limites** : l'adaptateur vLLM/OpenAI-compatible est maintenant présent, mais aucun profil de modèle n'a encore passé la suite d'évaluations Aumatly. Les compteurs de ressources GPU/RAM, alertes de seuil et quotas d'usage inclus par abonnement ne sont pas implémentés. Claude externe exige maintenant une activation explicite et des tarifs non nuls pour empêcher tout appel non comptabilisé. Le plafond est évalué sur le coût mesuré après appel et n'est pas encore une réservation atomique du coût maximal : la concurrence peut donc momentanément le dépasser.
- **Qualité** : les évaluations existantes portent principalement sur les brouillons. Les outils, le diagnostic d'erreur et la classification doivent avoir leurs propres cas golden avant de confier ces tâches à un nouveau modèle.

## Hypothèses et coûts variables

Ces scénarios sont des ordres de grandeur, pas une promesse de prix ni de capacité. Hypothèses : 2 appels IA par demande (réponse et éventuelle relance), 2 000 jetons d'entrée et 500 de sortie par appel, sans cache, reprise, tâches longues, taxes ni conversion USD/EUR.

Les tarifs API officiels publiés pour Claude Opus 5.5 sont de 4 $/million de jetons en entrée et 20 $/million en sortie ; pour Sonnet 5.5, 2 $ et 10 $. L'estimation ne vaut que pour ces tarifs et modèles au 22 octobre 2026.

| Scénario | Prestataires × demandes/mois | Appels IA/mois | Jetons entrée/sortie | Sonnet 5.5 API | Opus 5.5 API |
|---|---:|---:|---:|---:|---:|
| Pilote | 10 × 20 | 400 | 0,8 M / 0,2 M | 3,60 $ | 7,20 $ |
| Croissance | 50 × 50 | 5 000 | 10 M / 2,5 M | 45 $ | 90 $ |
| Échelle | 200 × 100 | 40 000 | 80 M / 20 M | 360 $ | 720 $ |

Un GPU RunPod L4 est affiché à 0,59 $/heure. À titre de comparaison, un GPU dédié actif 730 heures/mois revient à environ **431 $/mois**, hors stockage, CPU, réseau, supervision et exploitation. Le coût GPU dépend du temps effectivement facturé, pas du nombre de jetons ; le débit réel doit être mesuré sur le modèle et les prompts retenus.

| Temps GPU facturé | Coût indicatif |
|---:|---:|
| 73 h/mois | 43 $ |
| 219 h/mois | 129 $ |
| 730 h/mois | 431 $ |

Ollama sur l'ordinateur de développement évite une facture d'inférence, mais pas le coût matériel/électricité et ne garantit aucune capacité de production. Un GPU vLLM réservé en permanence est disproportionné au pilote ; un service à la demande réduit l'inactivité, au prix d'une disponibilité/capacité à valider. Aux hypothèses ci-dessus, le point d'équilibre API contre un L4 24/7 est d'environ 23 900 demandes/mois avec Sonnet ou 12 000 avec Opus. Il ne tient pas compte du coût d'exploitation ni des différences de qualité.

Sources consultées le 22 octobre 2026 : [tarifs API Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) et [tarifs GPU RunPod](https://www.runpod.io/pricing). Les prix, modèles, disponibilité et performances changent : revérifier avant achat.

## Solution recommandée

1. Garder les règles et déclencheurs déterministes sans appel de modèle.
2. Développement et installation locale : Ollama, avec évaluation du modèle exact. En production à faible volume, utiliser un modèle économique uniquement pour les tâches non critiques et seulement si les évaluations démontrent une qualité suffisante.
3. L'adaptateur fournisseur commun compatible Ollama et API OpenAI (vLLM auto-hébergé) est implémenté ; l'activer seulement après les évaluations du modèle et du prompt. Garder Claude comme option ciblée pour les tâches où les évaluations justifient le surcoût.
4. Avant toute mise en service payante : tarifs inconnus = refus d'appel externe ; réserver atomiquement le coût maximal estimé dans les plafonds individuels et globaux ; afficher volume externe, coûts, latence, erreurs et alertes.
5. Déployer vLLM seulement après un benchmark représentatif de qualité, jetons/s, concurrence, RAM/VRAM et coût par demande. Comparer GPU réservé et inférence à la demande avant tout engagement fixe.
6. Définir l'usage inclus, les limites de débit et la capacité par abonnement avant de le commercialiser. Pas d'« illimité » : appliquer une politique d'usage équitable et des plafonds techniques visibles.

## Sécurité et limites honnêtes

Un modèle open source ne devient pas fiable pour une décision critique par le seul fait d'être auto-hébergé. Toute sortie structurée reste validée par zod et les garde-fous. Le prix, l'envoi et les décisions engageant le prestataire restent soumis aux règles de la constitution. Les tests d'intégration Gmail/Mariages.net doivent utiliser des comptes de test autorisés et un consentement OAuth explicite ; cette session n'a ni créé de compte tiers ni accédé à une vraie boîte.
