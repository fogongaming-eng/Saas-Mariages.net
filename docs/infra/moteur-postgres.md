# Moteur PostgreSQL d’Aumatly (sortie de Supabase)

Décision du fondateur, 25 octobre 2026 : quitter Supabase managé (quotas, pause des projets inactifs, offre payante)
pour une base maîtrisée, sans service tiers. Plan suivi : « Aumatly — Infrastructure auto-hébergée » v1.0 (même date).

## 1. Audit du dépôt (lot 1 du plan)

Constaté dans le code de `plan-de-controle`, pas supposé :

| Signal recherché | Résultat |
|---|---|
| `@supabase/supabase-js`, `@supabase/ssr`, `createClient`… | absent |
| `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY` | absent |
| Supabase Auth, Storage (`storage.from`), Realtime (`channel`), Edge Functions | absent |
| Accès aux données | Drizzle + `postgres` (postgres.js), côté serveur uniquement, via `POSTGRES_URL` |
| Authentification | Better Auth (adaptateur Drizzle) : une seule source d’identité |
| Politiques RLS / rôles Supabase | seulement la migration 0019 (retire `anon`/`authenticated` s’ils existent ; sans effet ailleurs) |

Conclusion : chemin C du plan (« PostgreSQL + Drizzle + authentification existante »). Supabase ne servait qu’à louer
le serveur PostgreSQL. Ni GoTrue, ni PostgREST, ni Kong, ni Realtime, ni Studio ne sont nécessaires : ne pas les
réimplémenter.

## 2. Ce qui remplace chaque brique

| Brique Supabase | Dans Aumatly |
|---|---|
| PostgreSQL | **moteur PostgreSQL 17** lancé par Aumatly (`scripts/moteur-postgres.mjs`) |
| Extensions | aucune requise aujourd’hui ; pgvector le jour où la recherche sémantique de la bibliothèque arrive |
| PostgREST (API automatique) | routes et actions serveur Next.js, filtre `team_id` partout (plus sûr qu’une API générique) |
| GoTrue (auth) | Better Auth : e-mail + mot de passe, Google, sessions |
| Kong (passerelle) | middleware Next.js ; en ligne, Caddy (HTTPS) devant l’application |
| Realtime | non utilisé ; si besoin : `LISTEN/NOTIFY` + événements serveur |
| Storage | non utilisé ; la bibliothèque de documents s’appuie sur Google Drive |
| Edge Functions | Temporal (workflows durables) et routes `/api/cron/*` |
| pg_cron | tâches de fond de `npm run demarrer` et Temporal |
| Studio | `npm run db:studio` (Drizzle Studio, local) et l’Espace fondateur |

## 3. Le moteur

- Binaires : paquets npm `@embedded-postgres/<système>-<processeur>` 17.10 (MIT), épinglés dans `package.json`
  (Mac Apple/Intel, Linux ARM/x64 pour la VM, Windows). Aucune installation manuelle.
- Données et accès hors du code : `~/.aumatly/postgres` (`data/`, `acces.json` en 600, `postgres.log`). Une copie du
  dossier du code retrouve la même base. Dossier modifiable par `AUMATLY_POSTGRES_DIR`.
- Création au premier démarrage : `initdb` (UTF-8, collation intégrée C.UTF-8, authentification SCRAM), mots de passe
  aléatoires, port libre à partir de 5433, écoute sur 127.0.0.1 seulement, fuseau UTC (comme les données reprises).
- Deux rôles : `aumatly_admin` (super-utilisateur, sert seulement à créer la base et les rôles) et `aumatly`
  (propriétaire de la base `aumatly`, sans droits d’administration). L’application n’utilise que `aumatly`.
- `npm run demarrer` démarre le moteur (ou reprend celui qui tourne), écrit `POSTGRES_URL` dans `.env` (600), applique
  les migrations, reprend les données déposées dans `.data/reprise/`, puis lance l’application. Ctrl+C l’arrête.
- npm 11 peut bloquer le script d’installation des binaires : le moteur recrée lui-même les liens des bibliothèques.
- Une base PostgreSQL hébergée ailleurs reste possible (`POSTGRES_URL` non local, ou
  `npm run connexions -- --base-externe`) ; elle n’est jamais proposée par défaut.

## 4. Reprise des données (lot 3) et bascule (lot 4)

- Export de Nuptia (Supabase, schéma 0013) fait en lecture seule : comptes, équipes, membres, profils, modèles,
  réglages des agents, demandes et messages, notifications, bilans, dates bloquées, journal d’activité.
