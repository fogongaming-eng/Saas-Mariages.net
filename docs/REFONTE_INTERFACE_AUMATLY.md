# Refonte : une seule application, Aumatly

> Mission du fondateur du 8 déc. 2026 : abandonner complètement l'ancienne interface et faire d'Open WebUI le socle
> technique et visuel d'Aumatly, sans jamais en faire le produit. Ce document tient le diagnostic, l'architecture
> cible et l'avancement, étape par étape. Point de sauvegarde avant la refonte : branche GitHub
> `sauvegarde/2026-12-08-avant-refonte` (commit `46fcd6d`) ; interface : étiquette `aumatly-avant-refonte-2026-12-08`
> du fork (`eeac7fc`).

## 1. Diagnostic

### Les deux applications

| | Ancienne interface | Nouvelle interface |
| --- | --- | --- |
| Code | Next.js : `app/(app)/dashboard` (47 pages, dont 9 simples redirections), composants `components/app` (9 400 lignes), actions serveur `app/(app)/dashboard/**/actions.ts` | Fork d'Open WebUI 0.13.4 (Svelte) : pages `src/lib/components/aumatly/pages`, magasins `src/lib/stores/aumatly.ts`, client d'API `src/lib/apis/aumatly` |
| Données | Services `lib/*` appelés directement par les pages | API JSON `app/api/aumatly/v1/*` (10 routes) au-dessus des mêmes services `lib/*` |
| Navigation | `components/app/navigation.ts` : 8 entrées, « Paramètres » à 9 onglets, « Espace fondateur » | Barre latérale d'Open WebUI : éléments épinglés, section « Activité », « Discussions » en bas |
| Adresse | http://localhost:3000 | http://localhost:8080 (porte d'entrée `scripts/portail/entree.mjs`) |

### Pourquoi on a l'impression de naviguer entre deux applications

1. **La porte d'entrée sert les deux applications sous la même adresse.** Toute page `/dashboard/*` de l'ancienne
   interface passe par la porte (`VERS_NEXT`) et s'affiche avec son propre menu, ses propres couleurs.
2. **La nouvelle interface renvoie vers l'ancienne à 22 endroits** : les sept modules de la section « Activité »
   (E-mails, Agenda, Tâches, Devis et contrats, Tableur, Fichiers, Espace fondateur), « Nouvelle demande »,
   « Répondre » et « Faire un devis » (ancienne fiche), « Ouvrir dans l'ancienne interface », les tâches et les
   notifications de l'accueil, les connexions, la fiche d'activité, l'onglet « Aumatly » des réglages.
