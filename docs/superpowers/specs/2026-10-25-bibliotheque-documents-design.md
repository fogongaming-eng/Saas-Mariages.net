# Bibliothèque de documents — conception

Date : 25 octobre 2026. Statut : validée en conversation par le fondateur, à relire avant le plan de travail.

## 1. Intention

Le prestataire retrouve **tous ses documents** (Google Drive, documents créés par Aumatly, pièces jointes des e-mails
triés) au même endroit, **classés automatiquement** par type, date et source, et peut **ranger son Drive** en un clic,
après validation, avec possibilité d'annuler.

Ce que le fondateur a décidé (25 oct. 2026) :

| Question | Décision |
|---|---|
| Fichiers pris en compte | Tout le Google Drive, plus les documents Aumatly et les pièces jointes Gmail |
| Critères de classement | Type de document, date, source (pas par couple) |
| Dossiers | Aussi dans Google Drive, hiérarchie **Aumatly / Type / Année** |
| Déplacements | **Après validation** du prestataire, avec « Annuler » |
| Pièces jointes Gmail | Dès cette version |

Succès = un prestataire connecte Drive, voit sa bibliothèque classée sans rien faire, valide un rangement, retrouve
ses fichiers dans `Aumatly / Devis / 2026`, et peut tout remettre en place.

Hors périmètre de cette tranche : édition des tableurs dans Aumatly, rédaction par l'IA, refonte de l'accueil
(chantiers suivants, chacun avec sa propre conception) ; classement par couple ; lecture du contenu des fichiers.

## 2. Garde-fous (CONSTITUTION et CLAUDE.md)

- **Opt-in explicite** : nouveau service Google `drive` (« Drive : bibliothèque et rangement »), décoché par défaut,
  jamais présélectionné à la connexion. Portée `https://www.googleapis.com/auth/drive` (restreinte chez Google :
  écran « application non validée » tant que l'app n'est pas vérifiée, plafond de 100 comptes).
- **Aucune suppression** de fichier ou de dossier du prestataire. Seule exception, annoncée dans la confirmation :
  annuler la copie d'une pièce jointe met *cette copie* dans la corbeille Drive (récupérable 30 jours) ; la pièce
  jointe d'origine reste dans Gmail.
