# Vision produit et cartographie d'Aumatly

> Référence commune du fondateur, du Décisionnaire et de toute l'équipe d'agents (`docs/AGENTS-PAPERCLIP.md`).
> Les règles dures restent dans `CONSTITUTION.md` et `CLAUDE.md`, qui priment sur ce document ; l'avancement tranche par
> tranche est dans `docs/ROADMAP.md`. Une idée ne devient une décision qu'avec l'accord explicite du fondateur, ajoutée
> avec sa date dans la partie 2.

## 1. Ce qu'Aumatly doit être

Aumatly libère les prestataires du mariage de tout ce qui n'est pas leur métier : demandes, réponses, relances, devis,
agenda, documents. Le logiciel gagne en autonomie grâce à des agents, toujours à l'intérieur de la Constitution.

Trois qualités guident chaque choix :

- **Confiance** : rien d'important ne se fait sans que la personne le sache et l'ait voulu ; tout est tracé ; ce qui est
  risqué est désactivé par défaut.
- **Autonomie de l'utilisateur** : il comprend et maîtrise Aumatly sans appeler le support ; il garde ses outils et ses
  habitudes (Google, Word, Excel, ses modèles).
- **Extensibilité** : un même cœur (comptes, données, permissions, agents) sert le web, l'application installée, le
  téléphone et, demain, les intégrations externes.

Le web n'est pas une version secondaire : une même identité, des permissions cohérentes, des données synchronisées pour
chaque environnement. On ne développe pas plusieurs logiciels indépendants.

## 2. Décisions du fondateur

