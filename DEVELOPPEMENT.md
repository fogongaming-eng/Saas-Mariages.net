# Aumatly — guide de développement

L'application tourne entièrement en local. On modifie l'interface et la logique ici, on vérifie, puis on publie (voir [docs/MISE-EN-PRODUCTION.md](docs/MISE-EN-PRODUCTION.md)).

## Lancer

```bash
npm run demarrer
```

Une seule commande : elle crée les secrets manquants dans `.env` (`AUTH_SECRET`, `CRON_SECRET`), affiche ce qui est configuré, applique les migrations, crée le compte de démonstration, puis lance l'application (http://localhost:3000). Tant qu'elle tourne, elle exécute aussi les tâches qu'un planificateur fera en production :

- relève Gmail des comptes Google reliés toutes les 2 minutes (`/api/cron/boite`) ;
- relances, rapports et ménage des données toutes les heures (`/api/cron/relances`).

Pour entrer sans créer de compte : **Essayer sans compte** sur la page de connexion (`demo@aumatly.fr` / `demo-aumatly-2026`, en local uniquement).

Repartir d'une base vierge : `rm -rf .data && npm run setup`.

## Vérifier

```bash
npm test            # tests serveur (Google simulé, appels, devis, IA, export…) et notifications
npm run typecheck
npm run build
```

À chaque envoi sur GitHub, l'intégration continue relance ces vérifications. Toute modification du dossier `android/` compile l'application, lance ses tests et un appel entrant simulé dans un émulateur ; l'application et les captures sont publiées sur la branche `ci/android`.

## Modifier l'interface

| Quoi | Où |
| --- | --- |
| Nom, slogan, description | `lib/config.ts` |
| Couleurs, polices, arrondis | `app/globals.css` (variables `--primary`, `--gold`…) et `app/layout.tsx` (polices) |
| Logo | `components/brand.tsx` et `app/icon.svg` |
| Boutons, cartes, champs, badges, états vides | `components/ui/` |
| Sélecteurs de fichier | `components/file-picker.tsx` |
| Site public : accueil, tarifs, pages légales | `app/(marketing)/` |
| Connexion, inscription, mot de passe | `app/(auth)/` |
| Accueil guidé (3 étapes) | `app/(app)/dashboard/bienvenue/` |
| Espace du prestataire (une page par dossier) | `app/(app)/dashboard/` |
| Menu latéral | `components/app/sidebar.tsx` |
| Libellés et couleurs des statuts | `components/app/lead-status.ts` |
| Alerte d'appel entrant sur l'ordinateur | `components/app/incoming-call.tsx` |
| Forfaits, limites et prix affichés | `lib/plans.ts` |

Les mises en page à deux colonnes passent en une colonne sous 1 280 px ; les colonnes utilisent `minmax(0, 1fr)` pour ne jamais déborder. Les composants placés dans une carte (lignes de devis, formulaire de tarif) s'adaptent à la largeur de la carte (`@container`).

## Modifier le fonctionnement

| Quoi | Où |
| --- | --- |
| Lecture des e-mails de demande | `lib/leads/parse-email.ts` (tests : `tests/parse-email.test.ts`) |
| Arrivée d'un e-mail : doublons, réponses rattachées | `lib/leads/ingest.ts` |
| Demandes, brouillons, envoi, relances | `lib/leads/service.ts` |
| Export CSV | `lib/leads/export.ts`, `app/api/demandes/export` |
| Consignes données à l'IA, choix du fournisseur | `lib/ai/draft.ts`, `lib/ai/provider.ts` |
| Rapports hebdomadaires | `lib/reports/service.ts`, `lib/ai/report.ts` |
| Liaison Google : OAuth, jetons chiffrés, révocation | `lib/google/oauth.ts`, `lib/google/crypto.ts`, `lib/google/revoke.ts`, `app/api/google/` |
| Gmail : relève, envoi depuis l'adresse du prestataire | `lib/google/gmail-sync.ts`, `lib/google/gmail-send.ts` |
| Agenda et Sheets | `lib/google/sync.ts`, `lib/google/api.ts` |
| Devis : catalogue, modèle Word, montants | `lib/quotes/` |
| Téléphone : appairage, annuaire, fiche, appels | `lib/calls/`, `app/api/appels/` |
| Notifications (Telegram, Discord, webhooks…) | `lib/connector/` |
| Ménage planifié des données | `lib/housekeeping.ts` |
| Envoi des e-mails du service | `lib/email.ts` |
| Contrôle de la configuration au démarrage | `lib/env-check.ts`, `instrumentation.ts` |
| Tables de la base | `lib/db/schema.ts`, puis `npm run db:generate` et `npm run db:migrate` |

## Comptes et sécurité (Better Auth)

L'authentification repose sur [Better Auth](https://www.better-auth.com) (`lib/auth/auth.ts`, routes `/api/auth/*`) :

- e-mail + mot de passe (les anciens mots de passe bcrypt restent valables), « Continuer avec Google », et Microsoft / Apple / Facebook dès que leurs deux variables sont dans `.env` (`lib/auth/providers.ts`) ;
- **validation** : confirmation de l'adresse obligatoire dès qu'un service d'envoi est configuré (et toujours en production) ; un compte Google est confirmé d'office et relié au compte e-mail de même adresse ;
- **protection** : essais limités (connexion 5 par minute, inscription, mot de passe oublié), contrôle d'origine, sessions en base révocables, mots de passe déjà piratés refusés en production, jetons Google chiffrés (AES-256-GCM, clé dérivée de `AUTH_SECRET`), en-têtes HTTP de sécurité, pages personnelles jamais mises en cache, tables fermées à l'API publique de Supabase (RLS) ;
- l'espace (équipe, profil, modèles) est créé automatiquement à la première connexion (`lib/auth/workspace.ts`).
- **adresses** (`lib/http/site.ts`) : en ligne, on ne se connecte que depuis `BASE_URL` (et `AUTH_TRUSTED_ORIGINS`) ; en local, `127.0.0.1` renvoie vers `localhost` (une seule adresse, donc un seul jeu de cookies) et le réseau local est accepté pour essayer depuis un téléphone ou l'émulateur Android (`http://10.0.2.2:3000`). La connexion Google, elle, ne fonctionne que sur `localhost` ou l'adresse publique : Google refuse les adresses du réseau local.

Ne jamais changer `AUTH_SECRET` en production : les jetons Google chiffrés deviendraient illisibles et chaque prestataire devrait relier son compte à nouveau.

## Migrations

`npm run db:migrate` vérifie d'abord l'historique de la base : si elle a reçu des migrations d'une autre version du code, il s'arrête sans rien modifier (`lib/db/migration-check.ts`). Une base par version du code.

## Données personnelles

Ce que fait le code et la politique de confidentialité (`app/(marketing)/confidentialite/page.tsx`) doivent toujours correspondre : toute nouvelle utilisation des données Google doit y être décrite avant d'être mise en ligne.
