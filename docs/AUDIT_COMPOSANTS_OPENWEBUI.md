# Audit des composants d'Open WebUI réutilisables pour Aumatly

Date : 7 décembre 2026. Source auditée : Open WebUI 0.13.4 (étiquette `v0.13.4`, frontend SvelteKit + Svelte 4,
Tailwind 4), dans le fork `~/Claude/outils/open-webui-aumatly/source`, branche `aumatly`.

Ce document remplace l'approche du 28 novembre au 7 décembre (pages « inspirées » d'Open WebUI, posées dans son cadre).
Désormais, une règle : **réutiliser d'abord, adapter ensuite, reconstruire seulement quand la réutilisation est
impossible.** Chaque écran Aumatly part d'un écran ou d'un composant existant d'Open WebUI, cité ci-dessous avec son
fichier. Seuls le logo et le nom d'Open WebUI sont remplacés par ceux d'Aumatly (voir « Licence »).

## 1. Ce qu'Open WebUI fournit déjà (repris tel quel, sans code Aumatly)

| Élément Open WebUI | Fichier source | Réutilisable | Adaptations nécessaires |
|---|---|---|---|
| Cadre de l'application (barre latérale + zone principale, largeur `--sidebar-width`, repli, mobile) | `src/routes/(app)/+layout.svelte`, `src/lib/components/layout/Sidebar.svelte` | Oui, tel quel | Aucune sur le cadre ; contenu de la barre latérale adapté (§ 2) |
| Discussion avec le Décisionnaire et les agents (modèles servis par la passerelle 4320) | `src/lib/components/chat/Chat.svelte`, `Messages/*`, `MessageInput.svelte` | Oui, tel quel | Aucune : `DEFAULT_MODELS=decisionnaire`, suggestions d'accueil du Décisionnaire (lanceur) |
| Agents spécialisés (fiches modèle : rôle, consignes, outils, connaissances) | `src/lib/components/workspace/Models.svelte`, `Models/ModelEditor.svelte` | Oui, tel quel | Aucune ; réservé au fondateur (droits `USER_PERMISSIONS_WORKSPACE_*`) |
| Documents et connaissances | `workspace/Knowledge.svelte` | Oui, tel quel | Aucune |
| Outils, compétences, prompts | `workspace/Tools.svelte`, `Skills.svelte`, `Prompts.svelte` | Oui, tel quel | Aucune |
| Modèles et connexions (passerelle, routeur) | `admin/Settings/Models.svelte`, `admin/Settings/Connections.svelte` | Oui, tel quel | Aucune |
| Équipes et groupes d'utilisateurs | `admin/Users/UserList.svelte`, `admin/Users/Groups.svelte` | Oui, tel quel | Aucune (fondateur) |
| Analyses d'usage des modèles (fondateur) | `admin/Analytics/Dashboard.svelte` (onglet `admin:analytics` des réglages) | Oui, tel quel | Aucune |
| Notes, recherche, dossiers, historique des discussions | `notes/*`, `layout/SearchModal.svelte`, `layout/Sidebar/Folders.svelte`, `ChatItem.svelte` | Oui, tel quel | Aucune |
| Réglages personnels (général, interface, thème, compte, à propos) | `chat/SettingsModal.svelte`, `chat/Settings/*` | Oui, tel quel | Un onglet « Aumatly » ajouté au même registre (§ 2) |
| Notifications (toasts) | `svelte-sonner` monté dans `src/routes/+layout.svelte` | Oui, tel quel | Messages d'Aumatly en français |

## 2. Inventaire des composants repris pour les écrans Aumatly

