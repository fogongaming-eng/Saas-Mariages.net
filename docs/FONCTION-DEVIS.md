# Devis automatique à partir du modèle Word du prestataire

> **État : livré.** Catalogue de prix et modèle Word dans **Mon activité** ; bouton « Préparer le devis » sur chaque demande ; montants calculés par le code au centime (`lib/quotes/money.ts`), prix toujours relus dans le catalogue ; modèle d'exemple téléchargeable avec les balises ; devis joint à la réponse et envoyé depuis le Gmail du prestataire. Écarts avec le cahier des charges ci-dessous : fichiers enregistrés dans la base (pas de stockage séparé) ; repérage des balises `{{…}}` seulement (pas de repérage automatique des libellés) ; IA = fournisseur configuré (Groq gratuit, Ollama en local), qui ne choisit que les prestations et les quantités.

## Cahier des charges d'origine

## But (en une phrase)
Le prestataire importe UNE fois son propre document Word vide (devis, parfois contrat ou plaquette de tarifs). À chaque nouvelle demande, l'IA remplit une copie de ce document avec les informations du couple et les tarifs du prestataire, le prestataire relit, puis le document part au couple.

## Pourquoi (ce que veut le fondateur)
- Le prestataire garde SA mise en page et SON identité : on ne génère pas un devis « Aumatly », on remplit son fichier.
- Le gain de temps est dans la préparation du devis : plus de recopie du nom, de la date, du lieu, du nombre d'invités, des lignes de prestation.
- Tout doit rester gratuit (pas d'API payante) : IA locale Ollama déjà branchée (`lib/ai/ollama.ts`, `lib/ai/draft-local.ts`).
- Règle déjà actée du projet : l'outil ne contourne aucune protection de Mariages.net. Il prépare, le prestataire relit et envoie lui-même (ou depuis la boîte Gmail du projet quand elle est branchée).

## Parcours utilisateur
1. Page « Documents » (nouvelle, dans le menu du tableau de bord) : le prestataire dépose son modèle `.docx`, lui donne un nom (« Devis photo mariage ») et choisit le type (devis, contrat, autre).
2. L'appli analyse le fichier et montre les champs trouvés : nom du couple, e-mail, date, lieu, nombre d'invités, lignes de prestation, total, validité du devis. Le prestataire corrige l'association si besoin. Deux façons de repérer les champs, la 2e est prioritaire :
   - a. balises écrites par le prestataire : `{{nom_couple}}`, `{{date_evenement}}`… (guide + modèle d'exemple téléchargeable) ;
   - b. repérage automatique par l'IA à partir des libellés du document (« Nom du client : … », « Date : … », tableau de prestations) puis insertion des balises dans une COPIE du modèle.
3. Page « Tarifs » : catalogue des prestations du prestataire (nom, description, prix, unité, TVA). Alimenté à la main ou par import CSV (déjà un import CSV dans `lib/leads/csv.ts` à réutiliser).
4. Sur la fiche d'une demande (`app/(app)/dashboard/demandes/[id]`) : bouton « Préparer le devis ».
   - L'IA lit la demande, choisit les prestations du catalogue qui correspondent, propose les quantités.
   - Le CODE calcule les montants (HT, TVA, TTC, acompte). L'IA ne calcule jamais un prix.
   - Aperçu modifiable (lignes, quantités, remise, validité) puis « Générer le document ».
5. Le fichier `.docx` rempli est enregistré sur la fiche, téléchargeable, et proposé en pièce jointe du brouillon de réponse. Statut de la demande : « devis » (statut déjà existant).
6. Envoi : si la boîte Gmail est configurée → envoi par `lib/email.ts` avec pièce jointe, après clic du prestataire. Sinon → téléchargement du fichier + texte de réponse à copier-coller. Jamais d'envoi sans clic.

## Choix techniques
- Remplissage d'un `.docx` en conservant la mise en page : bibliothèque gratuite MIT, par exemple `docxtemplater` (+ `pizzip`) ou `docx-templates`. Vérifier la licence avant installation et la noter dans le README.
- Tableaux de prestations : boucle sur les lignes dans le modèle (ligne répétée).
- Conversion PDF facultative et plus tard (LibreOffice absent par défaut : ne pas en dépendre).
- Stockage des fichiers : Supabase Storage (offre gratuite) si `POSTGRES_URL` est défini, sinon dossier local `./.data/documents` en développement. Taille maximum 5 Mo par fichier, extension `.docx` uniquement, contrôle du type réel du fichier (zip + `word/document.xml`).
- IA : sortie JSON stricte validée (schéma), une seule tentative de réparation, sinon message clair au prestataire. Ollama local par défaut ; l'appel Claude reste possible si `ANTHROPIC_API_KEY` existe, mais n'est pas requis.
- Tables à ajouter (migration Drizzle) : `document_templates` (équipe, nom, type, fichier, champs repérés), `price_items` (équipe, nom, description, prix_ht, unité, tva), `quotes` (demande, modèle, lignes, totaux, fichier généré, statut, dates), avec `teamId` partout et contrôle d'accès comme les autres tables (aucune fuite entre équipes, déjà testé pour les demandes).
- Respect du forfait : compter les devis générés dans `lib/plans.ts` (limite selon l'offre, comme les réponses IA).

## Sécurité et qualité
- Fichier importé = donnée non fiable : pas d'exécution de macros, `.docx` seulement, balises échappées, limite de taille, nom de fichier nettoyé.
- Les prix viennent du catalogue du prestataire, jamais inventés. Si une prestation demandée n'existe pas au catalogue : ligne vide à compléter, signalée en orange.
- Données personnelles du couple : minimales, supprimées avec la demande.
- Tout message ou envoi passe par un clic du prestataire.

## Critères de réussite (à tester)
1. Un `.docx` de test avec balises est rempli : les mises en forme, logo et tableaux restent identiques.
2. Un `.docx` SANS balises (libellés seulement) est repéré et rempli correctement dans au moins un modèle de test.
3. Total HT/TVA/TTC exact au centime, vérifié par test automatique.
4. Un prestataire ne voit jamais les modèles, tarifs ou devis d'une autre équipe.
5. Sans Ollama lancé : message clair, et le remplissage manuel reste possible.
6. `npm test`, `npm run typecheck`, `npm run build` passent.

## Ordre de travail proposé
1. Tables + migration, page Tarifs (catalogue + import CSV).
2. Import du modèle `.docx` + repérage des champs (balises d'abord, repérage IA ensuite).
3. Génération du devis avec calcul des montants par le code + tests.
4. Bouton « Préparer le devis » sur la fiche demande + aperçu modifiable.
5. Pièce jointe au brouillon, envoi par la boîte Gmail si configurée.
6. Mise à jour du README et de DEVELOPPEMENT.md.

## Plus tard (ne pas faire maintenant)
Contrats et autres documents du prestataire, PDF automatique, signature électronique, relance automatique du devis non signé.
