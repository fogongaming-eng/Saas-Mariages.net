# Rapport de validation : portail unifié, phase 0

> 7 déc. 2026, Claude. Suite de `docs/ARCHITECTURE_MIGRATION_AUMATLY.md` (partie 8, phase 0).
> Tout ce qui est marqué « testé » l'a été réellement, dans un essai complet dans l'espace de travail de Claude :
> - le vrai lanceur `scripts/agents/portail.mjs` ;
> - le moteur OpenWebUI 0.13.4 ;
> - l'interface Aumatly compilée ;
> - Aumatly (Next.js) en mode développement, comme sur le Mac ;
> - Chrome piloté par Playwright ;
> - les données du compte de démonstration d'Aumatly (`SEED_DEMO=1`).
>
> **8 déc. au matin : interrupteur activé sur le Mac du fondateur** (`AUMATLY_PORTAIL_UNIFIE=1`,
> `ADMIN_EMAILS=fogon.gaming@gmail.com`) ; premier lancement avec ses vrais comptes à suivre, voir la mise à jour
> ci-dessous.

## Mise à jour du 8 déc. 2026, matin : portail activé, ouverture directe, listes sans sous-catégories

Retour du fondateur : « cette version est bien mieux », pas de sous-catégories Aujourd'hui, Hier, 30 derniers jours ;
Répondu et Perdu un peu plus foncés ; il ne pouvait pas voir le site (le lanceur n'ouvrait que l'ancienne interface,
portail coupé dans `.env`). Fait :

- **Activation sur le Mac** : `AUMATLY_PORTAIL_UNIFIE=1` et `ADMIN_EMAILS` (adresse confirmée par le fondateur)
  ajoutés au `.env` ; nouvelle interface livrée dans `~/Claude/outils/open-webui-aumatly/build` (version de la nuit
  archivée).
- **Lanceur** (`scripts/demarrer.mjs`, `scripts/portail/demarrage.mjs`) : en portail unifié, la nouvelle interface
  démarre avec l'application, sans attendre Paperclip ni l'équipe d'agents (qui ne la relance pas), et s'ouvre seule
  dans le navigateur quand elle et l'application répondent ; si elle échoue, l'ancienne s'ouvre, comme avant.
- **Connexion Google depuis le portail** : la porte d'entrée pose `x-forwarded-host` ; l'origine du portail voyage
  signée dans le témoin de connexion et la fin de connexion y ramène (accueil, ou page de connexion en cas d'échec).
  Seules les origines déclarées du portail sont acceptées (pas de redirection ouverte).
- **Interface** : discussions, conversations avec l'équipe d'agents et page Demandes en une seule liste, sans
  sous-catégories de période ; Répondu et Perdu un cran plus sombres en thème sombre (libellé et glyphe).

Vérifié : parcours **86 contrôles sur 86** (5 nouveaux : listes sans sous-catégories, première discussion collée au
titre comme dans « Activité », libellés et glyphes de Répondu et Perdu plus sombres que Signé) ; témoin de connexion
Google vérifié de bout en bout par la porte d'entrée (origine du portail retenue par la porte, pas en accès direct, ni
avec un en-tête forgé ; retour d'échec vers la bonne interface) ; tests unitaires du lanceur et du retour.

## Mise à jour du 8 déc. 2026 : couleurs d'origine, discussions en bas de la barre latérale

Retour du fondateur sur la version du 7 au soir : couleurs moins bonnes qu'avant, barre latérale mal organisée,
interface trop éloignée d'Open WebUI, discussions à mettre tout en bas. Corrigé (détail : `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`,
partie 6 bis) : couleurs d'origine d'Open WebUI (douze fichiers d'Open WebUI redevenus identiques à l'original) ;
discussions avec les clients tout en bas, au format exact de la liste des conversations d'Open WebUI (groupes par
période, mêmes lignes, aperçu au survol) ; sections inutiles à un prestataire masquées quand elles sont vides.

Vérifié : parcours **81 contrôles sur 81** (ordre des sections de la barre latérale, ligne de discussion mesurée
identique à une ligne de conversation native — taille de texte, hauteur, marges, arrondi, couleur —, aperçu au survol,
aucune teinte prune restante, statuts gris, parcours réel de la pastille, fiche, statistiques, supervision, isolation,
16 contrôles de débordement à 1440, 1024, 768 et 390 px).

