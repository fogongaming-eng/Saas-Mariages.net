---
title: Design System — Dark Tactile Chromatic (v2)
version: 2.0
owner: fondateur
scope: global
source: _inputs/Charte UI.pdf, _inputs/Charte_UI_Specification_Complete_V2.pdf
status: candidate (a valider pour migration depuis v1 light)
---

# Design System — Dark Tactile Chromatic (v2)

## 0. Statut et relation avec v1

- v1 (UI_Design_System.md) : light, shadcn, action emeraude, fonds blancs.
- v2 (ce document) : dark tactile chromatic, issu des chartes graphiques.
- Decision de migration non prise. v2 est le candidat pour les nouvelles surfaces; v1 reste la prod jusqu a decision.

## 1. ADN / direction artistique

- Dark tactile minimalism : minimalisme moderne + objets numeriques en volume + animations lentes, precises, discretes.
- Sensation : calme, maitrise, profondeur.
- Personnalite : discrete, sophistiquee, technique.
- Principe : moins d effets, mieux maitrises.
- Six piliers : Obscurite, Matiere, Lumiere, Profondeur, Reflet secondaire, Noir du fond.
- Cinq principes fondamentaux : profondeur perceptible, surfaces douces, lumiere discrete, composition en couches, mouvement naturel.

## 2. Hierarchie de matiere (L0-L4)

| Niveau | Role | Traitement attendu | A eviter |
|---|---|---|---|
| L0 Fond | Espace global | #050505 ou noir tres proche; calme, stable, sans details concurrents | Fond decoratif trop visible |
| L1 Surface | Conteneur de contenu | #101010 a #191919; separation par valeur + bord discret | Toutes les surfaces au meme gris |
| L2 Objet actif | Panneau, carte | Volume plus lisible, ombre douce, liser cible si important | Ombre noire dure + bord blanc systematique |
| L3 Flottant | Popover, menu, tooltip | Plan distinct, elevation claire, backdrop blur si contexte derriere | Flou applique au contenu du menu |
| L4 Accent | Etat, action, point focal | Couleur integree au materiau ou a la lumiere | Halo neon autour de chaque element |

Regle fondamentale : chaque effet doit expliquer la matiere, la hierarchie ou l interaction. Si l effet n aide ni la lecture ni la perception du volume, le supprimer.

## 3. Palette

### Base

- #000000 noir absolu
- #050505 noir profond (fond principal)
- #090909 noir profond (zones secondaires)
- #101010 noir de surface
- #171717 / #191919 graphite
- #292929 gris de separation
- #383838 gris ardoise (contours, reliefs)
- #777777 / #858585 gris moyen (texte secondaire)
- #B9B9B9 gris clair (texte secondaire)
- #EAEAEA / #F0F0F0 / #F5F5F5 blanc doux
- #FFFFFF blanc pur (accents tres lumineux)

### Etendue chromatique

bleu #438BFF, cyan #50E4F2, violet #875BFF, rose #FF62B8, magenta #E83DCE, rouge #FF4F58, orange #FF9A48, jaune #FFE16B, vert #65E6A0, turquoise #39CDBB, indigo #484BD9, blanc irise #E9E7F2.

### Regles

- Le fond reste majoritairement noir.
- Le blanc pur est un accent, pas une couleur dominante.
- Les gris servent a dessiner les volumes et les contours.
- Les couleurs vives sont exclues de la palette de base.
- Une couleur d accent n est ajoutee que si fonction identifiable.
- Les couleurs vives viennent prioritairement du contenu, pas d effets lumineux.

## 4. Anatomie d un objet (7 couches)

| Couche | Contenu | Regle de construction |
|---|---|---|
| 01 Silhouette | Forme, taille, rayon | Forme simple et stable; le rayon appartient au composant |
| 02 Surface | Couleur de fond, texture, opacite | Fond opaque par defaut; transparence intentionnelle |
| 03 Bord / rim | Contour et reflet de tranche | 1 px en general; contraste faible au repos, plus lisible au focus/actif |
| 04 Lumiere | Reflet, degrade, refraction | Lumiere orientee, localisee, integree au volume; jamais degrade generique partout |
| 05 Profondeur | Ombre, elevation | Une ombre principale + eventuellement contact; pas de piles d ombres |
| 06 Contenu | Texte, icone, media | Toujours net; les effets de fond ne floutent pas le contenu propre |
| 07 Interaction | Hover, focus, press, disabled | Transitions coherentes; la geometrie ne saute pas entre les etats |

