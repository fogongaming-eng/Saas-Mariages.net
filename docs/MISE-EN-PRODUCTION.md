# Mise en production — pas à pas

Chaque étape se fait une seule fois. Compter une demi-journée, hors délais de validation Google.

## 0. Une base dédiée à cette version

La base Supabase « Nuptia » (Paris) a reçu des migrations d'une **autre version du code** (tables `agents`, `mail_items`, `mariages_sends`… absentes de ce dépôt). Cette version ne doit pas l'utiliser : `npm run db:migrate` le détecte et s'arrête sans rien modifier. Deux possibilités :

- **recommandé** : un projet Supabase neuf pour cette version (étape 1) ;
- ou fusionner d'abord les deux versions du code dans ce dépôt, puis migrer une seule base.

## 1. Base de données (Supabase, gratuit)

1. https://supabase.com → **New project** : nom « Aumatly », région **Paris (eu-west-3)**, mot de passe fort (le garder).
2. **Connect** → *Transaction pooler* : copier l'adresse (port **6543**). C'est `POSTGRES_URL`.
3. Les tables sont créées automatiquement à chaque déploiement (`npm run build:production` applique les migrations). Toutes les tables sont fermées à l'API publique de Supabase (RLS) : l'application se connecte directement à Postgres.

L'offre gratuite de Supabase permet deux projets gratuits actifs.

## 2. Hébergement

Au choix :

- **Vercel** : *Add New → Project* → importer `fogongaming-eng/Saas-Mariages.net`. Vercel lance seul `vercel-build` (migrations puis construction). L'offre gratuite (Hobby) est réservée à un usage non commercial : passer en Pro (environ 20 $/mois) dès qu'Aumatly est vendu.
- **Netlify** (gratuit, usage commercial autorisé) : *Add new site → Import from Git* ; `netlify.toml` règle déjà la commande de construction.

Variables d'environnement à renseigner chez l'hébergeur (modèle : `.env.example`) :

| Variable | Valeur |
| --- | --- |
| `AUTH_SECRET` | `openssl rand -hex 32` — **ne plus jamais la changer** |
| `BASE_URL` | adresse publique en `https://` (ex. `https://app.aumatly.fr`) |
| `POSTGRES_URL` | étape 1 |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | étape 4 |
| `GROQ_API_KEY` | étape 5 |
| `BREVO_API_KEY`, `EMAIL_FROM`, `SUPPORT_EMAIL` | étape 6 |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | étape 7 |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN` | étape 8 |

Au démarrage, l'application vérifie la configuration (`lib/env-check.ts`) : elle refuse de démarrer sans `AUTH_SECRET`, `POSTGRES_URL` ou `BASE_URL` en https, et signale dans les journaux ce qui manque pour le reste.

Nom de domaine : facultatif pour un pilote, mais nécessaire pour la validation Google (étape 4) et pour envoyer des e-mails à votre nom.

## 3. Tâches planifiées (gratuit, Supabase)

Dans Supabase → **SQL Editor**, coller `scripts/planificateur-supabase.sql` après y avoir remplacé `https://VOTRE-ADRESSE` par `BASE_URL` et `VOTRE_CRON_SECRET` par `CRON_SECRET`, puis exécuter. Résultat : relève Gmail toutes les 3 minutes, relances, rapports et ménage toutes les heures. Vérification : `select status_code, created from net._http_response order by created desc limit 10;` (code 200 attendu ; les exécutions elles-mêmes sont dans `cron.job_run_details`).

## 4. Google (gratuit, sauf l'audit Gmail plus tard)

Sur https://console.cloud.google.com :

1. **Nouveau projet** « Aumatly ».
2. **API et services → Bibliothèque** : activer **Gmail API**, **Google Calendar API**, **Google Sheets API**, **Google Docs API**.
3. **Google Auth Platform** (écran de consentement) :
   - *Branding* : nom « Aumatly », adresse d'assistance, logo, page d'accueil (`BASE_URL`), politique de confidentialité (`BASE_URL/confidentialite`), conditions (`BASE_URL/cgv`), domaine autorisé ;
   - *Audience* : **Externe** ; ajouter le prestataire pilote dans *Utilisateurs test* ;
   - *Accès aux données* : ajouter `openid`, `email`, `profile`, `gmail.readonly`, `gmail.send`, `calendar.events`, `drive.file`.
4. **Clients → Créer un client** de type *Application Web*, avec **deux** URI de redirection :
   - `BASE_URL/api/auth/callback/google` (bouton « Continuer avec Google ») ;
   - `BASE_URL/api/google/callback` (liaison des services) ;
   - en local, les mêmes avec `http://localhost:3000`.
