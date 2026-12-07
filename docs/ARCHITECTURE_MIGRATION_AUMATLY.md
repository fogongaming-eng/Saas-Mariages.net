# Migration de l'interface d'Aumatly vers OpenWebUI : cartographie et architecture

> Rédigé le 28 nov. 2026 par Claude, à la demande du fondateur (mission « Remplacement de l'interface du SaaS Aumatly
> par l'interface OpenWebUI »). Base observée : dépôt `saas-mariage-v2 2`, branche `plan-de-controle` au commit
> `75bdfa4`, plus les modifications non commitées du 22 au 28 nov. (51 fichiers, surtout l'équipe d'agents), et
> OpenWebUI 0.13.4 installé dans `~/Claude/outils/open-webui`.
> Aucun fichier existant n'a été supprimé ni remplacé pour écrire ce document.
>
> **Mise à jour du 7 déc. 2026** : phase 0 livrée derrière l'interrupteur, résultats dans
> `docs/RAPPORT_VALIDATION_PORTAIL.md`. Conflits 13 et 14 ajoutés (partie 6).
>
> **Correction du 7 déc. (après-midi)** : les écrans Aumatly sont reconstruits sur les vrais composants d'OpenWebUI
> (onglets de page, barre latérale native, liste des notes, analyses, discussion, réglages), et non plus sur des mises
> en page propres. Ajout de la page Supervision des agents. Inventaire et licence :
> `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`.

## 0. Quatre constats à lire avant tout

**1. Licence d'OpenWebUI : la marque ne peut être retirée que jusqu'à 50 utilisateurs.**
Depuis 2025, OpenWebUI est publié sous sa propre licence (`LICENSE`, clause 4). Elle interdit de modifier, retirer ou
remplacer le nom et le logo « Open WebUI ». Trois exceptions seulement :

- au plus 50 utilisateurs sur 30 jours glissants ;
- une autorisation écrite d'Open WebUI Inc. ;
- une licence entreprise, payante.

Le moteur ajoute d'ailleurs lui-même « (Open WebUI) » à tout nom personnalisé (`env.py`, ligne 965).

> **7 déc. 2026, après-midi** : à la demande du fondateur, l'interface affiche désormais le nom et le logo d'Aumatly
> (titre, barre latérale, favicon, écran de chargement), au titre de l'exception des 50 utilisateurs. Les notices
> restent (`LICENSE`, `BRANDING.md`, Réglages > À propos). Détail : `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`, partie 4.

Conséquences :

- pilote avec 1 prestataire, puis quelques dizaines : on peut afficher « Aumatly » seul ;
- avant de dépasser 50 personnes, il faudra choisir : laisser la mention et le logo Open WebUI visibles, acheter la
  licence (contraire au budget nul et à `docs/ARCHITECTURE-INDEPENDANTE.md`), ou remplacer l'interface.

Parade intégrée à l'architecture : toute la logique métier reste dans l'API du SaaS (partie 7). L'interface
OpenWebUI ne contient que de l'affichage, donc elle reste remplaçable sans toucher au métier. **Décision du
fondateur à prendre avant 50 utilisateurs.**

**2. Les « agents » d'OpenWebUI sont l'équipe qui développe Aumatly, pas des agents pour les prestataires.**
Le portail actuel parle à Paperclip par la passerelle (`scripts/agents/passerelle.mjs`, port 4320). Les 22 agents
(Décisionnaire, Directrice technique, développeurs, recette, sécurité…) lisent et modifient le code d'Aumatly. Un
prestataire ne doit jamais y avoir accès.
→ Dans l'interface unifiée, les agents restent réservés au fondateur (rôle administrateur d'OpenWebUI, attribué aux
adresses de `ADMIN_EMAILS`). L'« assistant IA » des prestataires est un autre sujet, traité en phase 4 :