## Mise à jour du 7 déc. 2026, soir : finalisation (barre latérale, statuts, conversations, statistiques)

Demande du fondateur : icônes approximatives, haut de la barre latérale mal agencé, bleu hors charte, statuts trop
voyants, bulles d'IA pour des échanges humains, graphiques décevants, textes d'explication sur l'IA. Détail des
composants repris et adaptés : `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`, partie 6.

**Ce qui a changé**

| Avant | Maintenant |
| --- | --- |
| Icônes de barre latérale dessinées à la main | Tracés Iconoir exacts (la bibliothèque des icônes de la barre latérale d'Open WebUI), même épaisseur de trait que les icônes natives |
| Bleu d'Open WebUI (pastilles, focus, violet bleuté) | Palette tirée du logo : prune et or ; aucune couleur bleue calculée (vérifié dans la barre latérale, les statistiques, la supervision) |
| « Nouvelle conversation » sur deux lignes, raccourci affiché | Libellés sur une ligne ; « Nouvelle demande » pour un prestataire, sans indication de raccourci trompeuse |
| Pastilles de statut colorées | Glyphe des statuts de dossiers d'Open WebUI + libellé gris ; prune seulement pour les dossiers en cours, gris pour répondu, signé, perdu |
| Pas de liste de conversations | Section « Messagerie » : clients récents, pastille de nouveau message, aperçu, « À répondre » ; la pastille s'éteint à l'ouverture (`leads.last_viewed_at`) et se rallume quand le client répond |
| Fiche en bulles de discussion avec l'IA | Messagerie humaine (mesures des canaux d'Open WebUI) : client à gauche, vous à droite, séparateurs de jour, longs messages repliés, pièces jointes, devis en cartes ; panneau Profil, Devis, Documents, Tâches |
| Zone de réponse avec le brouillon de l'agent et des explications | Zone neutre « Répondre à … » qui mène à la fiche complète (brouillon prêt, envoi inchangé) |
| — | Page Statistiques : demandes par source avec la période précédente, délai de première réponse, devis envoyés, signatures, sources, statuts |

