# Liaison Google en un clic (« Se connecter avec Google »)

## But
Le prestataire clique sur **Connecter Google**, choisit son compte Google, coche les services voulus, et c'est fini : plus de clientId, clientSecret ni refreshToken à copier. Aujourd'hui (`lib/connector/catalog.ts`, entrée `google`) il doit créer ses propres identifiants dans Google Cloud et lancer `connector/google-auth.mjs` : c'est trop technique.

## Parcours
1. Page Connexions > Ajouter > Google. Un seul bouton « Connecter mon compte Google ».
2. Écran de choix (cases à cocher, tout décoché sauf ce qui sert tout de suite) : Agenda, Sheets, Docs, Drive (fichiers créés par Aumatly), Envoi d'e-mails par Gmail.
3. Redirection vers Google, retour sur `/api/google/callback`, puis une ligne dans la liste : logo Google, adresse du compte connecté, services actifs, bouton « Déconnecter ».
4. On peut ajouter un service plus tard sans tout refaire (autorisation incrémentale : `include_granted_scopes=true`).

## Principe technique (réutiliser l'existant)
- Un seul client OAuth « application Web » appartient à Aumatly : variables `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`. Jamais affichées, jamais envoyées au navigateur.
- Flux « code d'autorisation » avec PKCE et paramètre `state` signé et lié à la session (anti-falsification). `access_type=offline` et `prompt=consent` pour obtenir le refreshToken.
- Au retour, créer une destination de type `google` pour l'équipe avec le refreshToken, **chiffré** (AES-256-GCM, clé dérivée de `AUTH_SECRET`). Le connecteur (`connector/adapters/google.mjs`) sait déjà s'en servir : adapter seulement la source de clientId/clientSecret (variables d'environnement au lieu des champs).
- Liste des services = liste des scopes accordés, relue depuis Google, pas supposée.
- « Déconnecter » : appel de révocation Google puis suppression du jeton.
- Si le jeton est refusé (révoqué, expiré), la ligne passe en « À reconnecter » avec un bouton, sans casser le reste.

## Autorisations (le strict minimum, jamais plus)
| Service | Autorisation | Remarque |
| --- | --- | --- |
| Agenda | `calendar.events` | ajouter et lire les événements, pas tout le compte |
| Sheets | `spreadsheets` | lignes de suivi |
| Docs | `documents` | comptes rendus |
| Drive | `drive.file` | seulement les fichiers créés par Aumatly ou choisis par le pro |
| Gmail (envoi) | `gmail.send` | envoyer, jamais lire |

**Ne pas demander** la lecture de la boîte Gmail (`gmail.readonly`, `gmail.modify`) : ces autorisations « restreintes » imposent un audit de sécurité annuel payant. La réception des demandes reste par transfert d'e-mail, comme aujourd'hui.

## À faire par le fondateur (une seule fois, gratuit)
1. Console Google Cloud : créer un projet « Aumatly ».
2. Activer les API : Calendar, Sheets, Docs, Drive, Gmail.
3. Écran de consentement OAuth : type « Externe », nom Aumatly, logo, lien vers la politique de confidentialité et les mentions légales du site.
4. Créer l'identifiant OAuth de type « Application Web » ; redirections autorisées : `http://localhost:3000/api/google/callback` et l'adresse publique quand elle existera.
5. Mettre `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET` dans `.env`.

## Limites de Google à connaître (à vérifier dans la documentation Google avant de promettre quoi que ce soit)
- Application en mode « Test » : seulement des testeurs ajoutés à la main (jusqu'à 100), et les jetons expirent au bout de 7 jours. Utilisable pour le prestataire pilote, pas pour un lancement.
- Application « En production » mais non vérifiée : message d'avertissement à l'écran de consentement et plafond d'environ 100 utilisateurs. La vérification Google des autorisations sensibles est gratuite mais demande un domaine, une politique de confidentialité en ligne et une vidéo de démonstration.
- Prévoir la vérification dès qu'on approche des premiers clients.

## Critères de réussite
1. Un prestataire connecte Google sans copier une seule valeur technique.
2. Une date bloquée apparaît dans son Agenda, une ligne dans son Sheets, un compte rendu dans son Docs.
3. Il peut déconnecter, et Google confirme que l'accès est retiré.
4. Aucun secret ni jeton dans les journaux, les pages ou le dépôt GitHub ; test automatique qui le vérifie.
5. `npm test`, `npm run typecheck`, `npm run build` passent.
