---
title: Principes UX d'Aumatly
version: 1.0
owner: fondateur
scope: global
---

# Principes UX d'Aumatly — Le paroxysme de l'expérience

> Une interface qui se fait oublier. Le pro doit sentir qu'Aumatly lui rend du temps, jamais qu'il lui en prend.

Ces principes sont non negociables. Tout agent, toute fonctionnalite, toute refonte les respecte. En cas de conflit, le principe de simplicite l'emporte.

## 1. Zero friction

- Trois clics maximum entre l'intention et le resultat pour toute action courante.
- Pas de page intermediaire sans valeur.
- Pre-remplissage maximal : l'IA prepare, le pro valide.
- Raccourcis clavier pour les actions repetees.
- Pas de modal bloquant pour une action reversible ; toasts et panneaux lateraux.

## 2. Clarte cognitive

- Une seule action principale par ecran, visuellement dominante (bouton emeraude).
- Hierarchie typographique stricte.
- Libelles en langage metier du prestataire.
- Etats vides explicites avec bouton d'action.
- Pas de surprise : chaque action annonce son effet et son cout.

## 3. Feedback immediat

- Moins de 100 ms pour tout feedback local.
- Moins de 1 s pour toute operation reseau simple ; au-dela, indicateur de progression.
- Optimistic UI pour les actions reversibles.
- Toast de confirmation pour toute action irreversible reussie.
- Jamais de spinner nu : toujours un message.

## 4. Micro-interactions soignees

- Transitions de 150 a 250 ms (ease-out).
- Hover et focus visibles ; focus ring emeraude.
- Skeleton screens plutot que spinners.
- Animations de succes legeres.
- Pas d'animation decorative qui ralentit.

## 5. Esthetique premium (style shadcn/ui neutre)

- Fonds blancs, gris neutres, une seule police sans empattement.
- Vert emeraude uniquement pour Connecte / action principale / succes.
- Primitives shadcn intactes ; variantes d'etat du badge (success, warning, muted).
- Espacement genereux.
- Icones alignees dans les boutons ; vrais logos des services.
- Pas de debordement horizontal a 1366 px et 390 px.

## 6. Performance percue

- Time to first paint sous 1,5 s.
- Code splitting par route ; pas de bundle > 200 ko gzippe par page.
- Images optimisees, lazy loading.
- Prechargement des donnees probables.

## 7. Accessibilite et inclusivite

- Contraste AA minimum.
- Navigation clavier complete.
- Labels ARIA sur les actions sans texte visible.
- Messages d'erreur actionnables.
- Pas de couleur seule pour transmettre une information.

## 8. Simplicite comme garde-fou (score UX)

Toute proposition est notee sur 10 selon : reduction des clics (2), clarte (2), feedback/reversibilite (2), performance (1,5), coherence design (1,5), accessibilite (1). Seuil : 8/10. La simplicite gagne toujours.

## 9. Anti-patterns interdits

Surcharge d'information, pop-ups bloquants, formulaires > 4 champs sans etapes, animations bloquantes, erreurs techniques exposees, duplication de boutons, chargements sans duree.

## 10. Mesure

- Chaque fonctionnalite declare un indicateur de succes UX.
- Les propositions sans metrique mesurable sont rejetees.
- Les regressions UX bloquent la mise en production.