**Vérifié** (essai complet dans l'espace de travail de Claude, thème sombre, même montage que plus bas) :

- parcours de la finalisation : **78 contrôles sur 78** (`captures-validation/resultats3.json`), dont 16 « pas de
  débordement » (demandes, fiche, statistiques, supervision à 1440, 1024, 768 et 390 px) ;
- parcours réel de bout en bout : une réponse du client ajoutée dans l'ancienne fiche allume la pastille dans la
  barre latérale et remonte la conversation en tête ; l'ouvrir l'éteint, côté interface et côté Aumatly ;
- mesures du DOM identiques à Open WebUI : nom et heure d'un message (vrai canal ↔ fiche), onglets des analyses
  (analyses natives ↔ statistiques) ;
- audit fonctionnel de l'ensemble du SaaS : **51 contrôles sur 51** (`captures-validation/audit.json`) — les 37
  adresses de l'ancienne interface en prestataire et l'espace fondateur se chargent sans erreur ; 72 liens internes de
  ces pages et 27 liens de la nouvelle interface, aucun lien mort ; tâches : créée pour un client, terminée, retrouvée
  depuis la fiche de la demande et ouverte depuis son lien ; l'espace fondateur reste fermé au prestataire ;
- isolation : un autre prestataire n'a ni conversation, ni statistique, ni droit de marquer lue une conversation
  d'un autre espace (404) ;
- aucune erreur dans la console ;
- SaaS, sur la branche poussée (`plan-de-controle` + ces commits, sans le travail non commité des autres sessions) :
  `npm test` 742 tests, 0 échec (9 ignorés par la suite elle-même) ; `npm run typecheck` sans erreur ; parcours
  Playwright du dépôt (`npm run e2e`, ordinateur 1366 px et téléphone 390 px, version de production) : 49 réussis,
  1 ignoré par la suite elle-même, 0 échec. Sur la copie du Mac avec ce travail non commité : 791 tests,
  0 échec, `next build` réussi, et 5 erreurs de type dans `tests/banc-modeles.test.ts` (fichier d'une autre session) ;
- interface : compilation réussie ; ESLint et `svelte-check` sans erreur sur les fichiers Aumatly et sur les lignes
  retouchées des fichiers d'Open WebUI (Open WebUI garde ses propres erreurs de type, environ 5 400, inchangées).

**Problèmes trouvés pendant la finalisation, corrigés**

| # | Problème | Correctif |
| --- | --- | --- |
| 14 | La pastille de la liste des demandes restait éteinte alors que celle de la barre latérale était allumée : dans une liste de sélection, Drizzle écrit les colonnes sans le nom de la table, et la sous-requête comparait l'identifiant du message au lieu de celui de la demande. | Colonnes qualifiées à la main (`nonLueSql`), test qui couvre ce cas. |
| 15 | Heure d'ouverture écrite par Node (UTC) et heure des messages écrite par Postgres (`now()`, fuseau de la session) : sur une base au fuseau de Paris, une réponse pouvait rester « lue » pendant une heure. | L'ouverture est datée par la base (`now()`), comme les messages. |
| 16 | Le lien d'une tâche ne l'ouvrait pas quand elle était confiée à quelqu'un d'autre. | Portée « équipe », comme dans l'ancienne fiche. |
| 17 | Deux agents de la même couleur dans la supervision (couleurs tirées d'une empreinte du nom). | Couleurs attribuées par ordre des agents : aucune collision jusqu'à huit agents. |
| 18 | Dates courtes à l'anglaise (« déc. 6 », « 12/7 ») dans les listes et les courbes d'Open WebUI. | Jour et mois dans l'ordre de la langue ; traductions de « Aujourd'hui à », « Hier à ». |

**Reste à faire, dit franchement**

- Répondre et faire un devis se font encore dans l'ancienne fiche : la zone de réponse y mène. Migrer l'envoi
  (e-mail Gmail, messagerie Mariages.net) est la prochaine tranche ; la rédaction automatique ne change pas.
- Les pièces jointes ne sont pas stockées par Aumatly : on voit leur nom, un clic ouvre l'e-mail dans Gmail.
  Une pièce jointe reçue par la messagerie Mariages.net (sans e-mail) n'apparaît pas.
- La courbe du délai de réponse reste pauvre tant qu'il y a peu de réponses sur la période (elle s'affiche à partir
  de deux jours avec des réponses).
- Rien n'a encore tourné sur le Mac avec vos vrais comptes : l'interrupteur `AUMATLY_PORTAIL_UNIFIE` est coupé.
- La migration 0037 s'appliquera au prochain démarrage d'Aumatly (toutes les conversations existantes comptent alors
  comme lues).

## Mise à jour du 7 déc. 2026, après-midi : reconstruction sur les composants d'OpenWebUI

Le fondateur a refusé la version du matin : les pages Aumatly étaient des mises en page propres, posées dans
OpenWebUI, et les captures étaient en thème clair. Tout est refait à partir des vrais composants d'OpenWebUI 0.13.4.
Inventaire, fichier par fichier, et analyse de licence : `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`.

**Ce qui a changé**

| Avant (matin) | Maintenant |
| --- | --- |
| Navigation Aumatly maison en tête de la barre latérale | Registre natif des éléments épinglés (Accueil, Demandes, Supervision, à côté de Notes), section repliable native « Activité », pastilles de non-lus des canaux, épingles du menu utilisateur |
| Pages hors du système d'onglets | Onglets de page d'OpenWebUI, comme Notes et l'espace de travail |
| Liste des demandes maison | Page Notes : en-tête, recherche, filtres, groupes par période, lignes, menu de ligne, chargement continu |
| Fiche maison | Page de discussion (bulles, zone de saisie) et panneau latéral des notes |
| — | Supervision des agents de l'espace : graphique d'usage, tableau, liste des exécutions, chronologie d'exécution d'OpenWebUI |
| — | Onglet « Aumatly » dans la fenêtre Réglages |
| Thème clair par défaut, logo et nom d'OpenWebUI | Thème sombre par défaut ; nom et logo d'Aumatly (exception des 50 utilisateurs de la licence) |

**Vérifié** (essai complet dans l'espace de travail de Claude, même montage que ci-dessous, thème sombre) :

- 79 contrôles sur 79 dans Chrome (`captures-validation/resultats.json`), dont 28 contrôles « pas de débordement » sur 7 écrans à
  1440, 1024, 768 et 390 px ;
- mesures du DOM, page native ↔ page Aumatly, toutes identiques (position, taille, police, couleur, rayon, marges) :
  barre latérale, élément épinglé, titre de page, recherche, ligne de liste, titre de ligne, libellé de période
  (Notes ↔ Demandes), bulle, zone de saisie, colonne de messages (discussion ↔ fiche). Valeurs dans
  `captures-validation/mesures.json` ;
- planches côte à côte : `~/Claude/outils/open-webui-aumatly/captures-validation/planches/` ;
- isolation : un second prestataire ne voit ni les demandes ni les exécutions d'agents de l'autre espace (404) ;
- aucune erreur dans la console ;
- tests du SaaS (`npm test`) : 785 tests, 0 échec, 9 ignorés par la suite elle-même ; `tsc` : aucune erreur nouvelle.

**Données de la supervision dans l'essai** : la démonstration n'a pas d'exécution d'agent et l'essai tourne sans clé
d'IA. 56 exécutions d'essai ont été enregistrées dans la base de l'essai, au format exact de `runAgent`. Sur le Mac,
la page lit les vraies exécutions de chaque espace.

**Problèmes trouvés pendant la reconstruction, corrigés**

| # | Problème | Correctif |
| --- | --- | --- |
| 9 | Dans un sous-menu (« Changer le statut »), choisir une valeur ne fermait pas le menu : le clic suivant, ailleurs, ne servait qu'à le fermer. Le sous-menu est rendu hors du menu parent. | Le menu se ferme au choix (`DemandeMenu.svelte`). |
| 10 | La fenêtre de détail d'une exécution ne se fermait pas avec Échap : elle s'ouvrait sur un indicateur de chargement, sans élément focalisable, et le piège de focus de `Modal.svelte` échouait. | En-tête et bouton Fermer présents dès l'ouverture. |
| 11 | 22 textes des analyses d'OpenWebUI sans traduction française (« All models », « Execution timeline »…). | Traductions ajoutées dans `fr-FR`. |
| 12 | Le graphique d'usage parle de « modèles » ; ici, ce sont des agents. | Libellés facultatifs ajoutés à `UsageChart.svelte` (« Tous les agents ») ; rien ne change pour OpenWebUI. |
| 13 | Au premier chargement (serveur froid), Accueil et Demandes n'apparaissaient dans la barre latérale qu'après la lecture de la session. | Un module sans restriction s'affiche tout de suite ; seuls les modules réservés (Supervision, Espace fondateur) attendent la session. |

**Reste à faire** : voir les parties 2 et 3 ci-dessous (inchangées). La supervision est en lecture seule ; arrêter un
agent ou changer son profil reste au fondateur, dans le plan de contrôle.

## Résumé

- **Livré** : la porte d'entrée (une adresse, un compte), l'API métier du portail, la navigation Aumatly dans la
  barre latérale d'OpenWebUI, et les pages Accueil, Demandes et fiche d'une demande. Le tout est derrière
  l'interrupteur `AUMATLY_PORTAIL_UNIFIE=1`.
- **Vérifié** :
  - 44 contrôles sur 44 dans le navigateur, aux largeurs 1440, 1024, 768 et 390 px ;
  - suite complète `npm test` : 780 tests, 0 échec, 9 tests ignorés par la suite elle-même ;
  - `npm run typecheck` : aucune erreur nouvelle ;
  - `next build` : compilation de production réussie ;
  - interface OpenWebUI compilée sans erreur.
- **Pas encore migré** : E-mails, Agenda, Tâches, Devis et contrats, Tableur, Fichiers, Paramètres, Espace
  fondateur. Ces entrées sont déjà dans la nouvelle navigation, mais elles ouvrent l'ancienne page.

## 1. Fonctionnalités migrées et testées

| Fonction | Vérifié dans l'essai |
| --- | --- |
| Connexion unique | Connexion Aumatly → arrivée directe sur `/accueil` dans OpenWebUI, sans second mot de passe. Session d'OpenWebUI ouverte par l'en-tête de confiance. |
| Protection de la porte | Sans session : page → `/connexion`, API d'OpenWebUI → 401. En-tête `X-Aumatly-Email` forgé : refusé sans session, remplacé par la vraie adresse avec session. |
| Déconnexion | Ferme la session Aumatly et celle d'OpenWebUI ; `/accueil` renvoie ensuite à la connexion. |
| Accueil | Salutation, « À faire », chiffres clés et pipeline identiques à l'API (donc au calcul de l'ancien accueil). Mise en route en trois étapes pour un espace neuf. Accueil réduit aux tâches pour un profil d'équipe (testé par l'API). |
| Demandes | Liste des 6 demandes de l'espace, compteurs par statut, filtre par statut, recherche (« annecy » → une seule demande), pages. |
| Fiche d'une demande | Conversation, brouillon, contact, devis, alerte de date déjà prise, relance due. |
| Changement de statut | Par le service métier `updateLeadStatus` (relance programmée pour « Répondu »). Même statut visible dans l'ancienne fiche. |
| Isolation entre prestataires | Un second prestataire voit 0 demande. La fiche d'un autre espace répond 404, en lecture comme en modification. |
| Agents réservés au fondateur | Prestataire : rôle `user`, aucun modèle visible, `/` renvoie vers l'accueil. Fondateur : rôle `admin`, discussion accessible, entrée « Espace fondateur ». |
| Fondateur administrateur | Le lanceur connecte le fondateur avant d'ouvrir la porte. Sans `ADMIN_EMAILS`, rien ne démarre. |
| Responsive | Aucun débordement horizontal à 1440, 1024, 768 et 390 px sur les quatre écrans (captures dans `~/Claude/outils/open-webui-aumatly/captures-validation/`). |
| Console du navigateur | Aucune erreur pendant tout le parcours du prestataire. |
| Retour arrière | Sans l'interrupteur, le lanceur relance le portail d'avant (test automatique). Le compte du fondateur reprend « admin@localhost », sauvegarde à l'appui (test sur une vraie base SQLite). |

## 2. Migrées, mais pas entièrement validées

- **Sur le Mac, avec vos vrais comptes** : rien n'a tourné. Il faut votre adresse dans `ADMIN_EMAILS`, absente de
  votre `.env` aujourd'hui. Au premier lancement, à vérifier :
  - le passage de vos 18 discussions sur votre compte (une sauvegarde de `webui.db` est faite avant) ;
  - la connexion Google, qui revient sur `localhost:3000` puis rejoint le portail ;
  - la connexion temps réel des agents à travers la porte (testée avec un faux serveur et avec le moteur, pas
    avec Paperclip).
- **Connexion d'un appareil par QR code** : elle passe par le témoin historique `session`, que l'API sait lire,
  mais elle n'a pas été rejouée dans le portail.
- **Accueil** : le calendrier animé de salutation (« le calendrier écrit le mot ») et les propositions de tâches
  restent dans l'ancienne interface. La nouvelle page affiche la salutation en texte.

## 3. Fonctionnalités restant à migrer

D'après le plan (partie 8 du document d'architecture). Toutes restent disponibles dans l'ancienne interface, servie
derrière la porte à la même adresse.