3. **Le compte fondateur a le rôle administrateur d'Open WebUI** : il voit l'outil de chatbot entier. L'espace de
   travail (modèles, connaissances, prompts, outils, compétences : d'où « No models yet » et « Items you create or that
   are shared with you will appear here »), le playground, le panneau d'administration, les réglages propres au chat
   (interface, personnalisation, audio, conversations archivées, raccourcis, 21 onglets d'administration).
4. **Des modules d'Open WebUI gardés parce qu'ils existaient** : Notes, recherche des conversations, menu utilisateur
   (documentation, nouveautés, raccourcis clavier, utilisateurs actifs, statut).
5. **Surfaces** : le thème d'origine d'Open WebUI est fait pour un chat (une colonne de messages, peu de blocs). Les
   listes, champs de recherche, menus et panneaux d'Aumatly reposent sur le même fond que la page.
6. **Accent** : le bleu d'Open WebUI (pastilles, compteurs, focus, liens, interrupteurs) au lieu de la couleur du logo
   (`#5e2450`, violet prune).

## 2. Architecture cible

### Une seule navigation, par besoin du prestataire

```
Aumatly                               (logo, notifications)
+ Nouvelle demande                    action principale
  Rechercher                          demandes, clients
────────────
  Accueil                             tableau de bord
  Demandes                            suivi des demandes
  Clients                             clients et prospects
  Statistiques
  Supervision                         propriétaire de l'espace : agents IA de l'espace
Activité
  E-mails · Agenda · Tâches · Devis et contrats · Documents
  Équipe d'agents · Espace fondateur  fondateur seulement
Discussions                           conversations clients, la plus récente en haut
────────────
  (compte)  Paramètres · Connexions · Aide · Déconnexion
```

### Ce qu'on garde, récupère, adapte, remplace ou retire

| Élément | Décision |
| --- | --- |
| Barre latérale, onglets de page, menus, listes, tableaux, graphiques, cartes de fichiers, fenêtres d'Open WebUI | **Conservé** : socle de toutes les pages |
| Logique métier de l'ancien SaaS (`lib/*` : demandes, brouillons IA, envoi, devis, tâches, clients, connexions, profil) | **Récupéré** tel quel, exposé par l'API v1 (zod, filtre par espace, tests) |
| Pages de l'ancienne interface | **Remplacées** une à une par une page Aumatly sur les composants d'Open WebUI ; l'ancienne reste dans le code jusqu'à la fin de la migration (retour arrière), mais plus aucun lien n'y mène depuis la nouvelle interface |
| Conversation avec l'équipe d'agents | **Retiré de l'interface** pour tous, fondateur compris (8 déc. 2026) : le moteur d'IA et les agents restent, appelés par les pages métier |
| Thème | **Adapté** : gris d'Open WebUI gardés, bleu remplacé par l'échelle de la couleur du logo, surfaces hiérarchisées |
| Espace de travail, playground, panneau d'administration, réglages du chat, Notes, documentation et nouveautés d'Open WebUI | **Retiré de l'interface** (le moteur IA et ses réglages techniques restent, hors de la navigation) |

### Correspondance des pages

| Besoin | Page Aumatly | Remplace | Étape |
| --- | --- | --- | --- |
| Tableau de bord | `/accueil` | `/dashboard`, `/dashboard/rapports`, `/dashboard/notifications` | migré (rapports, notifications : à faire) |
| Suivi des demandes | `/demandes` | `/dashboard/demandes` | migré |
| Fiche, réponse assistée, devis | `/demandes/[id]` | `/dashboard/demandes/[id]`, `/dashboard/clients/[id]` | migré |
| Nouvelle demande | `/demandes/nouvelle` | `/dashboard/demandes/nouvelle` | migré |
| Clients et prospects | `/clients` (un client s'ouvre dans sa fiche `/demandes/[id]`) | `/dashboard/clients`, `/dashboard/couples` | migré |
| Tâches | `/taches` | `/dashboard/taches`, `/dashboard/agenda/taches` | migré |
| Devis et contrats | `/devis` (onglets Prestations et Contrats) | `/dashboard/tarifs`, `/dashboard/contrats` | migré |
| Connexions | `/connexions` | `/dashboard/automatisations` | à faire |
| Paramètres | `/parametres` | `/dashboard/parametres`, profil, modèles, équipe, abonnement, export, journal, compte, IA | à faire |
| E-mails | `/emails` | `/dashboard/emails` | migré |
| Agenda | `/agenda` | `/dashboard/agenda` | migré |
| Fichiers (Google Drive) | `/fichiers` | `/dashboard/fichiers` | migré |
| Tableur | `/tableur`, `/tableur/[id]` | `/dashboard/tableur`, `/dashboard/fichiers/sheet/[id]` | migré |
| Documents | `/documents`, `/documents/[id]` | `/dashboard/documents`, `/dashboard/fichiers/doc/[id]` | migré |
| Statistiques | `/statistiques` | (nouveau) | migré |
| Supervision | `/supervision` | (nouveau) | migré |
| Espace fondateur | `/fondateur` | `/dashboard/fondateur` | à faire |
| Aide | `/aide` | `/dashboard/aide` | à faire |

Ordre de migration : le cœur du métier d'abord (fiche : répondre et faire un devis ; nouvelle demande ; clients ;
tâches ; devis et contrats ; connexions ; paramètres), puis e-mails, agenda, documents, espace fondateur, aide.
Chaque page migrée : API v1 + page + tests + redirection de l'ancienne adresse vers la nouvelle par la porte d'entrée.

## 3. Avancement

Mis à jour à chaque étape (voir aussi `docs/ROADMAP.md`).

### 8 décembre 2026

- **Socle visuel** : accent violet issu du logo (`#5e2450`, échelle `marque` 50–950 en oklch, teinte 338°) ; le bleu
  d'Open WebUI (blue, sky, indigo) est redirigé vers cette échelle dans `src/tailwind.css` du fork. Surfaces graduées
  (fond, panneaux, cartes, champs) et états (survol, choisi, focus, désactivé, chargement, erreur) dans
  `src/lib/components/aumatly/surfaces.ts`.
- **Éléments de chatbot retirés de l'interface** (le moteur d'IA reste) : Notes, Espace de travail (modèles,
  connaissances, prompts, outils), Playground, Automatisations et Calendrier d'Open WebUI, panneau d'administration,
  onglets de réglages du chatbot, aide et notes de version d'Open WebUI. Plus personne, fondateur compris, n'a
  d'onglet « Nouvelle conversation », de sélecteur de modèle, de suggestions de discussion ni de section de
  conversations : l'adresse `/` ouvre l'accueil. Le moteur d'IA et les agents restent, appelés par les pages métier.
