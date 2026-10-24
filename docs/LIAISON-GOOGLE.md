# Liaison Google en un clic

## Pour le prestataire

1. **Connexions → Lier mon compte Google** (ou dès l'accueil guidé).
2. Il choisit son compte sur la page de Google et accepte. Rien à copier ni à régler.
3. Aumatly relève aussitôt les 14 derniers jours de demandes Mariages.net, puis toutes les 2 à 5 minutes, sans rien laisser ouvert sur son ordinateur.

« Personnaliser » permet de décocher un service avant de partir chez Google ; Google laisse aussi décocher chaque autorisation, et Aumatly relit ce qui a réellement été accordé (`grantedServices`). « Délier » retire d'abord l'accès chez Google (révocation), puis efface le jeton. La suppression du compte fait de même.

## Ce que fait chaque service

| Service | Autorisation Google | Classement Google | Usage |
| --- | --- | --- | --- |
| Réception des demandes | `gmail.readonly` | restreinte | Recherche des seuls e-mails de Mariages.net et des réponses des couples suivis (filtre appliqué chez Google) ; chaque demande devient une fiche |
| Réponses depuis votre adresse | `gmail.send` | sensible | Envoi des réponses et relances validées depuis le Gmail du prestataire, dans le même fil (`In-Reply-To`, `References`, `threadId`) |
| Agenda | `calendar.events` | sensible | Option « Option — Léa & Thomas » sur la date (transparente), confirmée à la signature, retirée si la demande est perdue ; lecture des événements du jour pour signaler un conflit |
| Tableur de suivi | `drive.file` | non sensible | Tableur « Aumatly — Demandes » : une ligne par demande, statut tenu à jour |
| Journal | `drive.file` | non sensible | Document « Aumatly — Comptes rendus » : demandes et rapports |

`drive.file` ne donne accès qu'aux fichiers créés par Aumatly, jamais au reste du Drive. Les identifiants Google de chaque élément (événement, ligne, fil Gmail) sont gardés dans `leads.google` : rien n'est créé deux fois.

## Principe technique

- Un seul client OAuth « Application Web » appartient à Aumatly (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), jamais envoyé au navigateur.
- Flux « code d'autorisation » avec PKCE, `state` signé dans un cookie, `access_type=offline`, `include_granted_scopes=true`, `login_hint` avec l'adresse du compte Aumatly.
- Jeton de renouvellement chiffré en base (AES-256-GCM, clé dérivée de `AUTH_SECRET`), déchiffré seulement sur le serveur au moment d'appeler Google ; jeton d'accès gardé en mémoire.
- Jeton refusé (révoqué, expiré) : la liaison passe « À reconnecter » avec un bouton, sans casser le reste.
- Code : `lib/google/` (oauth, api, sync, gmail-sync, gmail-send, backfill, revoke), routes `app/api/google/start` et `app/api/google/callback`. Tests avec Google simulé : `tests/google-*.test.ts`.

## À faire une seule fois par le fondateur

Voir [MISE-EN-PRODUCTION.md](MISE-EN-PRODUCTION.md), section « Google ». En résumé : projet Google Cloud, API Gmail, Calendar, Sheets et Docs activées, écran de consentement, identifiant « Application Web » avec **deux** redirections (`<adresse>/api/auth/callback/google` et `<adresse>/api/google/callback`).

## Ce que Google impose (à jour en octobre 2026, à revérifier avant le lancement)

- **Mode « Test »** : seuls les comptes ajoutés comme utilisateurs test (100 au maximum) peuvent se connecter, et l'accès expire au bout de 7 jours : le prestataire doit relier son compte chaque semaine. Suffisant pour essayer, pas pour un pilote durable.
- **« En production » sans validation** : écran d'avertissement « application non validée » (Aumatly explique comment passer outre) et plafond de 100 utilisateurs. Les jetons n'expirent plus au bout de 7 jours.
- **Validation** des autorisations sensibles (`gmail.send`, `calendar.events`) : gratuite ; demande un domaine vérifié, la politique de confidentialité en ligne et une vidéo de démonstration.
- **`gmail.readonly` est restreinte** : en plus de la validation, évaluation de sécurité annuelle (CASA) par un laboratoire agréé, payante. Tant qu'elle n'est pas faite, rester sous 100 utilisateurs ; une alternative existe : faire transférer les e-mails Mariages.net vers l'adresse de réception d'Aumatly (`/api/inbound`), sans lecture de Gmail.
- La politique de confidentialité d'Aumatly contient la déclaration « Limited Use » exigée et décrit chaque usage ci-dessus : toute nouvelle utilisation des données Google doit y être ajoutée avant sa mise en ligne.
