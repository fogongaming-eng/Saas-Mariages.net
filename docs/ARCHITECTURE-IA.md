# Architecture IA et coûts — audit du 22 octobre 2026

## État actuel

- **Déterministe d'abord** : parsing, dédoublonnage, routage initial, validations, webhooks, planification et garde-fous sont déjà codés. Les connecteurs Gmail, Google, Telegram, Discord et Mariages.net ne dépendent pas du fournisseur IA.
- **Traçabilité** : les appels d'agents passent par `runAgent` ; les exécutions conservent modèle, jetons, coût, latence et erreurs. L'adaptateur commun choisit Ollama si `OLLAMA_MODEL` est défini, sinon vLLM si `VLLM_MODEL` est défini ; Claude n'est utilisé que si aucun fournisseur local n'est configuré. Un modèle local indisponible entraîne un brouillon déterministe, jamais un basculement payant inattendu.
- **Limites** : Qwen 3 14B était en dépassement de délai parce que son mode de réflexion était actif ; le mode sans réflexion est maintenant envoyé pour Qwen 3, et le cas golden 001 repasse seul. La suite complète reste nécessaire avant validation production. Les outils, le diagnostic d'erreur et la classification n'ont pas encore leurs propres cas golden. Les compteurs GPU/RAM et alertes de seuil ne sont pas implémentés. Le quota mensuel du forfait s'applique maintenant également aux modèles locaux, avec réservation atomique et libération en cas d'échec. Claude externe exige une activation explicite et des tarifs non nuls. Son budget est contrôlé après l'appel, sans réservation atomique du coût maximal : la concurrence peut le dépasser.
- **Qualité** : les évaluations existantes portent principalement sur les brouillons. Les outils, le diagnostic d'erreur et la classification doivent avoir leurs propres cas golden avant de confier ces tâches à un nouveau modèle.

## Hypothèses et coûts variables

Ces scénarios sont des ordres de grandeur, pas une promesse de prix ni de capacité. Faible = 5 demandes/prestataire/mois, modéré = 20, intensif = 100. Hypothèses : 2 appels IA par demande (réponse et éventuelle relance), 2 000 jetons d'entrée et 500 de sortie par appel, sans cache, reprise, tâches longues, taxes ni conversion USD/EUR. Cela surestime le volume si une demande ne nécessite pas de relance, mais n'inclut pas la classification IA éventuelle.

Les tarifs API publiés consultés le 22 octobre 2026 pour Claude Opus 5.5 sont de 4 $/million de jetons en entrée et 20 $/million en sortie ; pour Sonnet 5.5, 2 $ et 10 $. Les montants sont calculés avant remises de cache.

| Clients | Demandes/client/mois | Demandes/mois | Appels IA/mois | Sonnet 5.5 API | Opus 5.5 API |
|---:|---:|---:|---:|---:|---:|
| 10 | 5 (faible) | 50 | 100 | 0,90 $ | 1,80 $ |
| 10 | 20 (modéré) | 200 | 400 | 3,60 $ | 7,20 $ |
| 10 | 100 (intensif) | 1 000 | 2 000 | 18 $ | 36 $ |
| 100 | 5 (faible) | 500 | 1 000 | 9 $ | 18 $ |
| 100 | 20 (modéré) | 2 000 | 4 000 | 36 $ | 72 $ |
| 100 | 100 (intensif) | 10 000 | 20 000 | 180 $ | 360 $ |
| 1 000 | 5 (faible) | 5 000 | 10 000 | 90 $ | 180 $ |
| 1 000 | 20 (modéré) | 20 000 | 40 000 | 360 $ | 720 $ |
| 1 000 | 100 (intensif) | 100 000 | 200 000 | 1 800 $ | 3 600 $ |
| 10 000 | 5 (faible) | 50 000 | 100 000 | 900 $ | 1 800 $ |
| 10 000 | 20 (modéré) | 200 000 | 400 000 | 3 600 $ | 7 200 $ |
| 10 000 | 100 (intensif) | 1 000 000 | 2 000 000 | 18 000 $ | 36 000 $ |

