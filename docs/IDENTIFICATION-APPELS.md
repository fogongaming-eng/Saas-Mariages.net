# Identification des appels entrants (Android)

## Ce que voit le prestataire

Quand un couple appelle d'un numéro absent de ses contacts, comme sur WhatsApp : le numéro, puis **en petit et en gris le nom du couple**, la ligne « Mariages.net · 14 juin 2027 · Lyon » et **« Voir plus »**. Avant de décrocher ou pendant l'appel, « Voir plus » ouvre la fiche complète : coordonnées, date, lieu, invités, budget, notes, toute la conversation (messages du couple et réponses envoyées, jamais les brouillons) et les appels précédents. Le bandeau disparaît quand l'appel se termine ; une notification permet de retrouver la fiche ensuite.

Pendant que le téléphone sonne, l'espace web ouvert sur l'ordinateur affiche aussi l'appel (nom du couple et « Voir plus », ou « Numéro inconnu » → créer la demande). Cette alerte n'existe que si un téléphone est relié et qu'un appel a réellement été signalé.

Aucun ajout dans les contacts du téléphone : les clients ne sont pas mélangés au carnet d'adresses personnel.

## Condition : une adresse https

L'application ne parle à Aumatly qu'en https (sauf l'émulateur de test). Tant qu'Aumatly tourne seulement sur le Mac (`http://localhost:3000`), le téléphone ne peut pas le joindre : Connexions → Appels entrants le dit et ne propose pas de code. Dès qu'Aumatly est en ligne avec son adresse https (`BASE_URL`), l'appairage s'ouvre.

## Installer (prestataire)

1. **Connexions → Appels entrants → Relier mon téléphone Android** : un QR code s'affiche (code à usage unique, valable 10 minutes).
2. Sur le téléphone, scanner le QR code : la page `/appareil` propose de télécharger l'application (`/android/aumatly.apk`), puis ouvre le lien d'appairage `aumatly://appairer`.
3. L'application demande trois autorisations, chacune expliquée : identification des appels (rôle Android « filtrage d'appels », aucun appel n'est bloqué), affichage par-dessus l'appel, suivi de l'appel ; les notifications sont facultatives.

Android 10 ou plus récent. Sur iPhone, Apple ne permet pas d'afficher ces informations ni un bouton sur l'écran d'appel.

## Fonctionnement

- **Annuaire local** : l'application télécharge les numéros des demandes de l'équipe (`GET /api/appels/annuaire`) à l'appairage puis toutes les 30 minutes : le nom s'affiche instantanément, même sans réseau. Les numéros saisis de toutes les façons (06…, +33 6…, 0033 6…) sont comparés au format international.
- **À chaque appel** d'un numéro absent des contacts, Android appelle le service `CallScreener` ; l'application laisse passer l'appel immédiatement, affiche le bandeau si le numéro est connu, puis signale l'appel (`POST /api/appels/evenement`, état `sonne`) : le serveur renvoie le couple à jour et l'ordinateur affiche l'alerte (`GET /api/appels/direct`, interrogé toutes les 4 secondes, onglet visible). Fin d'appel : état `termine`.
- **Voir plus** : `GET /api/appels/fiche/{id}`, sans brouillon ni donnée d'une autre équipe.
- **Accès du téléphone** : jeton `aum_…` par appareil, dont seule l'empreinte est gardée ; retirable dans Connexions ; il cesse de fonctionner si la personne quitte l'équipe. L'échange du code est limité à 10 essais par 10 minutes et par adresse.
- **Vie privée** : l'application ne lit ni les contacts, ni le journal d'appels, ni les SMS. Un numéro qui ne correspond à aucune demande est effacé du serveur au bout de 24 heures (tâche de fond du serveur, `purgeUnknownCalls`). Aucune sauvegarde Android des données de l'application.

Code : `android/` (Kotlin, sans dépendance réseau externe), `lib/calls/`, `lib/phone.ts`, `app/api/appels/`, `app/appareil/`, `components/app/appel-entrant.tsx`, carte « Appels entrants » de Connexions. Migration `0025_appels_android`.

## Tests

- Serveur : `tests/appels.test.ts` (numéros, appairage à usage unique et expiré, jeton, fiche, cloisonnement des équipes, téléphone retiré, ménage).
- Parcours réel : `e2e/parcours.spec.ts` (« appels ») : demande saisie avec un numéro, code créé par l'espace web et échangé par le téléphone, annuaire, appel signalé et affiché sur l'ordinateur, fiche, téléphone retiré.
- Application : tests unitaires (`android/app/src/test`) et scénario complet dans un émulateur Android à chaque modification de `android/` (`.github/workflows/android.yml`, `android/ci/`) : installation, appairage, appel entrant dans l'émulateur, bandeau, « Voir plus », fin d'appel. Résultats et captures sur la branche `ci/android`. `npm run android:apk` met à jour l'application téléchargeable, seulement si ce scénario est entièrement « OK ». Version livrée : 1.0.7, validée le 24 oct. 2026.

## Limites connues

- Si le couple est enregistré dans les contacts du téléphone, Android affiche le contact et n'appelle pas l'application.
- Certaines marques (Xiaomi, Huawei…) demandent d'autoriser en plus « l'affichage de fenêtres en arrière-plan » ou de désactiver l'optimisation de batterie pour l'application.
- Signature : la version actuelle est signée avec la clé « pilote » du dépôt. Avant une diffusion large, créer la clé de production (Actions → « Créer la clé Android ») ; les téléphones déjà équipés devront réinstaller l'application une fois.
- Google exigera que les applications installées hors Play Store soient enregistrées par un développeur vérifié (nom du paquet `fr.aumatly.app` et empreinte de la clé).
