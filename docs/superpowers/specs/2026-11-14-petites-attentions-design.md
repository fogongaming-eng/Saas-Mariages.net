# Petites attentions — conception

Date : 14 novembre 2026. Validé par le fondateur (« oui c'est bien, continue, je te fais confiance »).

## Intention

Que la personne se sente accueillie et à l'aise, avec des attentions qui changent l'impression d'ensemble du logiciel.
Une seule matière visuelle les relie : **la case** du calendrier d'activité (un jour, une case qui s'allume). Elle écrit,
elle attend, elle charge, elle accompagne la mise en place.

## Ce qui est décidé

1. **L'Accueil salue avec le calendrier, à la place de « Bonjour Axel » en texte.** Une fois par ouverture d'Aumatly
   (pas à chaque retour sur l'Accueil), les cases écrivent un mot en moins d'une seconde, le gardent environ trois
   secondes, puis chacune prend la couleur réelle de son jour (quatre à cinq secondes en tout). Le titre « Bonjour
   Axel » reste pour les lecteurs d'écran.
   - Mots : « Bienvenue » la toute première fois ; « Bon retour » après sept jours sans visite ; sinon selon l'heure de
     Paris : « Bonjour » le matin (5 h à 11 h), « Hello », « Salut » ou « Coucou » dans la journée, « Bonsoir » à partir
     de 18 h.
   - Téléphone : le calendrier défile doucement pour montrer tout le mot, puis s'arrête sur les semaines récentes.
   - Mouvement réduit : le mot s'affiche sans glisser, puis un fondu révèle le calendrier.
   - Le calendrier de l'Accueil reste simple : les cases, la légende, un clic sur un jour ouvre son détail ; la bascule
     Statistiques et « Voir plus » restent dans E-mails.
   - Les profils d'équipe (cuisine, service) gardent leur accueil : leurs tâches, avec « Bonjour » en texte.
2. **Réglage dans les Paramètres** (demande du fondateur) : « Salutation » propose trois choix : le calendrier écrit le
   mot (par défaut), un texte au-dessus du calendrier (« Bonjour Axel », « Bienvenue »…), ou rien.
3. **Mise en place** : dans un espace neuf, le calendrier écrit « Bienvenue », puis trois bandes de cases s'allument au
   fil des étapes : Google relié, fiche de l'activité validée, premier e-mail rangé. Une seule action à la fois ; deux
   clics en tout (relier Google, valider la fiche), la troisième étape arrive toute seule.
4. **Page 404** : les cases écrivent « 404 », puis brillent doucement ; une phrase claire et le chemin du retour.
5. **Chargement** : une vague de cases qui s'allument, au centre de la zone de contenu, qui n'apparaît qu'après un court
   délai (une navigation rapide ne fait rien clignoter).

## Approches considérées

- **A. Le calendrier existant porte la salutation (retenue).** Les mêmes cases, déjà placées par le cadre « Activité »,
  changent de couleur selon un motif de lettres ; aucune seconde grille. La transition vers les vraies couleurs montre
  que le mot était fait des jours eux-mêmes.
- B. Une grille décorative séparée qui s'efface pour laisser place au calendrier : plus simple, mais deux objets
  différents et un saut visuel ; le lien « le mot est fait de tes jours » disparaît.
- C. Un écran de bienvenue plein écran à la connexion : bloque l'accès quelques secondes ; refusé (la personne veut
  d'abord accéder au logiciel).

## Contraintes

- Charte sombre, couleurs par variables ; mouvement doux (150–250 ms par étape, sauf le mot tenu) ; une seule action
  principale par écran.
- Le réglage « Salutation » est gardé dans un cookie du navigateur, lu par le serveur : aucun saut d'affichage, et aucune
  modification du schéma de la base tant que le travail en cours du fondateur sur les appels (schéma et migration 0036
  non validés sur son Mac) n'est pas intégré. Conséquence : le choix vaut pour un navigateur.
- 1366 px et 390 px sans débordement de la page.

## Laissé à la réalisation

- Le dessin exact des lettres (police de points sur sept lignes, minuscules sur cinq lignes, capitales et lettres
  hautes sur sept).
- Le rythme exact (dans les bornes ci-dessus) et le motif de la vague de chargement.

## Révision du 14 novembre, 12 h 11 (décision du fondateur)

« Profiter des blocs pour une animation de bienvenue, pas tout faire autour des blocs ; le but est d'être pro et
clair. » Les cases ne servent plus qu'à la salutation du calendrier (points 1 et 2, inchangés). La mise en route devient
une liste de trois étapes en clair (coche, état, une seule action) ; la page introuvable redevient un texte sobre ; le
chargement est une fine barre de progression en haut de l'écran, qui n'apparaît que si la page tarde plus de 400 ms,
la page affichée restant en place.
