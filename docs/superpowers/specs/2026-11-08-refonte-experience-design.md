# Refonte de l'expérience Aumatly — du prototype à l'outil professionnel

Validé par le fondateur le 8 nov. 2026 (plan en 7 chantiers, ordre : Arrivée d'abord ; charte sombre conservée et
soignée ; Tâches et Tableur deviennent des entrées du menu).

## Objectif

Aumatly devient l'outil de travail quotidien des prestataires : l'expérience compte pour 70 %. On veut un produit
calme, clair, agréable, qui accompagne sans interrompre, et un vrai écart visible avec la version prototype.

Réussi quand : un prestataire qui se connecte avec Google arrive sur un espace déjà prêt (aucune « mise en place »),
valide sa fiche en un écran lisible, trouve chaque chose au premier coup d'œil, et ne voit nulle part de jargon technique,
de bandeau inutile ou de bouton en double.

## Principes (appuyés sur la recherche)

1. **Calme.** Une seule action principale par écran (bouton blanc) ; les actions secondaires en bouton discret ou dans un
   menu « … ». Pas de bandeau explicatif permanent. (Densité ordonnée et retenue des couleurs façon Linear.)
2. **Charte sombre soignée.** Fond #050505 ; surfaces étagées #0C0C0C → #111111 → #171717 (élévation par surfaces plus
   claires, sans ombre lourde ni dégradé coloré) ; séparations #1F1F1F–#292929 ; texte #F0F0F0, secondaire #8F8F8F,
   tertiaire #5C5C5C ; bleu #438BFF réservé au focus et à la sélection ; vert, orange, rouge réservés aux états. Grille de
   4 px. Contraste du texte ≥ 4,5:1.
3. **Textes humains.** Au plus une phrase utile sous un titre (≤ 80 caractères), au « vous », orientée vers ce que la
   personne obtient ; jamais de mécanique interne (« lus en direct », « tenu à jour », « rempli par Aumatly ») ni de nom
   de menu entre chevrons dans une phrase.
4. **Aide au bon moment.** Pas de visite guidée ni de liste d'étapes (NN/g : les « push revelations » sont ignorées ;
   l'aide contextuelle « pull » fonctionne). Une indication discrète, une seule fois, au moment où la fonction sert,
   refermable, retrouvable dans Aide et support.
5. **Rien de définitif en un clic.** Suppression immédiate + « Annuler » pendant 8 s (élément gardé en corbeille) ;
   confirmation seulement pour l'irréversible, avec un verbe d'action et la conséquence nommée.
6. **Mouvement utile.** 150–250 ms, ease-out ; squelettes à la forme du contenu au lieu des icônes qui tournent ;
   transitions entre graphiques en étapes simples où chaque marque reste la même donnée (Heer & Robertson, 2007) ;
   `prefers-reduced-motion` respecté (fondu simple).

## Architecture de l'information

Menu (8 entrées) : Accueil · Demandes (onglets Demandes, Clients) · E-mails · Agenda · **Tâches** · Devis et contrats
(onglets Prestations, Contrats et paiements) · **Tableur** · Fichiers (onglets Drive, Documents).

- Barre du haut : cloche, puis avatar (menu : compte, abonnement, aide, déconnexion). L'offre « Profiter de l'offre » quitte
  la barre latérale (elle reste dans Abonnement).
- Bas de la barre latérale : Paramètres ; Espace fondateur pour les adresses fondateur seulement.
- Onglets d'une section : texte souligné dans l'en-tête de page, plus de grand cadre.

## Composants communs (chantier 2)

- `PageHeader` : titre (24 px, semi-gras), sous-titre facultatif (une ligne), zone d'actions à droite (une principale).
- `SectionTabs` : onglets soulignés, sans conteneur.
- Listes : lignes de 56 px, survol qui révèle les actions, clic qui ouvre le détail ; même composant pour demandes,
  tableaux, fichiers, tâches.
- États vides : icône statique, titre court, une phrase, une action.
- Notifications : toasts en bas, avec action « Annuler » quand c'est réversible.
- Cartes de chiffres : surface neutre, chiffre en grand, libellé atténué ; aucun dégradé.

## Chantier 1 — Arrivée