| Date | Décision | Conséquence |
| --- | --- | --- |
| 21 oct. 2026 | Robot Mariages.net : n'agit qu'après validation, dans la session du prestataire, sur son ordinateur, un envoi à la fois, et s'arrête devant toute vérification humaine. | Inscrit dans `CLAUDE.md` (Interdit). |
| 26 oct. 2026 | Charte sombre du fondateur (« Dark tactile minimalism »). | Couleurs par variables de `app/globals.css`. |
| 1er nov. 2026 | La liaison Google demande toutes les applications en une autorisation ; une case décochée chez Google n'est jamais contournée. | `docs/LIAISON-GOOGLE.md`. |
| 8 nov. 2026 | Refonte de l'expérience (70 % de la valeur perçue) : arrivée automatisée, fondations visuelles, tâches, tableur, e-mails, paramètres, textes. | `docs/superpowers/specs/2026-11-08-refonte-experience-design.md`. |
| 14 nov. 2026 | **Les automatisations à risque ne s'activent que dans les Paramètres** (partie 4). | Fait (chantier 10) : Paramètres › Automatisations, avertissement accepté puis inscrit au Journal, retrait en un clic ; aucune case « Ne plus demander » dans un parcours. |
| 14 nov. 2026 | **Récapitulatif des appels** : facultatif, désactivé par défaut, activé seulement depuis les Paramètres. | Voir partie 5. |
| 14 nov. 2026 | Priorités des nouvelles orientations : workflows d'agents IA et usage complet depuis le navigateur (très haute) ; portail de téléchargement, bibliothèque vidéo, clés API (haute) ; récapitulatif des appels (moyenne) ; conseils pendant l'installation (basse). | Ordre de construction, partie 7. |
| 14 nov. 2026 | Petites attentions et identité sensorielle : calendrier qui écrit un mot à la connexion, page 404 et écran de chargement soignés, mise en place originale et courte, nouvelles icônes, visuels générés, mêmes mécaniques sur toutes les pages (Connexions d'abord). | En cours (chantiers 8 et 9). |
| 14 nov. 2026 | La salutation de l'Accueil se règle dans les Paramètres : le calendrier écrit le mot (par défaut), un texte au-dessus du calendrier, ou rien. | Fait (chantier 8) : Paramètres › Salutation, choix gardé dans ce navigateur tant que le schéma n'intègre pas le travail en cours sur les appels. |
| 14 nov. 2026 | **Les cases du calendrier servent l'animation de bienvenue, et seulement elle** ; le reste du site reste professionnel et clair (pas d'esthétique « tout en cases »). | Mise en route en trois étapes, page introuvable et chargement sobres ; pas d'icônes dessinées en cases. |
| 14 nov. 2026 | Le logo actuel reste en place ; un logo typographique viendra plus tard. | Ne pas toucher au logo d'ici là. |
| 14 nov. 2026 | Le halo violet et cyan qui suivait la souris sur tout le site est retiré. | Fait : la lumière reste au focus et aux états, comme le veut la charte. |
| 14 nov. 2026 | **L'équipe d'agents sort de l'abonnement Claude** et travaille « en 1 pour 50 » : des agents qui se confient leurs tâches, partagent leurs données et avancent ensemble vers un seul but, développer Aumatly ; le fondateur n'est sollicité que pour une nouvelle fonctionnalité ou ce que la constitution lui réserve. Sur son Mac d'abord (16 Go), clés gratuites OpenRouter et Google AI Studio, le Décisionnaire recrute seul jusqu'à 50 agents. | Fait : 21 agents sur OpenCode et le routeur de modèles d'Aumatly (modèles gratuits puis Ollama), lancés et tenus à jour par « Démarrer Aumatly » ; voir `docs/AGENTS-PAPERCLIP.md`. Budget nul : jamais la clé Gemini facturée du produit. |
| 15 nov. 2026 | **Indépendance** : aucune dépendance à un quota commercial, à un crédit gratuit temporaire ni à un plafond d'exécution d'un fournisseur ; modèles aux poids ouverts sur nos machines, Temporal auto-hébergé, chaque composant remplaçable. | Référence : `docs/ARCHITECTURE-INDEPENDANTE.md`. L'équipe d'agents ne requiert plus que l'accès GitHub ; Gemini, Groq et OpenRouter gratuits deviennent des accélérateurs facultatifs. |
| 15 nov. 2026 | Pas de crédit OpenRouter (10 $) : l'équipe tourne sans aucun coût. Les demandes à l'équipe passent par des tâches dans Paperclip ; pas d'interface de développement maison tant que Paperclip (MIT, modifiable) suffit. | Fait : Gemini, Groq et OpenRouter gratuit (50 requêtes par jour) en réglages de base ; Ollama Cloud et Mistral écartés, devenus payants ; voir `docs/AGENTS-PAPERCLIP.md` (« Donner du travail à l'équipe »). |
| 13 déc. 2026 | **Assistant IA d'Aumatly** : les outils métier sont branchés comme serveur d'outils OpenAPI, sans dépendance (pas de SDK MCP pour l'instant) ; Docling pas maintenant ; factures : importer puis brancher l'outil agréé du prestataire, pas de facturation maison ; l'assistant propose d'emblée de se connecter au modèle de l'utilisateur ou d'installer un modèle en local. | `docs/MISSION-BIBLIOTHEQUE-IA.md` (décisions et phase 5). |

## 3. Cartographie

Les familles sont des ensembles de fonctions, pas des applications séparées. État : **fait** (en production sur
`plan-de-controle`), **en cours**, **décidé** (à construire), **idée** (à valider par le fondateur).

| Famille | Module | État | Dépend de | Agents responsables | Priorité |
| --- | --- | --- | --- | --- | --- |
| Business | Demandes, clients, pipeline | fait | Liaison Google | Dev web, Produit & UX | — |
| Business | E-mails triés (libellés Gmail, activité, statistiques) | fait | Liaison Google, `runAgent` | Intégrations Google, Dev web | — |
| Business | Devis, prestations, contrats et acomptes | fait (sans signature électronique) | Catalogue du prestataire | Dev web | — |
| Business | Agenda, tâches, profils d'équipe | fait | Google Agenda | Dev web | — |
| Business | Tableur, Fichiers (Drive), Documents | fait | Google Drive, Sheets, Docs | Intégrations Google | — |
| Intelligence | Statistiques des e-mails, chiffres de l'Accueil | fait | E-mails triés | Dev web | — |
| Transverse | Petites attentions : salutation du calendrier, mise en route en trois étapes, page introuvable et chargement sobres | fait (chantier 8) | Calendrier des e-mails | Produit & UX, Dev web | — |
| Transverse | Cohérence et identité : mêmes surfaces et mêmes gestes partout (Connexions d'abord), icônes professionnelles et claires, visuels | en cours (chantier 9) | Charte | Produit & UX | très haute |
| Intelligence | Rapports hebdomadaires | fait | `runAgent` | Produit & UX | — |
| Intelligence | Recommandations (ce qu'il faut changer pour signer plus) | idée | Rapports, historique | Produit & UX, Croissance | moyenne |
| Agents | `runAgent` tracé et plafonné, arrêt d'urgence | fait | — | Directrice technique, Sécurité | — |
| Agents | Tri Gmail, réponses préparées, relances | fait | `runAgent`, Temporal | Intégrations Google | — |
| Agents | Équipe de développement (Paperclip, hors Claude, 21 agents qui se coordonnent) | fait, démarrée avec Aumatly | Clés gratuites de l'équipe, Ollama, jeton GitHub dans Paperclip, `AGENTS_API_TOKEN` | Décisionnaire | — |
| Agents | Workflows d'agents pour le prestataire (orchestration visible, réglable) | décidé | Centre des automatisations, journal des validations | Directrice technique, Produit & UX | très haute |
| Flow | Identification des appels (Android) et alerte sur l'ordinateur | fait | Adresse https | Dev Android | — |
| Flow | Dossier client glissé vers un autre appareil, choix de ce qu'on envoie, appel repris sur l'ordinateur | idée, prototype en cours chez le fondateur | Appairage des appareils (fait pour Android) | Dev Android, Dev web | haute |
| Flow | Récapitulatif des appels | décidé, désactivé par défaut | Consentement, partie 5 | Dev Android, Sécurité | moyenne |
| Connect | Connecteur local (Discord, Telegram, webhook, Google) | fait | — | Intégrations Google | — |
| Connect | Clés API et webhooks pour les outils externes | décidé | Permissions par clé, journal | Dev web, Sécurité | haute |
| Hub | Centre d'aide dans l'application (articles, demandes d'aide) | fait | — | Support & retours | — |
| Hub | Portail public : téléchargements, tutoriels vidéo, documentation, nouveautés, assistance | décidé | Hébergement public en https | Produit & UX, Croissance | haute |
| Hub | Conseils pendant l'installation, découverte au premier lancement | décidé | Application installée | Produit & UX | basse |
| Bridge | Agent installé sur l'ordinateur (Word, Excel, fichiers, logiciels sans API) | idée | Appairage, centre des automatisations, journal | Directrice technique, Sécurité | à décider |
| Bridge | Document Studio : modèles à zones (PDF, Word, Excel, image) remplis sans improvisation | idée | Moteur documentaire, validation | Dev web | à décider |
| Bridge | Signature électronique (Yousign, DocuSign, Dropbox Sign) | idée | Document Studio | Dev web, Sécurité | à décider |
| Transverse | Journal des validations (qui a lancé, quel agent, quelles données, avant et après, qui a validé, quand) | décidé | `agent_runs` existants | Sécurité & conformité | très haute |
| Transverse | Centre des automatisations dans les Paramètres | fait (chantier 10) : réponses et relances, avertissement versionné, Journal | Journal des validations pour les futures automatisations | Dev web, Sécurité | — |
| Transverse | Cadre juridique (partie 6) | décidé, à rédiger avec un avocat | — | Sécurité & conformité | haute |

## 4. Règle des automatisations (décision du 14 nov. 2026)

1. **Par défaut, chaque action sensible attend une validation** : paiement, signature, envoi d'un document, action dans un
   logiciel installé sur l'ordinateur, envoi à un client.
2. **« Toujours accepter » et « Ne plus jamais demander » ne se règlent que dans les Paramètres**, dans un centre des
   automatisations. Aucun parcours ne propose ce raccourci au moment d'agir : c'est à la personne d'aller le chercher,
   parce que cela comporte un risque. Seule exception : au moment de relier un logiciel installé sur l'ordinateur, son
   autorisation peut être proposée sur place.
3. **Activer une automatisation est un acte délibéré** : le risque est expliqué en clair, l'activation est confirmée,
   enregistrée dans le journal des validations (qui, quand, quoi), visible là où l'automatisation agit, et se retire en
   un clic.
4. **Responsabilité** : en activant une automatisation, l'utilisateur prend l'initiative et accepte que l'IA puisse se
   tromper sur ce périmètre. Les conditions d'utilisation le diront, dans les limites de la loi : cette acceptation ne
   décharge pas Aumatly de ses propres obligations (partie 6).
5. **La Constitution reste au-dessus** : ce qu'elle interdit ne devient pas automatisable par un réglage (prix fixé par
   l'IA, envoi Mariages.net sans validation de chaque envoi, envoi, archivage ou suppression d'e-mails du prestataire).
   Ouvrir l'un de ces cas demande d'abord une décision du fondateur qui modifie la Constitution.
6. **Les fondations ne bougent pas** : clé d'idempotence, filtre `team_id`, trace de chaque exécution, arrêt d'urgence
   `AGENTS_DISABLED`.

## 5. Appels : trois fonctions à ne pas confondre

| Fonction | État | Règle |
| --- | --- | --- |
| Identification de l'appelant | fait | Aucun ajout aux contacts ; numéros inconnus effacés après 24 h (`docs/IDENTIFICATION-APPELS.md`). |
| Enregistrement audio | idée | Implications juridiques propres (consentement des deux parties) : à valider avec un avocat avant toute conception. |
| Transcription et récapitulatif | décidé, désactivé par défaut | Activation volontaire dans les Paramètres ; indication visible pendant qu'elle est active ; ce qui est traité, où et combien de temps, expliqué ; données supprimables. |

## 6. Cadre juridique (à rédiger avec un avocat du numérique)

Documents prévus : conditions générales d'utilisation ; conditions générales de vente ; politique d'utilisation de l'IA ;
accord de traitement des données (sous-traitants, sécurité, conservation) ; politique d'utilisation acceptable ;
conditions des agents installés sur l'ordinateur ; conditions des signatures électroniques.

Principes retenus :

- Répartir clairement les responsabilités (informations fournies, configurations, validations), sans clause
  d'exonération générale : une clause qui viderait l'obligation essentielle d'Aumatly de sa substance ne tiendrait pas
  (points à faire vérifier : articles 1170 et 1171 du Code civil, L442-1 du Code de commerce entre professionnels,
  L212-1 du Code de la consommation si un consommateur utilise le service).
- La validation humaine se prouve : le journal des validations conserve versions, avertissements affichés, auteur et
  date de chaque validation, avec une durée de conservation et des droits d'accès définis.
- Une validation interne n'est jamais présentée comme une signature électronique.
- Règlement européen sur l'IA : les obligations de transparence de l'article 50 s'appliquent depuis le 2 août 2026 ;
  documenter les capacités, les limites et la supervision des agents.

## 7. Ordre de construction

Ne pas tout développer en même temps : d'abord ce dont tout le reste dépend.

1. Petites attentions (fait, chantier 8), puis identité sensorielle et cohérence des pages (en cours, chantier 9).
2. Centre des automatisations dans les Paramètres (fait, chantier 10), puis journal des validations complet dès que le
   schéma peut évoluer (travail du fondateur sur les appels intégré).
3. Workflows d'agents pour le prestataire.
4. Portail public (téléchargements, tutoriels, documentation) dès qu'Aumatly est en ligne en https.
5. Clés API et webhooks.
6. Flow entre appareils, à partir du prototype du fondateur.
7. Document Studio, puis l'agent installé sur l'ordinateur, puis la signature électronique — après la décision du
   fondateur sur l'étendue de l'agent (Word et Excel seulement, ou agent universel construit pas à pas).

## 8. Questions ouvertes pour le fondateur

- Agent installé sur l'ordinateur : Word et Excel seulement, ou agent universel construit progressivement ?
- Appel repris sur l'ordinateur : un appel téléphonique classique ne se transfère pas tel quel vers un ordinateur ;
  faut-il passer par un renvoi d'appel, une ligne internet (VoIP) ou la seule reprise du dossier pendant l'appel ?
- Enregistrement audio des appels : à exclure, ou à étudier avec un avocat ?
