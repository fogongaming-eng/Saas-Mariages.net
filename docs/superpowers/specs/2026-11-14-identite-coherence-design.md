# Identité sensorielle et cohérence des pages — conception (chantier 9)

Date : 14 novembre 2026. Demande du fondateur : « vérifier que tout le site suit la même esthétique et mécanique (les
connexions dans les paramètres par exemple sont à retravailler) » ; « les icônes sont à changer, le but est de trouver un
[univers] sensoriel et graphique de notre site » ; le logo reste en place. Le fondateur a laissé les choix de réalisation
(« continue, je te fais confiance ») : les décisions ci-dessous sont celles de l'ingénieur, à corriger s'il le souhaite.

## Intention

Professionnel et clair (décision du fondateur, 14 nov., 12 h 11) : des surfaces graphite calmes, la lumière seulement
là où elle veut dire quelque chose (le focus, un état), les mêmes gestes sur toutes les pages. Les cases du calendrier
restent réservées à l'animation de bienvenue : elles ne deviennent ni une décoration ni des icônes.

## Constat (audit du 14 nov., pages à 1366 et 390 px)

- La carte commune (`components/ui/card.tsx`) porte un halo bleu flou : onze pages paraissent bleutées (Intelligence
  artificielle, Profil, Rapports, Profils, Mes données, Modèles, À traiter, Abonnement, Journal, Aide, Connexions) à côté
  des pages refaites, neutres. La charte interdit le « halo autour de chaque carte » et réserve le bleu au focus.
- Connexions empile cinq cadres gris aux titres de 24 px, avec un vert écrit en dur ; ses gestes diffèrent du reste des
  Paramètres.
- Bouton « Nouveau contrat » vert (le vert est réservé aux états) ; émoji dans « Importer Excel / CSV » ; phrase de
  Profils sur trois lignes (la garde des textes ne lit pas les phrases construites) ; libellé « Onglet Tarifs non relu ».
- Icônes : un jeu générique, le même que mille logiciels.

## Ce qui est décidé

1. **Surfaces.** La carte commune perd son halo ; coins de 12 px comme les cadres refaits ; une seule surface de contenu
   (`bg-card`, bordure fine). Corrigé dans le composant : toutes les pages en profitent d'un coup.
2. **Connexions** prend la mécanique des Paramètres : en-tête de page, sections titrées à 16 px, une ligne par service
   (logo, nom, état, une action), états par les variantes communes du badge (« Connecté » en vert d'état, sans couleur
   écrite en dur). Chaque service garde son titre et son bouton « Connecter » (lecteurs d'écran, parcours de test).
3. **Icônes professionnelles et claires** : un seul jeu, une seule épaisseur de trait, une seule taille par usage
   (menu, boutons, lignes). Le choix du jeu se fait sur une planche comparative montrée au fondateur (le menu réel avec
   deux ou trois jeux ouverts et sous licence libre), avant toute migration.
4. **Petites incohérences** : « Nouveau contrat » en bouton principal standard ; plus d'émoji ; phrase de Profils
   raccourcie ; « Tarifs à relire » ; la garde des textes lit aussi les phrases construites (gabarits) ; les
   notifications de démonstration écrites comme les vraies (dates en toutes lettres, sans point médian).
5. **Visuels générés (Higgsfield)** : le compte n'a plus de crédits ; l'achat est une décision du fondateur. En attendant,
   aucun visuel n'est inventé.

## Approches considérées pour les icônes

- **A. Garder un jeu de traits, mais un seul, réglé partout (retenue pour la base)** : même épaisseur, mêmes tailles ;
  le jeu lui-même (l'actuel ou un autre jeu libre plus fin) est choisi par le fondateur sur une planche.
- B. Icônes dessinées en cases : écartée par le fondateur (les cases sont réservées à la bienvenue).
- C. Dessiner un jeu sur mesure : long, et sans gain de clarté.

## Contraintes

- Charte sombre, couleurs par variables ; aucune couleur écrite en dur dans ce qui est touché ; une seule action principale
  par écran ; 1366 et 390 px sans débordement ; textes conformes à `tests/textes.test.ts`.
- Aucun changement de schéma ni de migration (travail en cours du fondateur sur son Mac).
- Le logo ne change pas.

## Laissé à la réalisation

- La planche comparative (jeux proposés, tailles), puis la migration une fois le jeu choisi.
- L'ordre des pages vérifiées après la correction des surfaces.
