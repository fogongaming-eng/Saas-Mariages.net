# Mémoire de l'équipe

Ce que l'équipe a appris et ne doit pas réapprendre. Une leçon par ligne, datée, avec la tâche ou le commit qui la
justifie. Tenue par l'agent « Mémoire de l'équipe » ; tout agent peut proposer un ajout par une demande de fusion.
Une leçon devenue fausse est supprimée, pas annotée.

## Produit

- 2026-11-14 — Les cases du calendrier d'activité servent seulement l'animation de bienvenue ; le reste de
  l'interface reste professionnel et clair (décision du fondateur, 12 h 11).
- 2026-11-14 — Les automatisations à risque (envoi sans relecture) ne s'activent que dans Paramètres ›
  Automatisations, après un avertissement accepté, et chaque activation est inscrite au Journal.

## Technique

- 2026-11-14 — Les colonnes `timestamp` sans fuseau sont lues comme de l'UTC : toute base (PGlite, moteur local,
  serveur) doit écrire en UTC, sinon chaque heure affichée est décalée.
- 2026-11-14 — Une alerte qui interroge le serveur « depuis » un instant doit partir de l'horloge du serveur, jamais
  de celle du navigateur (l'hydratation et le décalage d'horloge font manquer des événements).
- 2026-11-14 — Une clé étrangère `NOT NULL` ne peut pas avoir `ON DELETE SET NULL` : la suppression du parent échoue.
  Choisir `CASCADE` (la ligne n'a pas de sens sans son parent) ou rendre la colonne facultative.
- 2026-11-14 — Pas d'accent dans une adresse d'API : l'application Android l'appelle telle quelle.

## Façon de travailler

- Le test qui prouve le besoin s'écrit avant le code, et on le voit échouer pour la bonne raison.
- Une page se vérifie à 1366 px et à 390 px, sans débordement ni erreur dans la console.