- **Plus de guide « Mise en place »** (composant et pastille retirés). Les étapes deviennent automatiques ou contextuelles :
  Google relié dès la connexion (une autorisation pour toutes les applications) ; réception des demandes Mariages.net par
  la lecture de Gmail (l'adresse de transfert reste dans Connexions pour qui n'a pas Google) ; alertes téléphone proposées
  une fois, discrètement, à l'arrivée de la première demande ; première réponse : bouton principal sur la fiche demande.
- **Fenêtre de bienvenue** (remplace « Votre fiche est prête ») : titre « Bienvenue, {prénom} », une phrase ; un résumé
  lisible en trois blocs — Votre activité (nom, métier, ville, zone, présentation), Vos coordonnées (téléphone, site,
  adresse de réponse, signature), Vos offres et votre ton (offres, tarifs, ton) — chaque bloc avec « Modifier » qui le passe en édition sur
  place ; ce qui manque apparaît « À compléter » sans alerte ; l'origine en une ligne discrète en bas ; boutons
  « C'est parfait » (principal) et « Plus tard ». Aucun avertissement technique (IA absente : les champs concernés restent
  simplement à compléter).
- **Pendant la collecte** : écran d'attente sobre (squelette du résumé), sans pourcentage ni jargon.

Critères : plus aucun élément « Mise en place » dans l'interface ; la validation enregistre la fiche comme aujourd'hui ;
tests UI de la fenêtre (affichage, modification d'un bloc, validation, plus tard) ; e2e d'arrivée mis à jour.

## Chantier 2 — Fondations visuelles, menu, Accueil

- Nouveaux jetons de surface et de texte dans `app/globals.css` (charte conservée, étagement précisé).
- Composants communs ci-dessus, appliqués à toutes les pages.
- Accueil : salutation + une phrase d'état ; une liste « À faire » (réponses à préparer, relances, rappels, tâches du
  jour) ; quatre chiffres neutres ; pipeline sans menu déroulant natif (déplacement par menu d'actions) ; plus de bouton en
  double.

## Chantier 3 — Tâches

- Page `/dashboard/taches` au menu (l'ancienne adresse sous Agenda redirige). Liste groupée : En retard, Aujourd'hui, À venir,
  Terminées ; « Les miennes / Toute l'équipe » ; « Nouvelle tâche ».
- Modifier (titre, description, date, durée, personne) et **supprimer** (corbeille + « Annuler » 8 s ; suppression réservée
  au créateur ou au propriétaire de l'espace), avec trace dans le fil de l'équipe.
- Tâche ouverte en panneau latéral découpé : Détails, Planning, Équipe, Échanges.
- Agenda : rendez-vous, mariages, dates bloquées et événements Google seulement.

Critères : migration (colonne de suppression douce), service zod, tests nominal/erreur/isolation, UI et e2e.

## Chantier 4 — Tableur

- Entrée **Tableur** : ouvre directement le tableur Aumatly avec ses onglets (Demandes, E-mails, Tarifs, Devis).
- Sélecteur « Tous les tableaux » : liste verticale (une ligne par tableau : logo, nom, date, auteur), recherche,
  « + Nouveau tableau » ; propositions « Voulez-vous créer… ? » discrètes dans ce sélecteur.
- L'onglet Fichiers › Tableaux disparaît (les tableurs restent visibles dans Drive).

## Chantier 5 — E-mails

- Un cadre « Activité » : bascule Calendrier ⇄ Statistiques ; les cases (une par jour) glissent vers la colonne de leur mois
  puis s'empilent en barres, dans le même style ; retour inverse ; fondu si mouvement réduit.
- « Voir plus » : plein écran avec toutes les statistiques (mois, jours de la semaine, heures, catégories, tableau).
- Les cartes de répartition et de classement résumées en une ligne de chiffres au-dessus de la liste.

## Chantier 6 — Paramètres

- Une seule recherche : celle de la barre latérale des réglages ; la page d'accueil des réglages liste les catégories sans
  second champ ni compteur d'usage (déplacé dans Abonnement et Intelligence artificielle).

## Chantier 7 — Textes

- Réécriture de tous les titres, sous-titres, boutons, états vides et messages, selon le principe 3 ; options rares rangées
  dans « … » ou sous « Plus d'options ».

## Hors périmètre

- Changement de charte (clair, nouvelle palette) ; refonte du robot Mariages.net ; application Android.

## Vérification

Chaque chantier : `npm test`, `npm run typecheck`, `npx vitest run`, e2e sur construction de production, captures
1366 px et 390 px sans débordement, ligne ROADMAP, commit, push sur `plan-de-controle`, mise à jour du Mac.