| Phase | Modules |
| --- | --- |
| 1 | Nouvelle demande (e-mail collé, CSV, exemple) ; brouillons IA (rédiger, appliquer un modèle, envoyer, écarter) ; devis liés ; Clients ; À traiter |
| 2 | E-mails, Agenda, Tâches, Rapports, bandeau d'appel entrant |
| 3 | Devis et contrats, Tableur, Fichiers (Drive, Documents, éditeurs) |
| 4 | Paramètres dans la fenêtre Réglages d'OpenWebUI (Google, Telegram, Discord, modèles, profils, abonnement, données, journal, IA, salutation, automatisations) ; pages de connexion à l'apparence d'OpenWebUI ; aide ; espace fondateur ; assistant IA des prestataires |
| 5 | Bascule : porte par défaut, anciennes pages redirigées, puis retrait après deux semaines sans incident |

## 4. Problèmes détectés

| # | Problème | Gravité | État |
| --- | --- | --- | --- |
| 1 | Sur une base OpenWebUI neuve, le premier compte connecté devient administrateur : un prestataire arrivé avant le fondateur aurait vu l'équipe d'agents. | Haute | Corrigé (5) |
| 2 | Après la connexion, Next.js rend l'ancien accueil dans la réponse même : la redirection de la porte vers `/accueil` n'était jamais appliquée. | Moyenne | Corrigé (6) |
| 3 | OpenWebUI demandait la liste des canaux à chaque reconnexion, même désactivés : un refus (403) dans la console de chaque prestataire. Défaut d'origine d'OpenWebUI. | Faible | Corrigé (7) |
| 4 | Badge « Devis envoyé » tronqué sur téléphone ; badge « Perdu » d'un style différent des autres. | Faible | Corrigé (8) |
| 5 | `ADMIN_EMAILS` absent du `.env` du Mac : le portail unifié ne peut pas s'ouvrir (voulu, par sécurité). | Bloquant pour l'activation | À faire par vous |
| 6 | Disque du Mac plein à 96 % (9,6 Go libres) : compiler l'interface sur le Mac n'est pas possible. | Moyenne | Compilation faite hors du Mac |
| 7 | 5 erreurs de type dans `tests/banc-modeles.test.ts`, fichier en cours d'une autre séance (pas de moi). | Faible | Non touché |
| 8 | Marque : depuis le 7 déc. après-midi, nom et logo d'Aumatly, au titre de l'exception des 50 utilisateurs sur 30 jours. Au-delà : licence entreprise, accord écrit d'Open WebUI Inc., ou retour à leur marque. | Décision avant 50 utilisateurs | `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`, partie 4 |