| Élément Open WebUI | Fichier source | Réutilisable | Adaptations nécessaires |
|---|---|---|---|
| Éléments épinglés de la barre latérale (registre `getMenuItemMeta`, `isMenuItemVisible`, `menuItemPathPrefixes`, `DEFAULT_PINNED_ITEMS`) | `layout/Sidebar.svelte` (l. 132, 322-385, 1303-1340, 1553-1595) | Oui | Accueil, Demandes et Supervision ajoutés au registre : même balisage (mode replié 30 px, mode déplié `rounded-xl px-2 py-1.5 text-[0.8125rem]`), même glisser-déposer `Sortable`, même état actif |
| Épingler / désépingler depuis le menu utilisateur | `layout/Sidebar/UserMenu.svelte` (l. 69-85, 270-380) | Oui | Les trois modules Aumatly listés avec la même ligne `user-menu-row` et le même bouton d'épingle |
| Section repliable de la barre latérale | `layout/Sidebar/Section.svelte` | Oui, tel quel | Section « Activité » : modules Aumatly pas encore migrés (e-mails, agenda, tâches, devis, tableur, fichiers) |
| Pastille de non-lus | `layout/Sidebar/ChannelItem.svelte` (l. 203-209) | Oui (classes) | Compteurs Aumatly (nouvelles demandes, e-mails à revoir, tâches) |
| Ligne de la barre latérale avec icône | `layout/Sidebar/ChannelItem.svelte` (l. 79-90) | Oui (classes) | Lien vers l'ancienne interface tant que le module n'est pas migré |
| Logo et nom de la barre latérale | `layout/Sidebar.svelte` (l. 1236-1252, 1428-1452), `static/static/favicon.png` | Oui | Image remplacée par la marque Aumatly ; nom lu dans `WEBUI_NAME` |
| Page liste (en-tête titre + compteur, recherche, filtres, regroupement par période, lignes, menu de ligne, chargement) | `notes/NotesPage.svelte`, `notes/Notes.svelte` (l. 394-930) | Oui (structure et classes) | Page Demandes : lignes = demandes, regroupées par date de réception (`getTimeRange`), filtres de statut |
| Bouton de création scindé | `common/SplitCreateButton.svelte` | Oui, tel quel | « Nouvelle demande » |
| Menu déroulant d'options (filtres) | `common/DropdownOptions.svelte` | Oui, tel quel | Statut, tri |
| Menu contextuel de ligne | `common/Dropdown.svelte`, `DropdownMenu.svelte`, `DropdownSub.svelte`, modèle `notes/Notes/NoteMenu.svelte` | Oui, tel quel | Changer le statut d'une demande, ouvrir l'ancienne fiche |
| Pastille de statut | `common/Badge.svelte` (types info, success, warning, muted) | Oui, tel quel | Statuts d'Aumatly |
| Infobulle, indicateur de chargement, chargement continu | `common/Tooltip.svelte`, `Spinner.svelte`, `Loader.svelte` | Oui, tel quel | Aucune |
| Fenêtre de confirmation | `common/ConfirmDialog.svelte` | Oui, tel quel | Passage d'une demande à « Perdu » |
| Bulles de conversation (message reçu à gauche avec avatar et nom, message envoyé à droite) | `chat/Messages/UserMessage.svelte` (l. 161-200, 420-450), `Messages/Message.svelte` (largeur `max-w-[58rem]`) | Oui (structure et classes) | Fiche demande : e-mails du client et du prestataire |
| Rendu Markdown des messages | `chat/Messages/Markdown.svelte` | Oui, tel quel | Corps des e-mails |
| Avatar | `chat/Messages/ProfileImage.svelte` | Oui, tel quel | Client, prestataire |
| Zone de saisie de la discussion | `chat/MessageInput.svelte` (l. 2256-2264) ; `common/MessageComposerShell.svelte` en est la variante des canaux | Oui (classes) | Brouillon de réponse préparé par l’agent de rédaction, avec le bouton d’envoi de la discussion |
| Tableau de bord (titre, sélecteur de période, onglets `analytics-tab`, statistiques `dl`, tableau trié) | `admin/Analytics/Dashboard.svelte` (l. 350-640, style l. 973-995) | Oui (structure et classes) | Accueil (chiffres du prestataire) et Supervision (exécutions des agents) |
| Graphique d'usage par modèle | `admin/Analytics/UsageChart.svelte`, `ChartLine.svelte` | Oui, tel quel | Exécutions par agent et par jour (agents = « modèles » du graphique) |
| Liste des sessions (tableau trié, sélection de ligne) | `admin/Analytics/SessionExplorer.svelte` (l. 438-560) | Oui (structure et classes) | Historique des exécutions d'agents |
| Chronologie d'exécution | `admin/Analytics/SessionWaterfall.svelte` | Oui, tel quel | Étapes d'une exécution (`agent_steps` : appel de modèle, garde-fou, décision, escalade) |
| Onglets et lignes de réglages | `chat/SettingsModal.svelte` (registre `allSettings`, groupes), `chat/Settings/UserSettingSection.svelte`, `UserSettingRow.svelte` | Oui | Onglet « Aumatly » : espace, forfait, connexion Google, réglages pas encore migrés |
| Icônes (191, style heroicons, `className` + `strokeWidth`) | `src/lib/components/icons/*` | Oui, tel quel | Home, Activity, Calendar, TaskList, DocumentCheck, Grid, Folder, Cog6, UserBadgeCheck. Deux absentes ajoutées au même format : Inbox, Envelope |
| Thème (clair, sombre, OLED, `her`) et couleurs `--color-gray-*` | `src/app.html` (l. 47-133), `src/app.css`, `chat/Settings/General.svelte` | Oui | Thème sombre par défaut à la première visite ; le choix reste dans Réglages > Général |
| Titre d'onglet du navigateur | `common/PageTitle.svelte` | Oui, tel quel | « Demandes / Aumatly », etc. |

