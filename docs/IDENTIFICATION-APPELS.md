# Identification des appels entrants

## But
Quand un couple appelle le prestataire, l'écran d'appel affiche sous le numéro, en gris : « Léa & Thomas · Mariages.net · 14 juin 2027 · Lyon ». D'un geste, le prestataire ouvre toute l'offre.

## Ce qui fonctionne dès maintenant (sans application à installer)
1. **Numéros au format international** : chaque demande garde son numéro normalisé (`leads.phone_e164`, `lib/phone.ts`). « 06 12 34 56 78 », « +33 6… », « 0033 6… » désignent le même couple.
2. **Google Contacts** (service « Contacts » de la liaison Google) : chaque nouvelle demande avec un numéro crée un contact « Léa & Thomas (Mariages.net) » dans le groupe « Aumatly », avec la ligne « Mariages.net · 14 juin 2027 · Lyon » (champ entreprise), le résumé de la demande et le lien vers la fiche. Android et iPhone (compte Google avec Contacts activé) affichent ce nom quand le couple appelle ; la fiche contact ouvre l'offre.
3. **Fiche d'appel** `/dashboard/appel?numero=…` : numéro, nom en gris, date, lieu, invités, budget, message, boutons « Voir toute l'offre » et « Rappeler » ; numéro inconnu → « Créer une demande » avec le numéro déjà rempli. Utilisable aussi sur ordinateur en tapant le numéro qui sonne.
4. **API pour l'application mobile** (jeton par téléphone créé dans Connexions → Appels entrants, seule son empreinte est gardée, révocable) :
   - `GET /api/appels/identifier?numero=0612345678` → `{ found, caller: { name, label, url, status } }`
   - `GET /api/appels/annuaire` → tous les numéros de l'équipe triés par ordre croissant (format attendu par iOS)
   - en-tête `Authorization: Bearer aum_…` ; sans jeton valide : 401.

## Ce qu'une application web ne peut pas faire (limite des systèmes, pas d'Aumatly)
Aucun site web, même ouvert en arrière-plan, ne peut écrire sur l'écran d'appel d'un téléphone ni d'un ordinateur. Il faut une petite application mobile native :

| | iPhone | Android |
| --- | --- | --- |
| Mécanisme | Extension CallKit « Call Directory » : l'app télécharge `/api/appels/annuaire` et iOS affiche le libellé sous le numéro (« Identifié par Aumatly ») | Rôle « identification d'appel » (`CallScreeningService`) + petite fenêtre par-dessus l'écran d'appel |
| Toucher pour voir l'offre | Impossible sur l'écran d'appel iOS ; la fiche s'ouvre depuis l'app ou la notification après l'appel | Possible : la fenêtre ouvre `/dashboard/appel?numero=…` |
| Limite | Si le numéro est déjà dans les contacts de l'iPhone, iOS affiche le contact (pas le libellé) | Autorisations « Téléphone » et « affichage par-dessus » à accepter ; comportement variable selon les marques |
| Réglage côté pro | Réglages → Téléphone → Blocage et identification → activer Aumatly | Choisir Aumatly comme application d'identification d'appel |

Conseil : commencer par Google Contacts (déjà opérationnel, zéro installation), et développer l'app (Expo/React Native avec module natif) quand le pilote confirme l'intérêt. Toute l'API côté serveur est prête.
