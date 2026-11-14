# Centre des automatisations — conception (chantier 10)

Date : 14 novembre 2026. Décision du fondateur du même jour (`docs/VISION-PRODUIT.md`, partie 4) : « Toujours
accepter » et « Ne plus jamais demander » ne se règlent que dans les Paramètres ; activer une automatisation à risque est
un acte délibéré (risque expliqué en clair, activation confirmée, inscrite au journal, visible là où elle agit, retirée
en un clic) ; l'utilisateur en prend l'initiative et accepte que l'IA puisse se tromper sur ce périmètre. Priorité « très
haute », deuxième dans l'ordre de construction. Le fondateur a laissé les choix de réalisation (« continue, je te fais
confiance ») : les décisions ci-dessous sont celles de l'ingénieur, à corriger s'il le souhaite.

## Intention

Que personne ne découvre après coup qu'un e-mail est parti en son nom. Ce qu'Aumatly fait seul se lit et se règle à un
seul endroit ; ce qui part sans relecture n'est jamais activé par mégarde, et chaque activation se prouve (qui, quand,
quel avertissement affiché).

## Constat

- Les trois automatisations existent déjà (colonnes de `teams`) : brouillon à chaque demande (`autoDraft`, activé par
  défaut), première réponse envoyée seule (`autoReply`), relances envoyées seules (`autoFollowUp`), plus les délais de
  relance (`followUpDays`).
- Elles se règlent aujourd'hui dans Connexions et intégrations, section « Réponses et relances » : trois interrupteurs et
  un bouton « Enregistrer » communs. Activer l'envoi sans relecture demande un clic, sans explication du risque, sans
  confirmation ni trace.
- Aucun parcours ne propose « Toujours accepter » au moment d'agir (vérifié le 14 nov.) : rien à retirer ailleurs.
- Le schéma est gelé tant que le travail du fondateur sur les transferts d'appels n'est pas intégré (`lib/db/schema.ts`
  et une migration 0036 en cours sur son Mac).

## Ce qui est décidé

1. **Une page « Automatisations » dans les Paramètres** (`/dashboard/parametres/automatisations`), groupe « Connexions et
   intelligence artificielle ». Deux sections, aux mêmes gestes que les autres pages des Paramètres :
   « Préparer pour vous » (rien ne part : le brouillon) et « Envoyer à votre place » (désactivé par défaut : première
   réponse, relances et leurs délais). En pied de page, ce qu'aucun réglage n'ouvre : les réponses Mariages.net et les
   prix (catalogue du prestataire) attendent toujours sa validation.
2. **Activer un envoi sans relecture passe par une fenêtre de confirmation** : ce qui change, quand rien ne part (les
   garde-fous), le risque en clair, et une case à cocher « J'ai compris : je prends la responsabilité de ces envois. »
   Le bouton d'activation reste inactif tant que la case n'est pas cochée. Annuler laisse tout tel quel.
3. **Désactiver se fait en un clic**, sans fenêtre. Le brouillon (sans risque) s'active et se désactive aussi en un
   clic.
4. **Chaque changement est inscrit au Journal** (table `activity_logs` existante : équipe, personne, date) avec un code
   d'action structuré : `AUTOMATION_ON:<id>:<version de l'avertissement>` ou `AUTOMATION_OFF:<id>`. La version prouve
   quel texte a été affiché ; un avertissement modifié change de version, et une activation envoyée avec une ancienne
   version est refusée (« relisez l'avertissement »). Le Journal affiche « Envoi automatique de la première réponse
   activé : Camille Martin ». Chaque ligne de la page rappelle la dernière activation ou désactivation (« Activé le
   14 nov. 2026 à 18:05 par Camille Martin. »).
5. **Garde-fous côté serveur** : seul le propriétaire de l'espace modifie ; une automatisation indisponible ne s'active
   pas (envoi d'e-mails non configuré sur le serveur ; première réponse fermée pendant la phase de lancement, quand le
   profil de l'agent de rédaction n'autorise pas l'envoi sans validation ; relances réservées aux offres qui les
   incluent) ; un réglage déjà dans l'état demandé ne fait rien et n'écrit rien (mise à jour conditionnelle, une seule
   ligne au Journal même en cas de double clic). Désactiver reste toujours possible, même quand l'automatisation est
   devenue indisponible : l'interrupteur montre l'état réel enregistré, et une ligne dit qu'elle attend (« En attente :
   l'envoi d'e-mails n'est pas encore configuré sur le serveur. »). Un envoi automatique activé avant ce centre, donc sans
   confirmation au Journal, le dit aussi (« désactivez puis réactivez pour l'inscrire au Journal »).
6. **Visible là où elle agit** : quand un envoi automatique est réellement actif, la page Demandes l'indique sous son
   titre, avec un lien vers le réglage ; la mention « (automatique) » de la prochaine relance reste sur la fiche.
7. **Connexions** perd sa section « Réponses et relances » ; l'accueil des Paramètres montre l'état (« Rien ne part sans
   vous » ou « 1 envoi automatique ») ; l'article d'aide sur les relances pointe vers la nouvelle page, et un article
   explique le centre.

## Approches considérées

- **A. Page dédiée, une action par interrupteur, journal dans `activity_logs` (retenue)** : chaque changement est un
  acte séparé, donc confirmable et traçable un par un ; aucun changement de schéma.
- B. Garder le formulaire commun de Connexions et ajouter une confirmation à l'enregistrement : mêle connexions et
  automatisations, et un seul bouton pour trois réglages rend la trace par automatisation confuse.
- C. Attendre le dégel du schéma pour une table dédiée aux consentements (versions, textes, avant et après) : plus
  complet pour le futur journal des validations, mais bloqué par le travail en cours du fondateur. Le format d'action
  choisi en A se reprend tel quel le jour où cette table existe.

## Contraintes

- Aucune modification de `lib/db/schema.ts` ni de migration ; les nouveaux codes d'action vivent dans
  `lib/automations/`.
- Constitution au-dessus : aucun réglage n'ouvre l'envoi Mariages.net sans validation, un prix fixé par l'IA, ni
  l'envoi, l'archivage ou la suppression d'e-mails du prestataire ; les fondations (idempotence, `team_id`, traces,
  `AGENTS_DISABLED`) ne bougent pas.
- Charte sombre, couleurs par variables, une seule action principale par écran, 1366 et 390 px sans débordement, textes
  conformes à `tests/textes.test.ts` (pas de point médian, phrase sous le titre de 80 caractères au plus).
- Service validé par zod ; tests : cas nominal, cas d'erreur, isolation entre prestataires.

## Laissé à la réalisation

- Les textes exacts des avertissements (relus pour être concrets et honnêtes), la mise en page fine des lignes.
- Le journal des validations complet (avant et après, agent, données) reste un chantier à part, après le dégel du
  schéma ; les conditions d'utilisation qui reprennent la règle de responsabilité sont à rédiger avec un avocat.