## 3. Ce qui n'est pas repris, et pourquoi

| Élément | Raison |
|---|---|
| Canaux, agenda, automatisations, applications d'Open WebUI | Aumatly a déjà les siens (agenda Google, flux Temporal) ; coupés par le lanceur pour éviter deux outils pour le même besoin |
| Composant de discussion complet (`Chat.svelte`) pour la fiche demande | Il suppose un historique de discussion avec un modèle ; une demande est un fil d'e-mails avec un client. On reprend ses bulles, son rendu Markdown et sa zone de saisie, pas sa logique |
| `NavigationAumatly.svelte`, `PageAumatly.svelte` (version du 7 décembre) | Composants maison ; supprimés, remplacés par le registre natif et la structure de `NotesPage`/`Notes` |

## 4. Licence

**Open WebUI** (fichier `LICENSE`, « Open WebUI License ») : BSD-3 avec une clause 4 de marque.
- Usage commercial : permis (clauses 1-3, type BSD).
- Notices : garder le copyright et la licence dans les sources et la documentation. Le fork garde `LICENSE`,
  `LICENSE_HISTORY`, `static/static/BRANDING.md` et tous les commentaires « LICENSE covers… » du code. L'onglet
  Réglages > À propos garde le copyright d'Open WebUI.
- Marque (clause 4) : interdit de retirer ou remplacer le nom ou le logo d'Open WebUI, **sauf** (i) 50 utilisateurs
  finaux au plus sur 30 jours glissants, (ii) accord écrit d'Open WebUI Inc., ou (iii) licence entreprise.
  Aujourd'hui (fondateur + comptes d'essai), Aumatly relève de (i) : le remplacement est permis.
  **Avant de dépasser 50 utilisateurs sur 30 jours**, il faut une licence entreprise ou un accord écrit, ou bien
  remettre le nom et le logo d'Open WebUI. Ce point bloque l'ouverture commerciale à grande échelle : c'est inscrit
  dans la feuille de route.
- Code antérieur au commit `60d84a3` : BSD-3 simple (`LICENSE_HISTORY`), mêmes notices.

**Dépendances** (relevé du 7 décembre) :
- Frontend, 112 dépendances directes : MIT (89), Apache-2.0 (10), BSD-2/3 (6), ISC, LIL. Plus pyodide et noVNC en
  MPL-2.0 : obligation seulement si on modifie leurs fichiers, ce qu'Aumatly ne fait pas. jszip est sous MIT ou GPL au
  choix : on retient MIT. dompurify est sous MPL-2.0 ou Apache-2.0 : on retient Apache-2.0.
- Moteur Python, 92 dépendances directes : MIT, Apache-2.0, BSD en très grande majorité. ldap3, psycopg et pyxlsb sont
  sous LGPL-3 et utilisés comme bibliothèques non modifiées, ce qui est permis pour un service en ligne. orjson est en
  partie sous MPL-2.0, sans modification.
- Aucune dépendance sous AGPL ou GPL seule. Aucune nouvelle bibliothèque n'est ajoutée par Aumatly.

## 5. Méthode de vérification

1. Mesures du DOM (Playwright) sur une page native et sur la page Aumatly construite à partir d'elle, aux mêmes
   largeurs (1440, 1024, 768, 390) et en thème sombre : largeur de la barre latérale, hauteur et rayon des éléments
   épinglés, police, taille et couleur des titres et des lignes, marges de la zone principale.