- Non repris, volontairement : les 4 362 e-mails triés et l’historique des agents (le tri Gmail reconstruit les
  e-mails à la reconnexion de Google), les boîtes Google (jetons chiffrés avec une clé qui n’existe plus).
- Import (`lib/db/reprise.ts`, `npm run reprise`) : tout ou rien, ordre des clés étrangères, identifiants conservés,
  compteurs remis à niveau, comptes de connexion recréés (mot de passe et Google), relance sans doublon, refus si un
  autre compte occupe déjà un numéro. Le fichier est supprimé après import (il contient les empreintes de mots de passe).
- Répétition faite sur un vrai serveur PostgreSQL avec l’export réel : 4 comptes, 4 équipes, 7 demandes, 20 messages,
  connexion du compte de démonstration et liste des demandes vérifiées dans l’application.
- Retour arrière : Nuptia n’est ni modifié ni effacé. Rien n’y écrit plus ; ne pas faire tourner deux instances
  d’Aumatly sur deux bases à la fois.

## 5. Sauvegardes (fait le 26 oct. 2026)

Les binaires embarqués n’ont pas `pg_dump` : Aumatly fait son propre export logique (`lib/db/sauvegarde.ts`).

- **Contenu** : toutes les tables du schéma public, lues dans une seule transaction en lecture seule (instantané
  cohérent), en COPY texte trié par clé primaire, dans l’ordre des clés étrangères ; empreinte SHA-256 par table.
- **Chiffrement** : gzip puis AES-256-GCM. La clé (32 octets) est dans `~/.aumatly/sauvegarde.cle` (droits 600),
  jamais dans un journal ; `npm run sauvegarde -- --montrer-la-cle` l’affiche dans le Terminal pour la ranger dans un
  gestionnaire de mots de passe. Sans elle, une sauvegarde est illisible ; toute altération est détectée.
- **Vérification** : chaque sauvegarde est aussitôt restaurée dans une base jetable (`aumatly_verification`), relue
  table par table à l’octet près, puis la base jetable est supprimée. Une sauvegarde n’est « vérifiée » qu’à ce prix
  (test de restauration à chaque sauvegarde, pas seulement chaque mois).
- **Fréquence et rétention** : `npm run demarrer` en fait une au démarrage puis toutes les 6 h si la dernière vérifiée
  a plus de 20 h ; on garde la plus récente de chacun des 7 derniers jours et de chacune des 4 semaines précédentes.
- **Hors machine** : `AUMATLY_SAUVEGARDE_COPIE=<dossier>` (iCloud Drive, disque externe…) reçoit une copie de chaque
  sauvegarde, avec la même rétention. Les fichiers étant chiffrés, un dossier synchronisé ne révèle rien.
- **Restauration** : `npm run restauration` liste les sauvegardes ; `npm run restauration -- <fichier>` (Aumatly
  arrêté) restaure dans une base neuve, vérifie, puis l’échange avec la base actuelle, gardée sous le nom
  `aumatly_avant_<date>`. Rien n’est échangé si la vérification échoue. Sur un autre ordinateur : copier la clé dans
  `~/.aumatly/sauvegarde.cle` (ou `AUMATLY_SAUVEGARDE_CLE`), lancer une fois `npm run demarrer`, l’arrêter, restaurer.
- **Suivi** : journal `~/.aumatly/sauvegardes/journal.json`, lu par le bilan des connexions (« Sauvegardes » : en
  erreur au-delà de 26 h sans sauvegarde vérifiée).
- Testé sur un vrai serveur : aller-retour identique (textes avec tabulations, retours à la ligne et accents, JSON,
  dates, valeurs nulles), mauvaise clé, fichier altéré et ligne refusée par la base (aucune donnée gardée), échange de
  base avec refus tant qu’Aumatly tourne.

## 6. Suite (durcissement)

1. **Serveur** (VM Oracle gratuite, ARM 4 cœurs / 24 Go) : même moteur, service `systemd`, Caddy en HTTPS sur 80/443
   seulement ; PostgreSQL, Temporal et les interfaces d’administration jamais exposés ; accès SSH par clés ; copie des
   sauvegardes hors de la VM.
2. **Surveillance** : disque, mémoire, santé PostgreSQL, âge de la dernière sauvegarde, workflows Temporal bloqués.

## 7. À ne pas faire

- Recréer à la main une API REST, un service d’authentification, du temps réel ou un tableau de bord.
- Exposer PostgreSQL, `acces.json` ou `.env` (jamais dans Git, jamais dans un prompt ni un journal).
- Supprimer `~/.aumatly/postgres` ou lancer `initdb` sur un dossier qui contient des données à garder.
- Promettre une capacité illimitée : les limites sont celles de la machine (disque, mémoire, réseau).