- un assistant de conversation construit sur le moteur IA du produit (`runAgent`, tracé et plafonné, obligatoire
  d'après `CLAUDE.md`) ;
- jamais branché sur la passerelle des agents.

**3. La migration complète est un chantier de plusieurs semaines.**
Le SaaS réel compte 47 pages et 45 routes d'API, bien plus que la copie d'octobre rangée dans
`~/Claude/aumatly-v2`. Le plan avance par tranches verticales : chaque module ne passe dans OpenWebUI qu'une fois son
parcours vérifié de bout en bout. L'ancienne interface reste disponible et inchangée jusqu'à la dernière phase.

**4. Deux règles de `CLAUDE.md` vont contre la mission.**

- « Stack (ne pas changer sans accord du fondateur) » : Next.js, shadcn/ui.
- Règle 7, charte sombre « Dark tactile minimalism ».

La mission (décision du 28 nov.) vaut accord pour l'interface. En revanche, ces deux règles, `DEVELOPPEMENT.md` et
`docs/VISION-PRODUIT.md` sont les règles du fondateur : je ne les modifie pas, il faudra les mettre à jour. Proposition
(partie 10) : garder le thème sombre d'OpenWebUI, déjà proche de la charte (fond `#0d0d0d`, gris neutres), et y poser
l'accent bleu `#438BFF` de la charte pour le focus et les éléments actifs.

Deux points pratiques :

- **le disque du Mac est plein à 98 %** (6,8 Go libres). Compiler OpenWebUI demande 12 Go de mémoire et 1,4 Go de
  dépendances, donc la compilation se fait hors du Mac ; seul le résultat compilé (environ 60 Mo) y est copié ;
- **du travail non commité est en cours dans le dépôt** (équipe d'agents). Mes ajouts sont des fichiers nouveaux, plus
  quelques modifications minimales listées en partie 8 ; je ne touche à aucun de ces 51 fichiers.

## 1. Le SaaS existant

### 1.1 Socle technique

| Brique | Détail | Où |
| --- | --- | --- |
| Application | Next.js 15 (App Router), React 19, TypeScript strict, Tailwind 4, shadcn/ui | `app/`, `components/` |
| Comptes | Better Auth (e-mail + mot de passe, Google ; Microsoft, Apple, Facebook si configurés), plus le cookie `session` signé (connexion d'un appareil par QR code) | `lib/auth/`, `middleware.ts` |
| Équipes | Une équipe par prestataire (`team_id` sur toutes les tables), rôles `owner` et profils d'équipe | `lib/team.ts`, `lib/team/` |
| Données | Postgres + Drizzle, migrations SQL versionnées ; PGlite en local | `lib/db/` |
| IA | `runAgent` (tracé, plafonné, arrêt d'urgence), garde-fous de la Constitution, évaluations | `lib/control/`, `lib/ai/`, `evals/` |
| Workflows | Temporal (tri Gmail, envois), LangGraph pour le tri | `temporal/`, `lib/workflows/` |
| Google | OAuth (toutes les applications en une autorisation), jetons chiffrés, Gmail, Agenda, Sheets, Docs, Drive | `lib/google/`, `lib/mailbox/`, `lib/drive/`, `lib/sheets/` |
| Connecteur | Telegram, Discord, webhooks, ntfy, Slack, Teams, SMS, WhatsApp | `connector/`, `lib/connector/` |
| Téléphone | Application Android, identification des appels, appairage, transfert entre appareils | `android/`, `lib/calls/`, `app/api/appels/` |
| Tâches planifiées | Relève Gmail (2 min), relances et rapports (1 h), Telegram | `app/api/cron/` |
| Paiement | Stripe, désactivé jusqu'aux premiers clients | `lib/payments/`, `app/api/stripe/` |
| Espace fondateur | Lecture multi-équipes réservée à `ADMIN_EMAILS`, suivi Paperclip, support | `lib/admin/`, `app/(app)/dashboard/fondateur/` |
| Tests | `npm test` (node:test), `npm run typecheck`, `npm run e2e` (Playwright), `npm run evals`, `npm run test:ui` (vitest) | `tests/`, `e2e/`, `evals/` |

### 1.2 Processus lancés par « Démarrer Aumatly »

| Processus | Port | Rôle |
| --- | --- | --- |
| Application Next.js | 3000 | Le SaaS : pages, API, comptes |
| Paperclip | 3100 | Orchestrateur de l'équipe d'agents |
| Routeur de modèles | 4141 | Modèles gratuits, puis Ollama |
| Passerelle des agents | 4320 | Présente les agents comme des modèles compatibles OpenAI |
| OpenWebUI (portail dev) | 8080 | Discussion avec l'équipe d'agents, sans compte, sur ce Mac seulement |
| Ollama, Temporal | 11434, 7233 | Modèle local, workflows |

### 1.3 Modules et pages

Menu actuel (`components/app/navigation.ts`) : huit entrées, plus « Paramètres » et l'espace fondateur.

| Entrée du menu | Pages | Logique et données |
| --- | --- | --- |
| Accueil | Vue d'ensemble, Rapports, À traiter, Recherche | `lib/home/todo.ts`, `lib/mailbox/activity.ts`, `lib/reports/`, tables `leads`, `notifications`, `reports` |
| Demandes | Demandes, fiche, nouvelle demande, Clients (et anciennes pages Couples) | `lib/leads/` (lecture des e-mails, brouillons, envoi Gmail, relances), `leads`, `lead_messages` |
| E-mails | E-mails triés (libellés Gmail, activité, statistiques) | `lib/mailbox/`, `mail_items` ; le contenu est relu dans Gmail, jamais stocké |
| Agenda | Agenda mensuel Google et Aumatly, conflits de dates | `lib/calendar/`, `lib/agenda-*.ts`, `blocked_dates` |
| Tâches | Tâches de l'équipe, propositions | `lib/production/`, `lib/tasks/` |
| Devis et contrats | Prestations (catalogue, devis Word et PDF), Contrats et paiements | `lib/quotes/`, `lib/prestations/`, `price_items`, `quotes`, `document_templates` |
| Tableur | Google Sheets de suivi | `lib/sheets/` |
| Fichiers | Drive, Documents (éditeur, assistant IA de documents) | `lib/drive/`, `lib/documents/` |
| Paramètres | Tous les réglages, Mon activité, Connexions, Modèles de réponse, Profils, Abonnement, Mes données, Journal, Compte, IA, Salutation, Automatisations, Aide | `lib/automations/`, `lib/plans.ts`, `lib/export/`, `activity_logs` |
| Espace fondateur | Vue d'ensemble, Paperclip, Support | `lib/admin/`, `lib/paperclip/`, `lib/support/` |

Points d'entrée hors interface, à conserver tels quels :

- comptes : `/api/auth/*` ;
- Google : `/api/google/*` ;
- Android : `/api/appels/*` ;
- tâches planifiées : `/api/cron/*` ;
- e-mails entrants : `/api/inbound` ;
- Telegram et Discord ;
- Stripe ;
- équipe d'agents : `/api/agents/*` ;
- exports.

## 2. OpenWebUI aujourd'hui

- **Installation** : paquet `open-webui==0.13.4` (Python 3.12 via uv) dans `~/Claude/outils/open-webui`, lancé par
  `scripts/agents/portail.mjs`. L'interface est livrée compilée dans le paquet ; il n'y a pas de sources sur le Mac.
- **Réglages** : relus à chaque lancement depuis l'environnement (`ENABLE_PERSISTENT_CONFIG=False`). Mode sans compte
  (`WEBUI_AUTH=False`), nom « Aumatly — portail dev ». Recherche web, partage et génération d'images désactivés.
- **Connexions** : deux sources compatibles OpenAI, la passerelle des agents (le modèle par défaut est
  `decisionnaire`) et le routeur.
- **Données** (`donnees/webui.db`) : 1 utilisateur administrateur et 18 discussions. Aucun modèle, outil ou fonction
  personnalisés : les agents viennent tous de la passerelle.
- **Fonctions de la 0.13** : discussions, dossiers, recherche, notes, canaux, agenda, automatisations, espace de
  travail (modèles, connaissances, invites, outils, compétences), panneau d'administration (utilisateurs, groupes,
  réglages, statistiques), double authentification, sessions.
- **Design** : Tailwind, échelle de gris neutre (`gray-50` à `gray-950`), police Inter, arrondis `rounded-xl` et
  `rounded-2xl`, thèmes clair, sombre et OLED.
- **Points d'extension** confirmés dans les sources de la v0.13.4 :
  - `FRONTEND_BUILD_DIR` (`env.py`, l. 246) : le moteur sert une interface compilée ailleurs, sans modifier le paquet.
    Le retour arrière tient en une variable ;
  - `WEBUI_AUTH_TRUSTED_EMAIL_HEADER` et `WEBUI_AUTH_TRUSTED_NAME_HEADER` : connexion déléguée à une porte d'entrée.
    L'utilisateur est créé à sa première venue, et la session est refusée si l'adresse change ;
  - la barre latérale (`Sidebar.svelte`) a un registre d'entrées (libellé, adresse, icône, visibilité) ;
  - la fenêtre Réglages (`SettingsModal.svelte`) a un registre d'onglets ;
  - les pages sont des routes SvelteKit, sous `src/routes/(app)/`.

## 3. Composants conservés tels quels

| Composant | Pourquoi |
| --- | --- |
| Tout le serveur Next.js : services `lib/*`, API existantes, Better Auth, Drizzle, migrations | C'est le produit. L'interface OpenWebUI l'appelle, elle ne le duplique pas. |
| Liaison Google (OAuth, jetons chiffrés, révocation) | Réutilisée telle quelle : les boutons de l'interface appellent `/api/google/start` |
| `runAgent`, garde-fous, évaluations, Constitution | Aucune IA hors de `runAgent` (règle de `CLAUDE.md`) |
| Temporal, tâches planifiées, connecteur, application Android | Indépendants de l'interface |
| Paperclip, passerelle, routeur, consignes des agents | Préservés sans modification ; seule leur place dans la navigation change |
| Moteur OpenWebUI 0.13.4 (paquet pip) et `webui.db` | Inchangés ; les 18 discussions sont gardées (partie 6, conflit 4) |
| Ancienne interface `/dashboard` | Reste en service jusqu'à la phase 5 : c'est le filet de sécurité |

## 4. Fonctionnalités à transférer

Correspondance entre les pages. Les nouvelles adresses sont en français, à la racine : elles ne croisent aucune route
d'OpenWebUI (`/c`, `/home`, `/notes`, `/calendar`, `/automations`, `/workspace`, `/admin`…).

| Ancienne page (`/dashboard/…`) | Nouvelle page | API JSON (`/api/aumatly/v1/…`) | Phase |
| --- | --- | --- | --- |
| Accueil (vue d'ensemble) | `/accueil` | `accueil` | 0 |
| Demandes | `/demandes` | `demandes` | 0 |
| Fiche d'une demande | `/demandes/[id]` | `demandes/[id]` (lecture, statut) | 0, puis 1 |
| Nouvelle demande | `/demandes/nouvelle` | `demandes` (POST : e-mail collé, CSV, exemple) | 1 |
| Brouillons, envoi, relances (dans la fiche) | `/demandes/[id]` | `demandes/[id]/brouillon`, `…/envoi` | 1 |
| Clients, Couples | `/clients`, `/clients/[id]` | `clients` | 1 |
| À traiter | `/a-traiter` | `notifications` | 1 |
| E-mails | `/emails` | `emails` (+ `/api/emails/[id]` existant) | 2 |
| Agenda | `/agenda` (≠ agenda d'OpenWebUI, désactivé) | `agenda` | 2 |
| Tâches | `/taches` | `taches` | 2 |
| Rapports | `/rapports` (onglet de l'Accueil) | `rapports` | 2 |
| Devis et contrats : prestations, contrats et paiements | `/devis`, `/devis/contrats` | `prestations`, `devis`, `contrats` (+ téléchargements existants) | 3 |
| Tableur | `/tableur` | `tableur` | 3 |
| Fichiers : Drive, Documents, éditeurs | `/fichiers`, `/fichiers/doc/[id]`, `/fichiers/sheet/[id]` | `fichiers` (+ `/api/drive/*` existant) | 3 |
| Paramètres : Mon activité, Connexions (Google, Telegram, Discord), Modèles de réponse, Profils, Abonnement, Mes données, Journal, Compte, IA, Salutation, Automatisations | Fenêtre Réglages d'OpenWebUI, groupe « Aumatly » | `profil`, `connexions`, `modeles`, `equipe`, `abonnement`, `export`, `journal`, `compte`, `reglages` | 4 |
| Aide | `/aide` | `aide` | 4 |
| Espace fondateur, Paperclip, Support | Panneau d'administration d'OpenWebUI, onglet « Aumatly » | `fondateur` (garde `ADMIN_EMAILS`) | 4 |
| Bandeau d'appel entrant | Même bandeau dans la mise en page d'OpenWebUI | `/api/appels/direct` existant | 2 |
| Connexion, inscription, mot de passe | Pages Next.js servies derrière la porte d'entrée, à l'apparence d'OpenWebUI en phase 4 | Better Auth existant | 0, puis 4 |
| Site public (`(marketing)`), `/appareil` | Inchangés : hors de l'espace connecté | — | — |

Fonctions d'OpenWebUI masquées pour les prestataires dans un premier temps : canaux, agenda et automatisations
d'OpenWebUI, aire de jeu, espace de travail. Elles font doublon avec Aumatly ou ne servent que l'équipe d'agents. Le
fondateur les garde.

## 5. Dépendances entre les deux environnements

```
Navigateur
   │  une seule adresse (aujourd'hui http://localhost:8080)
   ▼
Porte d'entrée Aumatly ── vérifie la session Better Auth (/api/aumatly/v1/session, réponse gardée 30 s)
   ├── /api/auth/*, /api/aumatly/*, /api/google/*, /api/drive/*, /api/quotes/*, /api/export,
   │   /connexion, /inscription, /mot-de-passe-oublie, /nouveau-mot-de-passe, /_next/*
   │        ──► Next.js (3000) : métier, comptes, Google, Postgres
   └── tout le reste ──► OpenWebUI (8081), interface Aumatly compilée (FRONTEND_BUILD_DIR)
                           en-têtes X-Aumatly-Email / X-Aumatly-Name posés par la porte
                           ├── passerelle des agents (4320) ──► Paperclip (3100)  [fondateur seulement]
                           └── routeur de modèles (4141)
```

- **Comptes** : Better Auth fait foi. OpenWebUI crée l'utilisateur à sa première venue. Les adresses de `ADMIN_EMAILS`
  deviennent administrateurs ; les prestataires ont le rôle `user`.
- **Cookies** : même origine pour tout. Le cookie Better Auth part avec chaque appel à l'API, sans CORS ni jeton à
  recopier.
- **Ports** : OpenWebUI passe de 8080 à 8081, sur 127.0.0.1 seulement. La porte prend 8080, donc le raccourci
  « Aumatly AI » et `http://localhost:8080` ne changent pas.
- **Ne passent pas par la porte** : l'application Android, les rappels Google, Telegram, Discord et Stripe, et les
  tâches planifiées. Ils gardent l'adresse publique du SaaS.

## 6. Conflits techniques et réponse retenue

| # | Conflit | Réponse |
| --- | --- | --- |
| 1 | Deux systèmes de comptes | Connexion par en-tête de confiance derrière la porte : un seul compte, celui d'Aumatly. La porte retire toujours les en-têtes `X-Aumatly-*` venus du navigateur avant de poser les siens. |
| 2 | Deux origines (3000 et 8080) | Une seule origine grâce à la porte. Pas de CORS, cookies normaux. |
| 3 | Les Server Actions de Next.js ne s'appellent pas depuis Svelte | API JSON `/api/aumatly/v1/*` : fines, validées par zod, filtrées par `team_id`, réutilisant les services `lib/*`. Pas de seconde version d'une règle métier. |
| 4 | OpenWebUI tourne sans compte, et l'administrateur actuel n'a pas l'adresse du fondateur | À la bascule, l'utilisateur existant de `webui.db` prend l'adresse du fondateur (sauvegarde avant, retour possible), pour garder ses 18 discussions et son rôle. |
| 5 | « (Open WebUI) » ajouté au nom | Constat 1 : permis de l'afficher « Aumatly » jusqu'à 50 utilisateurs. |
| 6 | Composants React (shadcn) contre Svelte | Les pages sont réécrites en Svelte avec les composants d'OpenWebUI. Le métier ne bouge pas. |
| 7 | Textes : traductions d'OpenWebUI (i18next, fr-FR) et textes français en dur du SaaS | Pages Aumatly en français directement, comme le SaaS. Traductions françaises d'OpenWebUI pour le reste. |
| 8 | Mises à jour d'OpenWebUI | Fork sur une branche `aumatly` partie de la v0.13.4. Modifications regroupées (nouveaux dossiers, peu de lignes changées dans les fichiers d'origine) pour reporter les nouvelles versions sans douleur. |
| 9 | Compilation gourmande (12 Go de mémoire) et disque du Mac plein | Compilation hors du Mac ; seul `build/` est copié. Les sources du fork (sans dépendances) restent dans `~/Claude/outils/open-webui-aumatly`. |
| 10 | Agents réservés au fondateur | Aucun modèle public dans OpenWebUI : les prestataires ne voient pas la passerelle. Contrôle d'accès des modèles d'OpenWebUI, vérifié par test. |
| 11 | Fonctions d'OpenWebUI dangereuses pour des clients (terminaux, exécution de code, outils et fonctions Python) | Désactivées ou réservées à l'administrateur par l'environnement (`ENABLE_*`), vérifié avant toute ouverture à un prestataire. |
| 12 | Règles de `CLAUDE.md` (stack, charte) | Constat 4 : mise à jour par le fondateur. |
| 13 | Sur une base OpenWebUI neuve, le premier compte connecté devient administrateur (il verrait les agents) | Le lanceur connecte le fondateur le premier, directement et sans passer par la porte, puis vérifie son rôle avant d'ouvrir la porte. Sans `ADMIN_EMAILS`, ou si le fondateur n'est pas administrateur, la porte reste fermée. |
| 14 | Après la connexion, Next.js rend la page de destination (`/dashboard`) dans la réponse même, sans repasser par la porte | En mode unifié, l'ancienne page d'accueil recharge vers `/accueil` du portail (`components/app/vers-portail.tsx`). |

## 7. Architecture cible

1. **Interface** : fork `open-webui-aumatly`, sur la branche `aumatly` partie de `v0.13.4`, dans
   `~/Claude/outils/open-webui-aumatly`. Compilé dans `build/`, chargé par le moteur grâce à `FRONTEND_BUILD_DIR`.
   Ajouts :
   - `src/routes/(app)/<module>/` : une route par module ;
   - `src/lib/apis/aumatly/` : client de l'API ;
   - `src/lib/components/aumatly/` : composants des pages, faits avec ceux d'OpenWebUI ;
   - modifications courtes de la barre latérale, de la fenêtre Réglages et de la redirection après connexion.
2. **Barre latérale** : apparence et comportement inchangés.
   - en tête, la section **Aumatly** : Accueil, Demandes, E-mails, Agenda, Tâches, Devis et contrats, Tableur,
     Fichiers, avec les mêmes compteurs qu'aujourd'hui ;
   - en dessous, l'assistant et les discussions ;
   - les agents et l'espace de travail pour le fondateur seulement ;
   - Paramètres dans la fenêtre Réglages ;
   - après la connexion, l'utilisateur arrive sur `/accueil` ; la nouvelle discussion reste sur `/`.
3. **Porte d'entrée** : `scripts/portail/entree.mjs`, sans dépendance, dans le style de la passerelle. Elle gère le
   HTTP et les WebSocket (OpenWebUI utilise socket.io), l'aiguillage de la partie 5, la vérification de session avec
   un cache court, la redirection vers `/connexion` et un journal dans `.data/`. En production, la même porte, ou
   Caddy avec `forward_auth`.
4. **API métier** : `app/api/aumatly/v1/**/route.ts`.
   - chaque route appelle `exigerEquipeApi()` : comme `requireTeam()`, mais renvoie 401 au lieu de rediriger ;
   - elle valide l'entrée par zod et appelle le service existant ;
   - pour une lecture qui n'existait que dans une page, la requête est déplacée dans un service de `lib/` ;
   - les liens rendus pointent vers les nouvelles adresses.
5. **Interrupteur** : `AUMATLY_PORTAIL_UNIFIE=1` dans `.env`. Il fait lancer la porte et charge l'interface Aumatly
   d'OpenWebUI. Sans lui, « Démarrer Aumatly » fait exactement la même chose qu'aujourd'hui. Retour arrière : retirer
   la ligne et relancer.

## 8. Plan de migration

Chaque phase est livrée derrière l'interrupteur. Un module n'est « migré » que si son parcours a été fait de bout en
bout dans la nouvelle interface, avec la même donnée réelle que dans l'ancienne.

| Phase | Contenu | Critère de validation |
| --- | --- | --- |
| **0. Fondations** (livrée le 7 déc., interrupteur coupé) | Ce document ; fork compilable ; porte et connexion unique ; API `session`, `accueil`, `demandes` ; barre latérale Aumatly ; pages Accueil, Demandes, fiche Demande (lecture et changement de statut) | `npm test` et `npm run typecheck` au vert ; tests d'isolation entre prestataires sur chaque route ; la porte refuse un en-tête `X-Aumatly-Email` forgé ; mêmes chiffres dans l'ancienne et la nouvelle page Accueil ; captures à 1440, 1024, 768 et 390 px |
| **1. Demandes complètes** | Nouvelle demande, brouillons IA (rédiger, appliquer un modèle, envoyer, écarter) via `runAgent`, relances, devis liés, Clients, À traiter | Une vraie demande Mariages.net traitée de l'arrivée à l'envoi depuis la nouvelle interface, envoi depuis le Gmail du prestataire |
| **2. Quotidien** | E-mails, Agenda, Tâches, Rapports, bandeau d'appel | Option d'agenda posée puis retirée ; conflit de date signalé ; e-mail relu dans Gmail |
| **3. Documents** | Devis et contrats, Tableur, Fichiers (Drive, Documents) | Devis Word et PDF identiques à l'ancienne interface ; montants calculés par le code |
| **4. Réglages et compte** | Groupe « Aumatly » dans Réglages (Google : état, photo, autorisations, déconnexion ; Telegram et Discord ; modèles ; profils ; abonnement ; données ; journal ; IA ; salutation ; automatisations à risque) ; pages de connexion à l'apparence d'OpenWebUI ; aide ; espace fondateur dans l'administration ; assistant IA des prestataires | Liaison et déliaison Google réelles ; aucune automatisation à risque activable hors des Réglages ; agents invisibles avec un compte prestataire |
| **5. Bascule** | Porte d'entrée par défaut ; les pages `/dashboard/*` renvoient vers leurs équivalents ; deux semaines d'observation ; retrait de l'ancienne interface | Aucune page `/dashboard` encore utile ; retour arrière essayé une fois ; `npm run e2e` réécrit sur la nouvelle interface |

Fichiers du dépôt touchés en phase 0 :

- nouveaux : `app/api/aumatly/v1/**`, `lib/portail/**`, `scripts/portail/entree.mjs`, tests associés, ce document ;
- modifié : `scripts/agents/portail.mjs`, une branche ajoutée pour l'interrupteur, l'ancien comportement gardé à
  l'identique.

## 9. Risques de régression

| Risque | Effet | Parade |
| --- | --- | --- |
| Un prestataire voit les données d'un autre | Grave (Constitution, art. 6) | Chaque route filtre par `team_id` ; test d'isolation obligatoire par route |
| Un en-tête de confiance forgé | Prise de compte | La porte retire tout `X-Aumatly-*` entrant ; OpenWebUI écoute sur 127.0.0.1 seulement ; test dédié |
| Un prestataire atteint les agents | Modification du code par un client | Aucun modèle public ; rôle `user` ; test avec un compte prestataire |
| Deux versions d'une règle métier divergent | Chiffres différents selon l'interface | L'API appelle les services existants ; ce qui était écrit dans une page est déplacé dans `lib/`, pas recopié |
| La porte tombe | Plus d'accès à l'interface | L'ancienne interface reste sur 3000 ; la porte est relancée avec Aumatly |
| Le WebSocket ne passe pas | Réponses des agents qui n'arrivent plus en direct | Relais WebSocket dans la porte ; sinon, socket.io repasse en requêtes longues |
| Mise à jour d'OpenWebUI | Conflits dans le fork | Modifications regroupées ; version d'OpenWebUI figée par `portail.mjs` ; mise à jour = rebasage et essais |
| Discussions du fondateur perdues à la bascule | Historique effacé | Sauvegarde de `webui.db`, puis changement d'adresse de l'utilisateur existant, réversible |
| Disque plein | Base et journaux corrompus | Compilation hors du Mac ; 6 Go à libérer conseillés avant la bascule |
| Liens rendus par le SaaS vers `/dashboard/...` | L'utilisateur retombe dans l'ancienne interface | Liens convertis par l'API ; liste des liens restants tenue dans le rapport de validation |

## 10. Décisions demandées au fondateur

1. **Licence** : avant 50 utilisateurs, garder la marque Open WebUI visible, acheter la licence entreprise, ou
   remplacer l'interface. Rien n'est à décider pendant le pilote.
2. **Charte** : tranché le 7 déc. par le fondateur. Thème d'OpenWebUI pur, sombre par défaut, ses propres composants
   (inventaire : `docs/AUDIT_COMPOSANTS_OPENWEBUI.md`). Seuls le nom et le logo sont ceux d'Aumatly.
3. **Règles du dépôt** : mettre à jour la stack et la règle 7 de `CLAUDE.md`, `DEVELOPPEMENT.md` et
   `docs/VISION-PRODUIT.md` (ligne de décision du 28 nov.).
4. **Assistant des prestataires** (phase 4) : ce qu'il doit savoir faire, toujours via `runAgent`.
5. **Disque** : libérer de la place sur le Mac avant la bascule.
6. **Activation** : `ADMIN_EMAILS` est absent du `.env`. Y mettre l'adresse de votre compte Aumatly, avec
   `AUMATLY_PORTAIL_UNIFIE=1`. Cela ouvre aussi l'espace fondateur de l'ancienne interface (lecture de tous les
   espaces) à ce compte.