Contrat de composant : role, dimensions minimales, rayon, couches visuelles, etats, comportement clavier, variantes responsive, comportement si flou/animation desactives.

## 5. Flou : distinguer les techniques

| Technique | Usage | Reglage de depart | Contraintes |
|---|---|---|---|
| Backdrop blur | Separer un panneau flottant | 8-16 px; surface translucide | Appliquer au fond derriere l objet, jamais au texte |
| Surface blur | Adoucir texture/image | 4-10 px selon echelle | Pas sur petites icones, labels, controles |
| Glow / diffusion | Evoquer une source lumineuse | Flou 18-48 px, opacite 6-18 % | Localise et lie a une source visible |
| Depth of field | Hierarchie de plans | Leger; arriere-plan seulement | Eviter d obscurcir une info fonctionnelle |
| Motion blur | Suggérer un deplacement rapide | Rare; sur l objet en mouvement | Jamais necessaire pour comprendre une action |
| Shadow blur | Adoucir l ombre portee | 12-32 px selon elevation | Ne remplace pas contraste de surface ni contour |

Regle : le flou est un cout de rendu; limiter le nombre de grandes surfaces floues.

## 6. Ombres et lumiere

| Elevation | Cas d usage | Recette indicative |
|---|---|---|
| E0 | Fond et contenu integre | Aucune ombre; separation par valeur |
| E1 | Carte ou controle en surface | 0 2px 8px rgba(0,0,0,.20) |
| E2 | Carte active / panneau | 0 8px 24px rgba(0,0,0,.32) |
| E3 | Menu / popover / modal | 0 16px 48px rgba(0,0,0,.48) + ombre de contact |

- Max 2 couches d ombre (contact + diffuse).
- Ombres neutres; la couleur intervient dans un reflet ou un accent de lumiere.
- Lumiere : direction dominante, zones claires progressives, reflets limites aux surfaces qui les justifient, separation subtile, intensite accrue a l interaction.

## 7. Typographie

- Sans-serif neutre (Inter, SF Pro, police systeme).
- Titre principal 32-48 px (medium/semibold); titre de section 22-28; sous-titre 16-20; corps 14-16 (line-height 1.45-1.65); secondaire 12-14; micro-label 11-12; donnee tabulaire.
- Contraste min 4.5:1 texte courant, 3:1 texte large.
- Pas de texte flou, contour chromatique ou degrade complexe comme seul traitement typographique.

## 8. Espacement et grille

- Tokens : space-1 4, space-2 8, space-3 12, space-4 16, space-5 24, space-6 32, space-7 48, space-8 64 px.
- Grille : 12 colonnes desktop, 8 tablette, 4 mobile. Marges 32-48 / 24 / 16-20 px. Gouttieres 20-24 / 16 / 12-16 px.
- Aligner titres, surfaces, champs et actions sur les memes axes.
- Espacement interne d un objet independant de l espacement entre objets.

## 9. Formes

- Rectangles arrondis, silhouette identifiable.
- Rayon adapte a la taille : petits controles 10-14 px; objets principaux 18-28 px.
- Bordures 1 px, contraste modere.
- Cohérence des coins entre objets, boutons, panneaux, fenetres.
- Eviter bordures epaisses et formes decoratives.

## 10. Mouvement et transitions

| Type | Duree | Courbe | Regle |
|---|---|---|---|
| Micro-feedback | 100-160 ms | ease-out | Hover, press, focus color |
| Changement de surface | 160-240 ms | ease-in-out | Selection, ouverture legere |
| Popover / menu | 180-260 ms | ease-out | Opacite + translation courte (4-8 px) |
| Modal / drawer | 220-320 ms | cubic-bezier(.2,.8,.2,1) | Entree claire; sortie plus rapide |
| Transition chromatique | 240-600 ms | ease-in-out | Variation locale et douce |
| Decor ambiant | 4-12 s ou statique | lente et organique | Optionnel; ne doit pas attirer plus que le contenu |