## 5. Correctifs réalisés

1. **Porte d'entrée** (`scripts/portail/entree.mjs`). Elle retire toujours les en-têtes de confiance entrants et
   relaie le WebSocket. Une connexion fermée d'un côté est fermée de l'autre : les sockets HTTP acceptent la
   demi-fermeture, ce qui laissait des connexions orphelines.
2. **API du portail** : `exigerEquipeApi` renvoie un 401 au lieu de rediriger, et le contrôle d'origine
   s'applique aux modifications.
3. **Origine du portail** reconnue par Better Auth en mode unifié (`portailOrigins`). Sans elle, la connexion par la
   porte était refusée.
4. **Compte du fondateur** dans la base d'OpenWebUI (`scripts/portail/compte-fondateur.py`). Il fonctionne dans les
   deux sens, avec une sauvegarde avant chaque écriture, et ne fait rien sur une base inattendue.
5. **Problème 1** : le lanceur connecte le fondateur directement, sans passer par la porte, avant d'ouvrir celle-ci.
   La porte reste fermée si le fondateur n'est pas administrateur, ou si `ADMIN_EMAILS` est vide.
6. **Problème 2** : en mode unifié, l'ancienne page d'accueil recharge vers `/accueil` du portail
   (`components/app/vers-portail.tsx`).
