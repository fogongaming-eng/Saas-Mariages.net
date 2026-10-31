---
title: Design system UI d'Aumatly
version: 1.0
owner: fondateur
scope: global
---

# Design system UI d'Aumatly

## Tokens

- Couleur principale (action) : vert emeraude (emerald-600 / emerald-500 hover).
- Fond : blanc (bg-white), gris neutres (bg-muted, bg-neutral-50).
- Texte : text-neutral-900 (titre), text-neutral-600 (corps), text-neutral-400 (legende).
- Bordure : border-neutral-200.
- Rayon : rounded-md (6px) par defaut, rounded-lg (8px) pour les cartes.
- Ombre : shadow-sm uniquement.

## Composants (shadcn/ui)

- button.tsx, badge.tsx, dropdown-menu.tsx : versions fondateur.
- Ajouts : icones alignees dans les boutons, variantes d'etat du badge (success, warning, muted), badge en span.
- References : components/ui/integrations.tsx, components/app/help-menu.tsx.

## Conventions

- Un seul bouton principal par ecran.
- Boutons secondaires en outline ou ghost.
- Badges pour les statuts.
- Pas de style inline ; tout via classes Tailwind.
- Verification obligatoire : 1366 px desktop et 390 px mobile, sans debordement horizontal.

## Voir aussi

- Design_System.md (v2, candidate dark tactile chromatic, issu des chartes graphiques dans _inputs/).
- UX_Principles.md (principes UX non negociables).
