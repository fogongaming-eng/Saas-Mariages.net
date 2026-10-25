# Identification des appels entrants (Android)

## Ce que voit le prestataire

Quand un couple appelle d'un numéro absent de ses contacts, comme sur WhatsApp : le numéro, puis **en petit et en gris le nom du couple**, la ligne « Mariages.net · 14 juin 2027 · Lyon » et **« Voir plus »**. Avant de décrocher ou pendant l'appel, « Voir plus » ouvre la fiche complète : coordonnées, date, lieu, invités, budget, notes, toute la conversation (messages du couple et réponses envoyées) et les appels précédents. Le bandeau disparaît quand l'appel se termine ; une notification permet de retrouver la fiche ensuite.

Pendant que le téléphone sonne, l'espace web ouvert sur l'ordinateur affiche aussi l'appel (nom du couple ou « numéro inconnu → créer une demande »).

Aucun ajout dans les contacts du téléphone : les clients ne sont pas mélangés au carnet d'adresses personnel.

## Installer (prestataire)

1. **Connexions → Appels entrants → Relier mon téléphone Android** : un QR code s'affiche (code à usage unique, valable 10 minutes).
2. Sur le téléphone, scanner le QR code : la page `/appareil` propose de télécharger l'application (`/android/aumatly.apk`), puis ouvre le lien d'appairage `aumatly://appairer`.
3. L'application demande trois autorisations, chacune expliquée : identification des appels (rôle Android « filtrage d'appels », aucun appel n'est bloqué), affichage par-dessus l'appel, suivi de l'appel ; les notifications sont facultatives.

Android 10 ou plus récent. Sur iPhone, Apple ne permet pas d'afficher ces informations ni un bouton sur l'écran d'appel.

## Fonctionnement

- **Annuaire local** : l'application télécharge les numéros des demandes de l'équipe (`GET /api/appels/annuaire`) à l'appairage puis toutes les 30 minutes : le nom s'affiche instantanément, même sans réseau.
- **À chaque appel** d'un numéro absent des contacts, Android appelle le service `CallScreener` ; l'application laisse passer l'appel immédiatement, affiche le bandeau si le numéro est connu, puis signale l'appel (`POST /api/appels/evenement`, état `sonne`) : le serveur renvoie le couple à jour (demande arrivée depuis la dernière synchronisation) et l'ordinateur affiche l'alerte. Fin d'appel : état `termine`.
- **Voir plus** : `GET /api/appels/fiche/{id}`, sans brouillon ni donnée d'une autre équipe.
- **Accès du téléphone** : jeton `aum_…` par appareil, dont seule l'empreinte est gardée ; révocable dans Connexions ; il cesse de fonctionner si la personne quitte l'équipe.
- **Vie privée** : l'application ne lit ni les contacts, ni le journal d'appels, ni les SMS. Un numéro qui ne correspond à aucune demande est effacé du serveur au bout de 24 heures (`lib/housekeeping.ts`). Aucune sauvegarde Android des données de l'application.

Code : `android/` (Kotlin, sans dépendance réseau externe), `lib/calls/`, `app/api/appels/`, `app/appareil/`.

## Tests

- Serveur : `tests/calls.test.ts` (appairage, jeton, fiche, cloisonnement des équipes, ménage).
- Application : tests unitaires (`android/app/src/test`) et scénario complet dans un émulateur Android à chaque modification (`.github/workflows/android.yml`, `android/ci/`) : installation, appairage, appel entrant simulé, bandeau, « Voir plus », fin d'appel. Résultats et captures sur la branche `ci/android`.

## Limites connues

- Si le couple est enregistré dans les contacts du téléphone, Android affiche le contact et n'appelle pas l'application.
- Certaines marques (Xiaomi, Huawei…) demandent d'autoriser en plus « l'affichage de fenêtres en arrière-plan » ou de désactiver l'optimisation de batterie pour l'application.
- Signature : la version actuelle est signée avec la clé « pilote » du dépôt. Avant une diffusion large, créer la clé de production (workflow « Créer la clé Android », voir [MISE-EN-PRODUCTION.md](MISE-EN-PRODUCTION.md)) ; les téléphones déjà équipés devront réinstaller l'application une fois.
- À partir de 2027, Google exigera que les applications installées hors Play Store soient enregistrées par un développeur vérifié (nom du paquet `fr.aumatly.app` et empreinte de la clé).