- **Pages migrées** (API v1 + page + tests + redirection de l'ancienne adresse par la porte d'entrée) : fiche
  (réponse avec brouillon enregistré tout seul, rédaction par l'agent, modèles, envoi Mariages.net / e-mail /
  messagerie, réponse du client reçue ailleurs, modification du profil, nouveau devis depuis le catalogue,
  suppression, ajout à Google Agenda), nouvelle demande (formulaire ou e-mail collé), tâches (les miennes ou
  l'équipe, création, terminer, modifier, confier, retours, suppression avec annulation), clients et prospects
  (annuaire, recherche, statut, import CSV ou Excel). La recherche de la barre latérale porte sur l'espace du
  prestataire (clients, devis, tâches, prestations, réglages) au lieu des conversations du chatbot.
- **Reste dans l'ancienne interface** (liens « Activité » encore vers `/dashboard/…`, retirés à leur migration) :
  connexions, paramètres (profil, modèles de réponse, équipe, abonnement, IA…), notifications, rapports, export,
  aide, espace fondateur.
- **E-mails** (`/emails`, soir) : activité des 30 derniers jours, tri par catégorie, « à vérifier », recherche,
  lecture d'un e-mail (Gmail, lecture seule), requalification (« demande » crée la fiche, sans doublon) et
  actualisation ; rien n'est envoyé, archivé ni supprimé dans Gmail.
- **Fichiers** (`/fichiers`, soir) : le Google Drive de l'espace (dossiers, recherche, aperçu), création d'un
  dossier, document ou tableur, renommage, mise à la corbeille de Google Drive (récupérable 30 jours, décision du
  fondateur ; le tableur Aumatly, qui porte tarifs et devis, ne se supprime pas d'ici) et actualisation de l'index.
  Un document ou un tableur Google s'ouvre dans Aumatly.
- **Documents** (`/documents/[id]`, soir) : un document Google du Drive de l'équipe (ou le document Aumatly relié)
  s'ouvre et s'écrit dans Aumatly, s'enregistre dans Google Docs (le texte remplace celui du document, comme
  l'ancienne page ; la mise en forme Google n'est pas conservée, ce qui est désormais dit à l'écran), s'imprime ou se
  télécharge ; rédaction par l'IA en direct (modèles Devis, Contrat…, route `/api/documents/ai` tracée par
  `runAgent`), rien n'entre dans le document sans un clic. Les boutons gras, italique et titres de l'ancien éditeur
  ne sont pas repris : ils ne changeaient que l'affichage et n'étaient jamais enregistrés.
- **Tâches complètes** (soir) : « Placer » (le temps nécessaire place la tâche sur le planning), « Déplacer »
  (nouveau créneau, avertissements d'échéance et de chevauchement), « Préparer la production » d'un devis (liste des
  recettes proposée par l'IA sous `runAgent`, sinon une tâche par ligne du devis ; relue, confiée, envoyée) et, pour
  la coordination, les devis signés dont les tâches restent à préparer (« Non merci »).
- **Tableur** (`/tableur`, soir) : éditeur Univer (libre et gratuit, ajouté au build de la nouvelle interface avec
  l'accord du fondateur du 8 déc. 2026, chargé seulement sur cette page). Décision du fondateur : aucun tableau
  prérempli ni ouvert d'office ; la page liste les tableaux ; « Nouveau tableau » part vierge, d'un modèle de
  l'espace ou d'une source d'Aumatly (clients, devis, prestations, tâches ; tenue à jour au choix). Dans l'éditeur,
  menu « Enregistrement » : enregistrer maintenant, enregistrer comme modèle (colonnes de la première ligne,
  retouchables), couleurs réelles, ouvrir dans Google Sheets. Les modèles se modifient (nom, colonnes) et se
  suppriment depuis la liste des modèles. Enregistrement automatique dans Google Sheets (préparé côté serveur, rien
  d'envoyé si le contenu n'a pas changé), onglets d'Aumatly en lecture seule, rechargement si le tableau change
  ailleurs. Les propositions automatiques de l'ancienne page (« Suivi des clients »…) ne s'affichent plus : la même
  création reste possible depuis « Nouveau tableau ».
- **Agenda** (`/agenda`, 12 déc.) : grille du calendrier d'Open WebUI adaptée (semaine du lundi, accent du logo) en
  vues mois, semaine et jour ; mariages des demandes (conflits de date signalés), dates bloquées et événements de
  chaque compte Google Agenda relié, lus chez Google à chaque affichage. Un jour se clique pour créer : rendez-vous
  ou mariage écrits dans le Google Agenda choisi (clé d'idempotence), date bloquée enregistrée dans Aumatly. Un
  événement s'ouvre dans le panneau latéral : la demande du mariage, la date à libérer, l'événement Google à modifier
  (invités et description gardés) ou supprimer. Les anciennes adresses (`?mois`, `?vue`, `?date`) sont reprises.
- **Devis et contrats** (`/devis`, 12 déc.) : la bibliothèque de prestations (prix du prestataire, jamais de l'IA ;
  catégories, unités, TVA, durée, quantité proposée, formules, options, conditions, images et documents envoyés
  dans Google Drive « Aumatly › Prestations ») se crée, se modifie, se duplique et se retire (propriétaire seulement) ;
  l'onglet Tarifs du tableur Aumatly est relu à l'ouverture. L'onglet Contrats reprend l'ancienne page : devis
  préparés et signés, montant signé, « Le client a signé » (la demande passe signée avec le montant du devis, les
  relances s'arrêtent) et l'acompte reçu, saisi par le prestataire. Anciennes adresses redirigées.
- **Phase 2 de la mission « bibliothèque, visualisations et IA »** (12 déc., voir `docs/MISSION-BIBLIOTHEQUE-IA.md`) :
  le bouton du haut à droite (« Assistant IA ») ouvre l'assistant dans un panneau à droite de la page, qui reste à
  gauche (62 % par défaut, séparateur réglable, largeur gardée dans le navigateur, fermeture par le même bouton) ;
  sans aucun modèle, le panneau le dit au lieu d'une saisie sans issue. La page affichée reste marquée dans la barre
  latérale (épinglés, « Activité », discussions, sous-pages comprises), y compris après un clic : la barre suit la page
  des onglets et non plus `$page.url`, que leurs changements d'adresse ne mettent pas à jour. Contrats et Accueil
  passent au style de l'écran Analyses d'Open WebUI (chiffres en ligne ; contrats en tableau triable, vues par état,
  états en glyphes gris, date et acompte sous le client quand la place manque). Aucune dépendance nouvelle.
- **Bibliothèque** (12 déc., phase 3 de la mission, `/bibliotheque`, épinglée sous Clients) : tous les documents de
  l'espace en un endroit, lus par `lib/portail/bibliotheque.ts` (`GET /api/aumatly/v1/bibliotheque`) : devis et contrats
  d'Aumatly (un devis signé, ou le dernier devis d'une demande signée, est un contrat, comme l'onglet Contrats), rapports,
  fichiers de l'index Drive (documents, tableaux, PDF, images ; factures, contrats et devis reconnus à leur nom ou à leurs
  étiquettes, mots entiers ; client reconnu au nom du couple écrit dans le nom du fichier ; tableaux tenus par Aumatly
  marqués « Aumatly »). Vue d'ensemble (nombre par nature, en attente, cette semaine, répartition, courbe sur douze
  mois), filtres dans l'adresse (nature, origine, client, période, en attente), recherche sans accents ni casse dans les
  titres, clients, résumés et le texte des fichiers, vue chronologique par mois ; chaque élément s'ouvre dans sa page
  (fiche, document, tableau, aperçu du fichier, rapports de l'ancienne interface) ou dans Google. Lecture seule, sans
  appel à un modèle ; 3 000 fichiers Drive au plus (les plus récents), 300 éléments affichés.
- **Vue « œil »** (12 déc., phase 4, `/bibliotheque/<clé>`, œil de chaque ligne de la Bibliothèque et des Contrats) :
  `lib/portail/visualisation.ts` (`GET /api/aumatly/v1/bibliotheque/<clé>`, clé `devis-12`, `rapport-3`, `drive-<id>`
  ou celle de la Bibliothèque). Cadre commun : retour à la Bibliothèque avec ses filtres, onglets Visualisation, Analyse,
  Données extraites et Original (`?vue=`). Devis et contrats : montants enregistrés du devis (jamais recalculés),
  répartition par catégorie du catalogue ou par prestation, repères calculés (prix par invité, écart au budget,
  validité, jours avant le mariage, acompte), comparaison avec les autres devis du client ; analyse sans IA dont chaque
  constat dit sa source (devis, demande, saisie, calcul) ; pour un contrat, parties et échéances, et rappel que les
  clauses ne sont pas lues (seul le document signé fait foi) ; PDF original rendu dans la page par le lecteur d'Open
  WebUI. Fichiers Drive : métadonnées, résumé et étiquettes de l'IA signalés comme tels, début du texte, aperçu PDF ou
  image servi par Aumatly ; aucun montant extrait. Rapports : chiffres, objectifs atteints ou non, demandes par source,
  diagnostic, commentaire de l'IA signalé comme tel. Lecture seule, sans appel à un modèle.
- **Chiffres de chaque espace** (12 déc., phase 4) : en tête des pages Demandes, Devis et contrats, Clients et Tâches,
  une ligne de chiffres comme l'écran Analyses (`aumatly/ChiffresEspace.svelte`), lue par `lib/portail/chiffres-espaces.ts`
  (`GET /api/aumatly/v1/statistiques/espace?espace=…`). 30 jours glissants, évolution face aux 30 jours d'avant, infobulle
  de définition. Demandes : reçues, délai moyen de première réponse, en attente, à relancer (mêmes règles que la liste
  « à faire »). Devis : envoyés (hors brouillons) et montant proposé, acceptés et refusés (demandes avec devis passées en
  Signé ou Perdu), conversion, montant en jeu (dernier devis envoyé des demandes ouvertes). Clients : nouveaux,
  prospects, actifs (signés, mariage à venir ou sans date), total. Tâches, selon la portée de la page : à faire, en
  cours, en retard (échéance passée ou placée au planning après l'échéance), terminées. L'onglet Statistiques garde la
  synthèse.
- **PDF des devis** (12 déc.) : texte encodé en WinAnsi pour la police Helvetica (les accents, l'euro et les espaces
  d'Intl s'affichaient « dØcembre », « ‹ », « 10/200,00 »), accents rétablis dans les libellés, statut en toutes
  lettres, pages ajoutées au-delà de 54 lignes avec leur numéro (les prestations d'un long devis étaient coupées).
- **Relations** (13 déc., onglet Relations de la vue « œil » d'un devis, d'un contrat ou d'un fichier) :
  `lib/portail/relations.ts` (`GET /api/aumatly/v1/bibliotheque/<clé>/relations`). Le client (demande du devis, ou nom
  de couple dans le nom du fichier ou de son dossier), ses autres devis et contrats, ses fichiers, ses tâches et
  e-mails ; pour un fichier, les autres fichiers de son dossier (hors racine de Mon Drive) ; les rétroliens : documents
  Drive et e-mails qui citent le numéro du devis (`DEV-<espace>-<n>`, celui du PDF, sans confondre `DEV-1-2` et
  `DEV-1-23`) ou le nom du fichier (8 caractères au moins). Chaque élément une fois, dans le premier groupe qui le cite.
  Une petite carte (l'élément au centre, 16 relations au plus, groupes pris tour à tour, cliquables) quand la place le
  permet, puis les listes. La table `drive_links` n'est encore remplie par aucun code : pas de liens wiki à montrer. Pas
  de graphe global de l'espace : illisible au-delà de quelques dizaines d'éléments. Sans IA.
- **Graphique d'un tableau** (12 déc., phase 4) : bouton « Graphique » de la page d'un tableur (`?graphique=1` l'ouvre
  d'emblée, depuis la vue « œil » d'un tableau Google). Colonne des libellés, colonne des valeurs, calcul (somme,
  moyenne, nombre de lignes) et filtre au choix ; chiffres en ligne et répartition en barres comme l'écran Analyses ;
  lignes de total écartées pour ne pas compter deux fois. Calcul pur sur l'onglet affiché
  (`aumatly/graphiqueTableau.ts`), sans IA ni dépendance.
- **Outils de l'assistant** (13 déc., phase 5) : les outils métier d'Aumatly sont un serveur d'outils OpenAPI déclaré
  par le lanceur du portail (`TOOL_SERVER_CONNECTIONS`, identifiant `aumatly`) et offert par défaut dans chaque
  discussion (`Chat.svelte`, retirable par le menu des intégrations). Cinq outils en lecture seule
  (`lib/portail/outils-ia.ts`) : chercher dans la bibliothèque, ouvrir un élément (vue « œil »), ses relations,
  comparer 2 à 5 devis (montants repris tels quels, écarts seulement soustraits), chiffres d'un espace. Open WebUI les
  appelle avec les témoins de la personne : la session Aumatly décide de l'espace, comme pour les pages. Les réponses
  portent des avertissements (calculs, résumés d'IA, clauses non lues) pour que le modèle ne présente pas une déduction
  comme un fait contractuel. Aucune écriture : les actions viendront comme propositions confirmées dans Aumatly.
- **Relier un modèle à l'assistant** (13 déc., phase 5) : tant que la passerelle d'Aumatly n'a pas de modèle, le panneau
  de l'assistant montre `aumatly/RelierModele.svelte` au lieu d'une saisie sans issue : « Se connecter à votre modèle »
  (OpenRouter en un clic dans une petite fenêtre, ou une clé collée, vérifiée chez le fournisseur, jamais réaffichée ;
  ce qu'un abonnement grand public permet ou non, dit sans détour) ou « Installer un modèle local » (Ollama détecté,
  modèle conseillé selon la mémoire, téléchargement avec sa progression, modèles déjà installés et leurs outils). Seul
  le responsable de l'installation relie ; les autres lisent à qui le demander. Sous la saisie, le modèle relié et
  « Changer ». Une nouvelle discussion passe d'office sur le modèle « aumatly » (`Chat.svelte`).
- **Limites connues** : la conversation d'Open WebUI reste chargée (masquée) derrière les pages d'un prestataire ;
  la cloche de notifications est celle d'Open WebUI (les notifications d'Aumatly y arriveront avec leur migration) ;
  sous 768 px de large (téléphone), Open WebUI n'ouvre pas de panneau à côté de la page : le bouton « Assistant IA »
  n'y est pas proposé, l'assistant reste à rendre accessible en plein écran sur téléphone.