2. Captures côte à côte : Notes ↔ Demandes, Analyses ↔ Supervision, discussion ↔ fiche demande, réglages ↔ onglet
   Aumatly.
3. Parcours fonctionnels : connexion, liste, filtre, fiche, changement de statut, supervision, réglages, déconnexion.

Résultats : `docs/RAPPORT_VALIDATION_PORTAIL.md`.

## 6. Finalisation du 7 décembre au soir (demande du fondateur)

Critiques reçues : icônes approximatives, haut de la barre latérale mal agencé, bleu hors charte, statuts trop voyants,
bulles d'IA pour des échanges humains, graphiques pas à la hauteur, textes d'explication sur l'IA. Réponses, toujours
en reprenant d'abord ce qu'Open WebUI fournit :

| Besoin | Repris d'Open WebUI (fichier) | Adaptation Aumatly |
|---|---|---|
| Icônes de la barre latérale | Bibliothèque **Iconoir** (7.12.2, MIT), celle des icônes de `layout/Sidebar/icons/` | Tracés copiés tels quels depuis le paquet officiel (`home-simple-door`, `multi-bubble`, `graph-up`, `activity`, `mail`, `page`, `task-list`, `table`, `attachment`, `user-circle`, `user-crown`, `open-new-window`) au format des fichiers du dossier ; plus aucune icône dessinée à la main. Remplace les icônes heroicons de la section 2 |
| Couleurs | Échelle de gris d'Open WebUI ; teintes `--color-*` du thème (`tailwind.css`) | Palette tirée du logo : prune (50 à 950) et or (300 à 500). Le « violet » des statuts de dossiers et des étiquettes d'Open WebUI devient le prune du logo (`utils/folders.ts`, `utils/tags.ts`) ; pastilles de non-lus et contours de focus en prune ; plus de bleu (vérifié par le parcours : aucune couleur bleue calculée dans la barre latérale, les statistiques et la supervision) |
| Haut de la barre latérale | `layout/Sidebar.svelte` (bouton « Nouvelle conversation », recherche) | Libellés sur une ligne (`truncate`) ; pour un prestataire, « Nouvelle demande » (formulaire de l'ancienne interface) et pas d'indication de raccourci trompeuse (le raccourci ouvre une discussion) |
| Statuts | `chat/Placeholder/FolderStatusIcon.svelte` : glyphes des statuts de dossiers (cercle vide, demi, trois quarts, coché, tiret) | `aumatly/Etat.svelte`, `Statut.svelte` : glyphe + libellé gris, sans pastille de couleur ; prune pour ce qui est en cours (nouveau, rendez-vous, devis envoyé), gris pour répondu, signé, perdu ; un échec ou un arrêt d'urgence en simple texte prune. Remplace `Badge.svelte` sur toutes les pages Aumatly |
| Liste des conversations (barre latérale) | `layout/Sidebar/ChannelItem.svelte` (ligne de message direct : avatar rond, nom noir si non lu, gris sinon, survols) dans `layout/Sidebar/Section.svelte` | `aumatly/ConversationItem.svelte` : initiales, pastille de nouveau message sur l'avatar, aperçu du dernier message, « À répondre », date courte (`formatShortDate`) ; section « Messagerie » (la section « Conversations » d'Open WebUI reste l'historique des discussions avec l'assistant) |
| Messagerie humaine (fiche) | `channel/Messages/Message.svelte` : colonne d'avatar de 24 px, nom en 13 px, heure en 11 px grise, messages groupés par auteur avec l'heure au survol (`hover-reveal`) | `aumatly/fiche/MessageFil.svelte` : mêmes mesures (vérifiées au pixel près contre un vrai canal), en bulles : client à gauche en gris, vous à droite en prune très clair ; séparateurs de jour ; long message replié (« Afficher plus ») ; remplace les bulles de la discussion avec l'IA (`UserMessage.svelte`) |
| Pièces jointes | `common/FileItem.svelte` (variante compacte) | Nom du fichier ; un clic ouvre l'e-mail dans Gmail, dans la bonne boîte (lien de `lib/google/data-tabs.ts`) : Aumatly ne stocke pas les pièces jointes |
| Données longues (devis, profil, documents, tâches) | `notes/NotePanel.svelte` et ses onglets (`NoteEditor.svelte` : « Chat », « Comments », nombre en gris) ; `chat/Settings/UserSettingSection.svelte`, `UserSettingRow.svelte` ; tableaux des pages d'administration | `aumatly/fiche/PanneauFiche.svelte` (Profil, Devis, Documents, Tâches) : seules les données réellement enregistrées s'affichent ; devis en carte compacte dans le fil (`CarteDevis.svelte`), détail (lignes, remise, TVA, total, PDF) dans le panneau |
| Zone de réponse | `chat/MessageInput.svelte` (conteneur, classe pour classe) | Neutre : « Répondre à … », mène à la fiche complète où le brouillon de l'agent est prêt ; aucun texte d'explication sur l'IA, aucune nouvelle interface de proposition automatique |
| Statistiques | `admin/Analytics/Dashboard.svelte` (sélecteur de période, `dl`, onglets `analytics-tab`), `UsageChart.svelte` (comparaison à la période précédente), `ChartLine.svelte`, tableaux avec barre de part | `aumatly/pages/Statistiques.svelte`. `UsageChart` : propriété facultative `colorFor` (couleurs fournies par la page ; sans elle, rien ne change). `ChartLine` : dates localisées (« 7 déc. » au lieu de « 12/7 »), part en % masquée pour une seule série, repères facultatifs (`valueLabel` : valeur haute et points) |
| Dates courtes | `utils/index.ts`, `formatShortDate` | Jour et mois dans l'ordre de la langue (« 6 déc. ») au lieu de « déc. 6 » ; traductions françaises de « Today at », « Yesterday at » |