- Courbes de reference : cubic-bezier(0.22,1,0.36,1) apparition; cubic-bezier(0.2,0.8,0.2,1) deplacement; ease-in-out transitions simples.
- Hover : scale 1 a 1.025, translateY 0 a -2 px, luminosite legere, ombre plus diffuse, reflet subtil. Duree 160-220 ms ease-out.
- Press : scale 0.985.
- Focus-visible : outline 1 px, offset 5 px.
- prefers-reduced-motion : supprimer les deplacements decoratifs; reduire les transitions a une variation d etat simple.

## 11. Reflets et chromatique

- Reflet irise : degrade a plusieurs stops, masque par une forme et une direction de lumiere.
- Refraction locale : petite zone de teinte deplacee/diffusee, attachee a un bord ou un point lumineux.
- Dispersion chromatique : decalage subtil des couleurs aux extremes d une lumiere ou d un reflet.
- Gradient organique : plusieurs nappes de couleur floutees, opacite faible, masque irregulier.
- Lueur d etat : halo court autour d une source ou d un controle actif.
- Couleur de surface : teinte legere dans le fond meme de l objet.

Methode : choisir une couleur dominante liee au contexte; ajouter une seule couleur secondaire; masquer le gradient dans la silhouette; reduire l opacite jusqu a ce que le materiau reste d abord sombre; verifier en niveaux de gris.

Composition chromatique par page : point focal, couleur dominante, couleur secondaire optionnelle. Test d equilibre : sans accents, la page reste structuree; en niveaux de gris, contenu principal et actions restent evidents.

## 12. Composants (contrat)

- Bouton : primary, secondary, quiet, destructive.
- Champ : text, search, select, multiline.
- Carte : default, interactive, selected.
- Popover, Modal, Navigation, Notification.
- Variantes limitees au role/hiérarchie; couleur, elevation, intensite = tokens configurables, pas nouveaux composants.

## 13. Etats et feedback

Default, hover, focus visible (contour 2 px, contraste fort), pressed, selected (contraste + indicateur persistant), disabled (contraste reduit, pas opacite seule), loading (indicateur discret + texte), error/success (repere semantique + texte). Navigation clavier complete.

## 14. Responsive

- Desktop : grille 12 colonnes; panneaux flottants; backdrop blur mesure; lumiere locale nuancee.
- Tablette : reduire largeur des objets et nombre de colonnes; eviter empilement de trois panneaux translucides.
- Mobile : grille 4 colonnes; controles tactiles; reduire grandes nappes floutees; surfaces opaques pour panneaux couvrants.
- Petit ecran / faible puissance : desactiver grandes animations decoratives, reduire blur/shadows; preserver etats, contrastes, retours.
- Zone tactile ~44 x 44 px.

## 15. Accessibilite et performance

- Contraste suffisant; clavier; labels ARIA; reduced motion; pas de couleur seule pour un etat.
- Performance : favoriser transform et opacity; eviter ombres enormes animees; limiter filtres couteux sur grandes surfaces; SVG optimises; tester sur mobile reel.

## 16. Anti-patterns a proscrire

Blur partout; halo autour de chaque carte; arc-en-ciel en bordure; texte floute / aberration RGB; surfaces toutes identiques; ombres empilees; effets qui remplacent le focus; animations continues partout; layout rigide a hauteur fixe; ombres noires epaisses; bordures lumineuses partout; reflets chromes systematiques; effets de verre sur chaque surface; rebonds/rotations excessifs; accumulation de degres decoratifs.

## 17. Checklist de validation

Structure, Objet, Flou, Couleur, Typographie, Interaction, Clavier, Responsive, Performance, Accessibilite, Coherence, Validation finale (contenu reel).
Decision : accepter si structure/lisibilite/etats conformes; corriger si un effet gene; refuser si le flou, la couleur ou l animation est necessaire pour comprendre une action.

## 18. Implementation technique

- Separer 4 couches : fond, objets, interactions, animations.
- HTML structure; CSS fond/grille/typo/ombres/degres/transitions; JS selection/ouverture/navigation/etats; SVG icones; WebP/PNG textures; Canvas/WebGL uniquement si 3D complexe.
- prefers-reduced-motion : transition none; will-change auto.

## 19. Tokens de reference

- Fond principal #050505; fond secondaire #101010.
- Rayon petits controles 10-14 px; objets principaux 18-28 px.
- Bordures 1 px, contraste modere.
- Deplacement survol 2-5 px.
- Reponse interaction 100-260 ms; transition ouverture 260-380 ms.