5. Copier l'identifiant et le secret dans `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`.
6. **Publier** : en mode « Test », l'accès expire au bout de 7 jours. Pour un pilote durable, passer l'application **« En production »** : l'écran « application non validée » apparaît (Aumatly explique comment continuer), plafond de 100 utilisateurs.
7. **Validation Google** (avant d'ouvrir au public) : soumettre depuis *Centre de validation*, avec une vidéo de démonstration (liaison du compte, puis chaque usage : demande relevée, réponse envoyée, option dans l'agenda, ligne dans le tableur). `gmail.readonly` étant restreinte, Google demandera en plus une évaluation de sécurité annuelle (CASA) auprès d'un laboratoire agréé, payante. Une fois validé : `GOOGLE_APP_VERIFIED=true`.

Justifications à coller dans le formulaire (en anglais, la langue des examinateurs) :

- `gmail.readonly` : *Aumatly finds wedding inquiry notifications sent by Mariages.net and replies from couples the user already follows, using a server-side Gmail search filter, and turns each inquiry into a lead in the user's dashboard. No other email is opened or stored.*
- `gmail.send` : *When the user clicks Send (or enables automatic follow-ups), Aumatly sends the reply from the user's own Gmail address in the same thread, so the couple receives it from their wedding vendor.*
- `calendar.events` : *Aumatly adds a tentative "Option" event on each requested wedding date, confirms it when the deal is signed, deletes it when the inquiry is lost, and reads the user's events on that day to warn about a double booking.*
- `drive.file` : *Aumatly creates and updates only its own tracking spreadsheet and report document in the user's Drive.*

## 5. IA (gratuit)

https://console.groq.com → *API Keys* → créer une clé → `GROQ_API_KEY`. Puis *Settings → Data Controls* : activer **Zero Data Retention**. Offre gratuite : une cinquantaine de réponses par jour avec le modèle par défaut ; au-delà, l'offre payante de Groq coûte quelques millièmes d'euro par réponse. Le contrat de Groq interdit l'entraînement sur les données envoyées, condition exigée par Google pour les e-mails relevés dans Gmail.

## 6. E-mails du service (gratuit)

Confirmation d'adresse, mot de passe oublié, invitations. **Brevo** (300 e-mails par jour) : créer un compte, valider l'adresse expéditrice (un Gmail convient), créer une clé API → `BREVO_API_KEY`, puis `EMAIL_FROM="Aumatly <adresse validée>"` et `SUPPORT_EMAIL`. Les réponses aux couples, elles, partent du Gmail de chaque prestataire.

## 7. Telegram en un clic (gratuit)

Dans Telegram, écrire à **@BotFather** → `/newbot` → nom « Aumatly » et identifiant (ex. `AumatlyBot`). Copier le jeton dans `TELEGRAM_BOT_TOKEN` et l'identifiant (sans @) dans `TELEGRAM_BOT_USERNAME`. Facultatif : `/setuserpic` pour le logo.

## 8. Discord en un clic (gratuit)

https://discord.com/developers/applications → *New Application* « Aumatly » :

- *Bot* → *Reset Token* → `DISCORD_BOT_TOKEN` ;
- *OAuth2* → copier *Client ID* et *Client Secret* → `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` ; *Redirects* : ajouter `BASE_URL/api/discord/callback`.

Le prestataire choisit son serveur : le bot y crée la catégorie « Aumatly » et ses salons.

## 9. Application Android

- L'application téléchargée par les prestataires est `public/android/aumatly.apk`, construite et testée par GitHub (`Application Android`) puis publiée sur la branche `ci/android`. Pour la mettre à jour : `npm run android:apk` (refuse une version dont le scénario d'appel a échoué), puis commit.
- **Clé de production** (avant une diffusion large) : GitHub → *Actions* → **Créer la clé Android** → *Run workflow*. Télécharger le fichier produit (disponible 24 heures), le garder précieusement, créer les trois secrets indiqués dans `LISEZ-MOI.txt`, relancer *Application Android*, puis `npm run android:apk`.
- 2027 : enregistrer le paquet `fr.aumatly.app` et l'empreinte de la clé sur https://developer.android.com/developer-verification (obligatoire pour les applications installées hors Play Store).

## 10. Pages légales

Compléter les éléments entre crochets de `/mentions-legales`, `/cgv` et `/confidentialite` (éditeur, SIREN, hébergeur, région de la base), puis les faire relire.

## 11. Recette en ligne

- [ ] Inscription, e-mail de confirmation reçu, connexion.
- [ ] « Continuer avec Google » fonctionne.
- [ ] Liaison Google : une vraie demande Mariages.net apparaît en moins de 5 minutes.
- [ ] Réponse envoyée : visible dans le dossier « Envoyés » du Gmail du prestataire, dans le même fil.
- [ ] Option posée dans Google Agenda, ligne ajoutée dans le tableur.
- [ ] Devis généré, joint à la réponse, montants vérifiés.
- [ ] Téléphone relié : appel depuis un autre téléphone → nom en gris, « Voir plus » ; alerte sur l'ordinateur.
- [ ] Telegram et Discord : message de test reçu.
- [ ] `net._http_response` : appels de la relève et des relances en 200.
- [ ] Suppression d'un compte de test : l'accès disparaît de https://myaccount.google.com/permissions.