7. **Problème 3** : dans `Sidebar.svelte`, la même condition qu'au chargement s'applique désormais à la reconnexion.
8. **Problème 4** : colonne de statut à largeur libre sur téléphone, et badge « Perdu » aligné sur les autres.

## 6. Tests ajoutés

| Fichier | Ce qu'il vérifie |
| --- | --- |
| `tests/portail-api.server.ts` (9 + 4) | Liste, filtres, fiche, statut, accueil, session et origines, avec isolation entre prestataires, sur une vraie base PGlite ; supervision des agents (chiffres, courbe journalière et horaire à l'heure de Paris, agents, escalades, détail d'une exécution, isolation, période inconnue) |
| `tests/portail-entree.test.ts` (11) | Aiguillage, redirection de l'ancien accueil, en-têtes forgés, cache de session de 30 s, WebSocket, service arrêté |
| `tests/portail-liens.test.ts` (2) | Conversion des liens vers les pages migrées seulement |
| `tests/portail-compte-fondateur.test.ts` (2) | Aller, retour, sauvegarde ; base inattendue laissée intacte |
| `tests/portail-lancement.test.ts` (+7) | Interrupteur, réglages d'OpenWebUI, fondateur connecté en premier, porte fermée sans `ADMIN_EMAILS` ou sans rôle administrateur, retour au portail d'avant, port de Next.js |

## Pour activer

Fait sur le Mac du fondateur le 8 déc. 2026. Sur un autre ordinateur :

1. Dans le `.env` d'Aumatly, ajoutez deux lignes :
   - `ADMIN_EMAILS=` suivi de l'adresse de votre compte Aumatly ;
   - `AUMATLY_PORTAIL_UNIFIE=1`.
2. Double-cliquez sur « Démarrer Aumatly » : la nouvelle interface s'ouvre seule sur http://localhost:8080 dès
   qu'elle est prête (l'ancienne reste sur http://localhost:3000).
3. Connectez-vous avec votre compte Aumatly si ce n'est pas déjà fait.

Retour arrière : retirer ces deux lignes, puis relancer.