Bibliothèques : aucune ajoutée (Iconoir n'est pas une dépendance : seuls ses tracés sont copiés, avec la mention de
licence en tête de chaque fichier). Framer et 21st.dev n'ont pas servi : Open WebUI avait tout ce qu'il fallait.

## 6 bis. Corrections du 8 décembre (retour du fondateur)

Retour : « la version précédente était meilleure pour les couleurs, la barre latérale est extrêmement mal organisée,
ta version n'a plus rien à voir avec Open WebUI, les discussions doivent apparaître tout en bas ».

| Point | Avant (partie 6) | Maintenant |
|---|---|---|
| Couleurs | Palette prune et or tirée du logo, partout | Couleurs d'origine d'Open WebUI, comme la version de l'après-midi du 7 : gris de l'interface, pastilles et points de non-lu d'origine. La palette prune et or est retirée ; les fichiers d'Open WebUI retouchés pour elle (`app.css`, `tailwind.css`, `utils/folders.ts`, `utils/tags.ts`, `ChatItem`, `ChannelItem`, `RecursiveFolder`, `InboxBadge`, `InboxPanel`, `ChatList`, `FolderBoard`, `FolderPlaceholder`) sont redevenus identiques à l'original, ainsi que `UsageChart.svelte` (plus d'option de couleurs) et `utils/index.ts` |
| Discussions avec les clients | Section « Messagerie » au milieu de la barre, lignes à avatar sur deux lignes | Section « Discussions » tout en bas, à la place et au format de la liste des conversations d'Open WebUI : groupes par période (`getTimeRange` : Aujourd'hui, Hier, 7 et 30 derniers jours, mois), lignes de `ChatItem.svelte` classe pour classe (même `id`, donc mêmes tailles et marges de `app.css` ; mesures identiques vérifiées), point de non-lu d'origine, temps écoulé à droite, aperçu du dernier message et « À répondre » au survol dans la carte de `ChatHoverPreview.svelte` (`aumatly/DiscussionItem.svelte`) |
| Organisation | Messagerie, Activité, puis Dossiers et Conversations | Comme Open WebUI : action principale, recherche, éléments épinglés, section repliable « Activité » (modules pas encore migrés), puis les listes de discussions en bas. Un prestataire n'a pas de conversation avec l'assistant ni de dossier : ces deux sections n'apparaissent que s'il en a ; le fondateur garde ses conversations avec l'équipe d'agents, en dernier |
| Statuts | Glyphe prune pour les dossiers en cours | Glyphe gris pour tous (`FolderStatusIcon`), libellé plus foncé pour ce qui est en cours ; un échec ou un retard en simple texte rouge d'état |
| Fiche | Vos messages en prune clair | Vos messages en gris un cran plus clair que ceux du client (gris de l'interface) |
| Graphiques | Couleurs du logo | Couleurs d'identité d'Open WebUI (`modelColor`), comme les analyses natives |