- **Aucun contenu lu pour classer** : nom, type MIME, taille, dates, propriétaire, emplacement uniquement.
- **Filtre `team_id`** sur chaque table et chaque requête ; une destination Google appartient à une équipe.
- **Déterministe avant l'IA** : règles sur le nom et le type ; l'IA (nouvel agent `classement`, niveau L1) seulement
  si aucune règle ne tranche, via `runAgent` (tracé, plafonné, arrêt d'urgence), sortie JSON validée par zod
  (une catégorie parmi la liste fermée).
- **Idempotence** : chaque déplacement porte la clé `(lot, fichier)` ; rejouer un lot ne refait rien de déjà fait.

## 3. Modèle de données (migration versionnée)

`library_items` — un élément de la bibliothèque (fichier Drive ou pièce jointe Gmail).

| Colonne | Rôle |
|---|---|
| `id`, `team_id`, `destination_id` | équipe et compte Google d'origine (cascade à la suppression du compte) |
| `kind` | `drive` ou `gmail_attachment` |
| `drive_file_id` | identifiant Drive (fichier Drive, ou copie d'une pièce jointe) |
| `gmail_message_id`, `gmail_attachment_id` | pour une pièce jointe |
| `name`, `mime_type`, `size_bytes` | métadonnées |
| `item_date` | date de création Drive, ou date de l'e-mail |
| `owned` | le compte est propriétaire (seuls ces fichiers sont déplaçables) |
| `parents` | dossiers Drive actuels (jsonb) |
| `web_url` | lien d'ouverture (Drive, ou message Gmail) |
| `source` | `aumatly`, `drive`, `partage`, `gmail` |
| `category`, `category_by` | type et origine du choix : `regle`, `ia`, `manuel` (un choix manuel n'est jamais écrasé) |
| `trashed`, `updated_at` | état |

Index uniques : `(destination_id, drive_file_id)` et `(destination_id, gmail_message_id, gmail_attachment_id)`.
Index de lecture : `(team_id, category, item_date)`.

`library_syncs` — suivi par compte Google : `phase` (`listing`, `complete`), `page_token` (reprise de l'inventaire),
`changes_token` (suivi des changements Drive), `gmail_cursor` (rattrapage des pièces jointes), `status`,
`last_sync_at`, `last_error`.

`library_folders` — dossiers créés par Aumatly : `(destination_id, path)` unique → `drive_folder_id`
(`Aumatly`, `Aumatly/Devis`, `Aumatly/Devis/2026`).

`library_moves` — lignes d'un rangement : `batch_id`, `item_id`, `action` (`move` ou `copy`), `from_parents`,
`to_folder_path`, `status` (`prevu`, `fait`, `annule`, `erreur`), `error`, horodatages. Index unique
`(batch_id, item_id)`.

Les tables neuves sont fermées à l'API publique Supabase dans la même migration (comme 0019).

## 4. Fonctionnement

### 4.1 Inventaire Drive (`lib/library/drive-sync.ts`)

1. Premier passage : `changes.getStartPageToken` est mémorisé, puis `files.list` (`trashed = false`, 1 000 par
   page, champs utiles seulement). Le `pageToken` est enregistré après chaque page : une coupure reprend à la page
   suivante.
2. Passages suivants : `changes.list` depuis `changes_token` ; création, modification, mise à la corbeille et
   suppression sont reportées ; le nouveau jeton est enregistré.
3. Les dossiers Drive ne sont pas des éléments de la bibliothèque (ils servent seulement à connaître `parents`).
4. Cadence : toutes les 15 minutes (workflow Temporal par compte s'il tourne, sinon tâche de fond comme le tri Gmail)
   et bouton « Actualiser » de la page.

### 4.2 Pièces jointes Gmail (`lib/library/gmail-attachments.ts`)

- Nouveaux e-mails : le tri Gmail lit déjà chaque message ; les pièces jointes (partie avec nom de fichier, hors
  images insérées dans le corps) sont enregistrées au même moment, sans appel supplémentaire.
- E-mails déjà triés : rattrapage progressif par lots (recherche `has:attachment` dans la boîte, croisée avec les
  e-mails déjà triés), curseur `gmail_cursor` reprenable.
- Ouverture : lien vers le message dans Gmail, ou téléchargement par Aumatly à la demande (jamais stocké).

### 4.3 Classement (`lib/library/classify.ts`)

Types : **Devis · Contrats · Factures · Plannings · Photos et vidéos · Administratif · Modèles · Autres**.

1. Règles : mots du nom (devis, estimation, proposition tarifaire → Devis ; contrat → Contrats ; facture, reçu →
   Factures ; planning, déroulé, rétroplanning → Plannings ; modèle, template → Modèles ; attestation, Kbis, URSSAF,
   assurance → Administratif) ; type MIME image ou vidéo → Photos et vidéos.
2. Sinon, l'agent `classement` reçoit uniquement le nom et le type MIME et répond une catégorie de la liste.
   Sans IA disponible (ou agents arrêtés) : Autres.
3. Source : propriétés ajoutées par Aumatly à ses fichiers (`appProperties`) ou identifiants connus (tableur et
   document provisionnés) → `aumatly` ; fichier possédé → `drive` ; non possédé → `partage` ; pièce jointe → `gmail`.
4. Date : année et mois de `item_date`.

### 4.4 Rangement (`lib/library/organize.ts`)

1. **Plan** : pour chaque élément éligible (fichier Drive possédé, non à la corbeille, pas déjà au bon endroit, ou
   pièce jointe pas encore copiée), cible `Aumatly / <Type> / <Année>`. Les exclus sont comptés par raison
   (partagé par quelqu'un d'autre, déjà rangé, compte sans Drive pour une pièce jointe). Le plan est enregistré
   (`library_moves` en `prevu`) et affiché : nombre de fichiers par dossier, exclusions.
2. **Validation** : le prestataire valide le lot ; les dossiers manquants sont créés (réutilisés s'ils existent),
   puis chaque ligne est exécutée : déplacement (`files.update` avec `addParents` / `removeParents`) ou copie de la
   pièce jointe (envoi dans le dossier cible, marquée `appProperties` Aumatly). Chaque ligne passe en `fait` ou
   `erreur` (raison lisible). Traitement en tâche de fond, par lots, avec reprise ; la page affiche la progression.
3. **Annuler** : chaque ligne `fait` est inversée (remise dans `from_parents`, ou copie mise à la corbeille) et passe
   en `annule`. Les dossiers créés restent (vides), rien n'est supprimé.
4. Limites Google : nouvel essai avec attente progressive sur 429 / `rateLimitExceeded` ; un fichier devenu
   introuvable passe en `erreur` sans bloquer le lot.

### 4.5 Interface (`app/(app)/dashboard/bibliotheque`)

- Entrée « Bibliothèque » dans le menu principal.
- Arborescence Type → Année à gauche (repliable sur téléphone), filtres Source et Compte Google, recherche par nom,
  liste paginée (nom, type, date, source, compte, « Ouvrir »), changement de type à la main.
- En-tête : « Actualiser », « Ranger dans Drive » (plan → validation → progression → « Annuler ce rangement »).
- États vides : Drive non connecté (bouton de connexion avec la case Drive), inventaire en cours (progression),
  aucun fichier.
- Style : shadcn neutre du projet ; vérifiée à 1366 px et 390 px sans débordement.

## 5. Erreurs

| Cas | Comportement |
|---|---|
| Jeton illisible ou refusé | Compte « À reconnecter » (même mécanique que Gmail) ; la bibliothèque garde le dernier état connu |
| Portée Drive non accordée | Message et bouton pour cocher Drive ; rien n'est listé |
| Coupure pendant l'inventaire ou un rangement | Reprise au curseur ou à la ligne suivante, sans doublon |
| Fichier supprimé ou devenu inaccessible | Ligne en `erreur` (rangement) ou élément retiré (inventaire) |
| IA indisponible | Catégorie Autres, reclassement possible à la main |

## 6. Tests

- `tests/library-classify.test.ts` : règles, priorité du choix manuel, repli sans IA, sortie IA hors liste refusée.
- `tests/library-sync.test.ts` (PGlite + faux Drive/Gmail) : pagination et reprise, changements (création,
  corbeille, suppression), pièces jointes (hors images insérées), isolation entre équipes.
- `tests/library-organize.test.ts` : plan (exclusions, déjà rangé), validation idempotente, dossiers réutilisés,
  copie des pièces jointes, annulation, erreurs par ligne, limites Google.
- Migration : test de mise à niveau existant étendu (tables fermées à l'API publique).
- E2E : page Bibliothèque (vide, avec données de démonstration), plan de rangement affiché, sur ordinateur et téléphone.

## 7. Découpage prévu (pour le plan de travail)

1. Migration + service `drive` dans la liaison Google (case à cocher, portée).
2. Inventaire Drive + classement par règles + page en lecture.
3. Pièces jointes Gmail.
4. Agent `classement` (IA) + changement de type à la main.
5. Rangement : plan, validation, progression, annulation.
6. ROADMAP, documentation (DEVELOPPEMENT.md, politique de confidentialité publique mise à jour pour Drive).