Le total de jetons d'entrée/sortie se calcule en multipliant les appels par 2 000/500 (par exemple, 10 clients en usage modéré = 0,8 M/0,2 M). Un GPU RunPod L4 est affiché à 0,59 $/heure ; un GPU dédié actif 730 heures/mois revient à environ **431 $/mois**, hors stockage, CPU, réseau, supervision et exploitation. Cette comparaison ne prouve pas qu'un seul L4 peut servir la charge : le débit, la concurrence, la VRAM réellement disponible pour Qwen 14B et le nombre de réplicas requis doivent être mesurés.

| Temps GPU facturé | Coût indicatif |
|---:|---:|
| 73 h/mois | 43 $ |
| 219 h/mois | 129 $ |
| 730 h/mois | 431 $ |

Ollama sur l'ordinateur de développement évite une facture d'inférence, mais pas le coût matériel/électricité et ne garantit aucune capacité de production. Un GPU vLLM réservé en permanence est disproportionné au pilote ; un service serverless ou une API d'inférence gérée évite de payer le GPU à vide, mais son prix dépend du fournisseur et doit être obtenu à partir de son tarif réel. Au tarif indicatif d'un L4 24/7, le seuil arithmétique d'équilibre face à l'API est d'environ 23 900 demandes/mois avec Sonnet ou 12 000 avec Opus (deux appels IA par demande). Ce seuil ignore la capacité, l'exploitation, la disponibilité et les différences de qualité ; il ne constitue donc pas un seuil de migration à lui seul. Les API des connecteurs (Google, messagerie, etc.) et leur infrastructure sont des coûts distincts de l'inférence IA.

Sources consultées le 22 octobre 2026 : [tarifs API Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) et [tarifs GPU RunPod](https://www.runpod.io/pricing). Les prix, modèles, disponibilité et performances changent : revérifier avant achat.

## Solution recommandée

1. Garder les règles et déclencheurs déterministes sans appel de modèle.
2. Développement : Ollama + Qwen 3 14B, avec réflexion désactivée pour éviter le dépassement de délai sur les brouillons structurés. Le premier cas golden repasse ; exécuter toute la suite et mesurer classification, JSON, outils et diagnostic avant de déclarer le modèle prêt. En attendant, les tâches critiques restent déterministes ou exigent une validation humaine.
3. L'adaptateur fournisseur commun compatible Ollama et API OpenAI (vLLM auto-hébergé) est implémenté ; l'activer seulement après les évaluations du modèle et du prompt. Garder Claude comme option ciblée pour les tâches où les évaluations justifient le surcoût.
4. Avant toute mise en service payante : tarifs inconnus = refus d'appel externe ; réserver atomiquement le coût maximal estimé dans les plafonds individuels et globaux ; afficher volume externe, coûts, latence, erreurs et alertes.
5. Déployer vLLM seulement après un benchmark représentatif de qualité, jetons/s, concurrence, RAM/VRAM et coût par demande. Comparer GPU réservé et inférence à la demande avant tout engagement fixe.
6. Préférer les règles déterministes pour les déclencheurs, validations et actions répétitives. Les réponses IA utilisent maintenant le compteur mensuel du forfait quel que soit le fournisseur ; le compteur local et sa libération sur échec sont couverts par tests. Définir aussi les limites de débit et la capacité d'infrastructure avant commercialisation. Ne pas annoncer « illimité ».

## Sécurité et limites honnêtes

Un modèle open source ne devient pas fiable pour une décision critique par le seul fait d'être auto-hébergé. Toute sortie structurée reste validée par zod et les garde-fous. Le prix, l'envoi et les décisions engageant le prestataire restent soumis aux règles de la constitution. Les tests d'intégration Gmail/Mariages.net doivent utiliser des comptes de test autorisés et un consentement OAuth explicite ; cette session n'a ni créé de compte tiers ni accédé à une vraie boîte.
