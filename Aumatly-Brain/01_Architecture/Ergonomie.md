# ERGONOMIE.md — Spécification Maître V4

_Aumatly SaaS · Statistiques, Fonctionnalités, Interactivité, Design & Besoins Entreprise · Version développée du 26 octobre 2026 · Chemin Obsidian : `Aumatly-Brain/01_Architecture/ERGONOMIE.md`_

---

## SOMMAIRE

- **0. Mode d'emploi, conventions et corrections de la V3**
- **1. Socle de données statistique** (entités, horodatages, populations, bases comptables)
- **2. Catalogue exhaustif des indicateurs** (familles A à H)
- **3. Modèles mathématiques, prévision et rigueur statistique**
- **4. Fonctionnalités détaillées, page par page** (14 pages + extensions)
- **5. Automates d'arrière-plan (étendus)**
- **6. Interactivité complète** (gestes, clavier, états, temps réel)
- **7. Design complet** (tokens, composants, motion, accessibilité, responsive)
- **8. Besoins de l'entreprise** (juridique, comptable, RGPD, sécurité, exploitation)
- **9. Liste d'exécution phasée** (cases à cocher)

---

## 0. MODE D'EMPLOI, CONVENTIONS ET CORRECTIONS DE LA V3

### 0.1 Objet et portée

Ce document est la **notice de construction** d'Aumatly. Tout ce qui est écrit ici doit exister dans le logiciel, avec le comportement décrit. Si une fonctionnalité n'est pas écrite ici, elle n'existe pas. Si elle est écrite ici et absente du logiciel, c'est un défaut.

Ordre de lecture imposé : **statistiques → fonctionnalités → interactivité → design → besoins entreprise → exécution**. Chaque partie est autonome et référencée par des identifiants stables.

### 0.2 Conventions d'identification et de priorité

- **Identifiants** : `STA-xxx` (statistique), `FNC-xxx` (fonctionnalité), `INT-xxx` (interactivité), `DSG-xxx` (design), `BIZ-xxx` (besoin entreprise), `AUT-xxx` (automate).
- **Priorités** : **P0** = bloquant pour la mise en production · **P1** = indispensable dans les 3 mois · **P2** = confort et différenciation · **P3** = vision long terme.
- **Cases de suivi** : `[ ]` à faire · `[~]` en cours · `[x]` livré et testé.
- **Marqueur `[HYP]`** : constante ou hypothèse métier **non démontrée**, à calibrer sur les données réelles du prestataire. Toute constante `[HYP]` est stockée dans une table `business_settings` modifiable depuis `/dashboard/profil`, **jamais codée en dur**.
- **Marqueur `[LEGAL]`** : point réglementaire à faire valider par un juriste ou un expert-comptable avant mise en production.

### 0.3 Corrections et durcissements apportés à la V3

La V3 est conservée dans son intention. Les points suivants sont corrigés, car ils fausseraient les chiffres ou l'expérience :

1. **Moyenne → médiane.** Les délais (TTFT, décision) ont des distributions très asymétriques : un seul lead répondu après 9 jours écrase la moyenne. Tous les délais s'affichent en **médiane** avec le **90e percentile (P90)** en information secondaire. La moyenne reste disponible en infobulle.
2. **TTFT en heures ouvrées.** Une demande reçue à 23h00 et traitée à 9h00 n'est pas un échec de 10 h. Le calcul est fait en **temps réel** _et_ en **temps ouvré** (plages configurables), les deux étant affichés.
3. **Chiffres sociologiques non sourcés.** « 75 % des demandes le dimanche soir/lundi » et « conversion ×2,4 sous 2 h » sont des `[HYP]`. Aumatly doit **mesurer** ces effets sur les données du prestataire (§3.5) et les afficher à la place de l'affirmation générique.
4. **Probabilités de pipeline (0,35 / 0,70).** `[HYP]` de démarrage uniquement. Elles sont remplacées dès 30 leads clôturés par les **taux historiques réels** du prestataire (§3.2).
5. **Trois bases de CA distinctes.** La V3 mélangeait « signé », « contractualisé » et « saison ». Elles sont désormais séparées (§1.6) : **base Réservation**, **base Prestation**, **base Encaissement**.
6. **HT contre TTC.** Le panier moyen et toute comparaison multi-périodes se calculent en **HT** (la TVA n'est pas un revenu). L'affichage TTC reste disponible par bascule. En franchise en base (art. 293 B du CGI), HT = TTC.
7. **Taux de signature.** Le dénominateur « leads qualifiés » exclut les conflits de date : cela gonfle artificiellement le taux. Deux versions sont affichées : **taux de signature sur leads disponibles** (opérationnel) et **taux de signature sur leads qualifiés** (commercial).
8. **Blacklist de domaines.** Bloquer `google.com` est correct (notifications), mais **jamais** `gmail.com`, `outlook.com`, `orange.fr`, etc. : ce sont les adresses des mariés. La blacklist est une **liste d'expéditeurs automatiques**, pas une liste de fournisseurs d'e-mail. Elle est éditable.
9. **Identités codées en dur.** « Bonjour fogon.gaming », `fogon.gaming@gmail.com`, « 18 400 € » en en-tête sont des valeurs d'exemple. Elles doivent provenir de la session et de la base.
10. **Dates d'exemple.** « Lundi 26 octobre 2026 » est la date du jour de rédaction ; l'interface affiche toujours la date réelle du fuseau `Europe/Paris`.

---

## 1. SOCLE DE DONNÉES STATISTIQUE

Aucune statistique n'est fiable si les événements sous-jacents ne sont pas horodatés. Ce socle est donc **le premier chantier** de la partie statistique.

### 1.1 Entités sources

- **Prestataire** (le compte) : identité légale, régime de TVA, réglages métier.
- **Saison** : année calendaire des mariages (ex. 2026) + objectifs (CA, nombre de mariages, taux).
- **Canal** : Mariages.net, Instagram, Bouche-à-oreille, Site direct, Prescripteur (salle, wedding planner), Autre. Chaque canal a un **coût annuel** (abonnement, publicité).
- **Lead** : demande entrante. **Couple** : lead converti (ou saisi en direct).
- **Événement** : le mariage (date, lieu, nombre d'invités, programme).
- **Message** : e-mail ou note, entrant/sortant, rattaché à un lead ou couple.
- **Devis** + **LigneDevis** ; **Contrat** ; **Échéance** ; **Paiement**.
- **Rendez-vous** ; **Tâche** ; **Fichier** ; **ActionIA** (journal d'audit) ; **Avis** (note client post-mariage).

### 1.2 Horodatages obligatoires (jamais nuls une fois l'étape franchie)

- `lead.received_at` — réception de la demande (date de l'e-mail, pas de l'import).
- `lead.qualified_at` — passage en lead qualifié (humain ou IA).
- `lead.first_response_at` — premier message **sortant personnalisé** (hors accusé automatique).
- `lead.rdv_scheduled_at` et `lead.rdv_held_at` — fixé / effectivement tenu.
- `quote.sent_at`, `quote.first_viewed_at`, `quote.accepted_at`, `quote.expired_at`.
- `lead.signed_at`, `lead.lost_at` + `lead.lost_reason` (liste fermée, §2).
- `payment.due_at`, `payment.paid_at`, `payment.method`.
- `event.delivered_at` (livraison finale), `review.received_at`.

### 1.3 Historique de statut (table append-only `lead_status_history`)

Chaque changement de statut crée une ligne **jamais modifiée** : `lead_id`, `from_status`, `to_status`, `changed_at`, `changed_by` (`user`, `ai`, `system`), `reason`. C'est la **source unique** de tous les entonnoirs et durées d'étape. Un statut ne s'écrase jamais sans trace.

### 1.4 Dimensions d'analyse (axes de découpe disponibles partout)

- **Temps** : jour, semaine ISO, mois, trimestre, saison, année ; comparaison N / N-1 alignée sur le même jour de saison.
- **Canal**, **formule**, **option**, **tranche de budget**, **tranche d'invités**, **département / région**, **type de lieu** (château, domaine, mairie, ferme, autre).
- **Lead-time** : délai entre la demande et la date du mariage (< 3 mois, 3–6, 6–12, 12–18, > 18).
- **Jour et heure de réception** (grille 7 × 24).
- **Tranche de TTFT** (< 1 h, 1–2 h, 2–8 h, 8–24 h, > 24 h).

Chaque graphique propose un sélecteur « **Découper par…** » qui re-calcule le même indicateur sur une de ces dimensions.

### 1.5 Définition formelle des populations

- **Lead brut** : tout e-mail ou saisie classé « Demande », y compris ceux qui seront écartés.
- **Lead qualifié** : respecte les 3 critères (identité, date ou période, mention de prestation) et n'est pas blacklisté ni doublon.
- **Lead disponible** : lead qualifié dont la date n'est pas déjà signée par ailleurs (ou n'est pas dans la plage de blocage).
- **Lead contacté** : lead disponible ayant `first_response_at`.
- **Lead chaud** : lead disponible avec RDV tenu ou devis consulté dans les 7 derniers jours.
- **Lead dormant** : lead disponible sans aucun événement depuis plus de `stagnation_days` `[HYP: 10]`.
- **Lead clôturé** : statut `SIGNE` ou `PERDU`. **Seuls les leads clôturés alimentent les taux de conversion historiques.**

### 1.6 Les trois bases de calcul du chiffre d'affaires

- **Base Réservation** (par défaut sur le cockpit) : le CA est compté à la **date de signature**. Répond à : « combien ai-je vendu cette année ? »
- **Base Prestation** : le CA est compté à la **date du mariage**. Répond à : « combien vais-je réaliser sur la saison 2027 ? » Indispensable pour la comptabilité d'engagement.
- **Base Encaissement** : le CA est compté à la **date de paiement réel**. Répond à : « combien d'argent est sur mon compte ? »

Chaque carte financière affiche un **petit sélecteur de base** (Réservation · Prestation · Encaissement). La base active est toujours rappelée en sous-titre de la carte, pour éviter toute lecture ambiguë.

### 1.7 Règles transversales de calcul

- **Fuseau unique** : `Europe/Paris`. Les durées traversant un changement d'heure (dernier dimanche de mars / octobre) sont calculées sur des instants UTC, jamais sur des heures locales soustraites.
- **Heures ouvrées configurables** : par défaut lundi–vendredi 09:00–19:00 et samedi 10:00–14:00 `[HYP]`. Les plages sont éditables dans `/dashboard/profil`.
- **Arrondis** : montants au centime (demi supérieur), pourcentages à 1 décimale, délais en minutes entières puis formatés (« 1 h 42 »).
- **Devise** : EUR, format français `2 800,00 €` (espace fine insécable avant le symbole).
- **Seuil d'échantillon** : tout taux calculé sur **n < 10** affiche la valeur grisée avec la mention « échantillon faible (n = 6) ». Aucune couleur verte/rouge n'est appliquée sous ce seuil.
- **Intervalle de confiance** : tout taux (conversion, signature, ouverture) affiche en infobulle son **intervalle de Wilson à 95 %** (§3.1).
- **Valeurs manquantes** : jamais remplacées par zéro. Elles sont affichées « — » et exclues du calcul, avec un compteur « 3 fiches sans budget ».
- **Rafraîchissement** : les indicateurs de vitesse se recalculent à chaque événement ; les indicateurs lourds (prévisions, saisonnalité) toutes les 15 minutes et à la demande via un bouton « Actualiser ».

---

## 2. CATALOGUE EXHAUSTIF DES INDICATEURS

**Format de chaque fiche** : identifiant — nom · formule · unité · seuils · visualisation · pages d'affichage · priorité.

### FAMILLE A — ACQUISITION ET VOLUME

- **STA-A01 — Leads bruts** · `COUNT(lead)` sur la période · entier · pas de seuil · compteur + variation N-1 · Dashboard, Rapports · **P0**
- **STA-A02 — Leads qualifiés** · `COUNT(lead WHERE qualifié)` · entier · compteur + barre empilée (qualifiés / écartés) · Rapports · **P0**
- **STA-A03 — Taux de qualification** · `A02 / A01 × 100` · % · vert > 60, ambre 40–60, rouge < 40 · jauge · Rapports · **P1**
- **STA-A04 — Faux leads interceptés** · `COUNT(e-mail classé Demande puis requalifié ou blacklisté)` · entier · doit tendre vers 0 · liste + courbe · Activité · **P0**
- **STA-A05 — Leads par canal** · `COUNT(lead GROUP BY canal)` · entier · histogramme horizontal · Rapports · **P0**
- **STA-A06 — Part de canal** · `leads_canal / A01 × 100` · % · anneau · Rapports · **P1**
- **STA-A07 — Lead-time médian** · `médiane(event.date − lead.received_at)` · jours · aucun seuil, indicateur de tendance · histogramme de distribution · Rapports · **P1**
- **STA-A08 — Carte thermique de réception** · `COUNT(lead) par (jour_semaine, heure)` · entier · grille 7×24, intensité = volume · Rapports · **P1**
- **STA-A09 — Indice saisonnier des demandes** · `leads_mois / moyenne_mensuelle_annuelle × 100` (base 100, sur ≥ 2 années si disponibles) · indice · courbe 12 mois + N-1 · Rapports · **P2**
- **STA-A10 — Coût d'acquisition par canal (CAC)** · `coût_annuel_canal / nombre_signatures_canal` · € · comparaison au panier moyen HT · barres · Rapports · **P1**
- **STA-A11 — Retour sur investissement canal** · `(CA_HT_signé_canal − coût_canal) / coût_canal × 100` · % · vert > 300, ambre 100–300, rouge < 100 `[HYP]` · barres · Rapports · **P1**
- **STA-A12 — Taux de doublons** · `COUNT(lead fusionné) / A01 × 100` · % · info · Activité · **P2**
- **STA-A13 — Taux de demandes sur date indisponible** · `COUNT(lead conflit_date) / A02 × 100` · % · seuil d'alerte > 30 % : signale une fermeture trop précoce du calendrier ou un manque de communication des disponibilités · jauge · Agenda, Rapports · **P1**
- **STA-A14 — Budget déclaré médian vs prix moyen vendu** · `médiane(budget_declare)` et `moyenne(devis_HT)` · € · écart > 25 % = alerte de positionnement tarifaire · double barre · Rapports · **P2**
- **STA-A15 — Complétude des demandes** · `moyenne(champs_remplis / champs_attendus)` sur nom, date, lieu, invités, budget, téléphone · % · < 60 % → suggérer un formulaire de contact plus guidé · jauge · Rapports · **P2**

### FAMILLE B — VÉLOCITÉ ET RÉACTIVITÉ

- **STA-B01 — TTFT médian (temps réel)** · `médiane(first_response_at − received_at)` · minutes · vert < 120, ambre 120–480, rouge > 480 `[HYP]` · jauge + sparkline 12 semaines · Dashboard (KPI n°2) · **P0**
- **STA-B02 — TTFT médian (heures ouvrées)** · même formule, intervalle mesuré uniquement dans les plages ouvrées · minutes · vert < 60, ambre 60–240, rouge > 240 `[HYP]` · jauge secondaire · Rapports · **P1**
- **STA-B03 — TTFT P90** · `percentile_90(...)` · minutes · révèle les pires cas · valeur seule · Rapports · **P1**
- **STA-B04 — Taux de respect du SLA de réponse** · `COUNT(lead avec TTFT ≤ sla) / COUNT(lead contacté) × 100`, `sla = 120 min` `[HYP]` · % · vert > 80, ambre 60–80, rouge < 60 · jauge · Dashboard, Rapports · **P0**
- **STA-B05 — Leads sans réponse > 24 h** · `COUNT(lead disponible sans first_response_at ET received_at < now − 24 h)` · entier · tout > 0 est rouge · badge cliquable ouvrant la liste filtrée · Dashboard · **P0**
- **STA-B06 — Âge du plus ancien lead non répondu** · `max(now − received_at)` · durée · compteur vivant mis à jour chaque minute · Dashboard · **P0**
- **STA-B07 — Durée par étape** · `médiane(durée de séjour dans chaque statut)` calculée depuis `lead_status_history` · jours · barres horizontales par étape (identifie le goulot) · Rapports · **P1**
- **STA-B08 — Cycle de vente médian** · `médiane(signed_at − received_at)` sur leads signés · jours · aucun seuil, tendance N-1 · Rapports · **P1**
- **STA-B09 — Délai devis → décision** · `médiane(accepted_at ou lost_at − quote.sent_at)` · jours · calibre le moment de la relance · Rapports · **P1**
- **STA-B10 — Leads stagnants** · `COUNT(lead dormant)` · entier · ambre dès 1, rouge dès 5 · badge + liste · Dashboard · **P0**
- **STA-B11 — Respect des relances** · `COUNT(relances envoyées à ±24 h de l'échéance) / COUNT(relances dues) × 100` · % · vert > 90 · jauge · Rapports · **P1**
- **STA-B12 — Charge de traitement du jour** · `COUNT(tâches + réponses attendues dues aujourd'hui)` · entier · estimation du temps nécessaire (`n × temps_moyen_par_action`) · bandeau « environ 25 min de travail » · Dashboard · **P1**
- **STA-B13 — Âge du pipeline** · `moyenne pondérée de l'ancienneté des leads actifs` · jours · alerte si croissance 3 semaines de suite · courbe · Rapports · **P2**

### FAMILLE C — CONVERSION ET PERTE

- **STA-C01 — Taux de signature sur leads qualifiés** · `COUNT(SIGNE) / COUNT(qualifiés clôturés) × 100` · % · vert > 35, ambre 20–35, rouge < 20 `[HYP]` · jauge + objectif saison · Dashboard (KPI n°3), Rapports · **P0**
- **STA-C02 — Taux de signature sur leads disponibles** · même formule restreinte aux leads disponibles · % · plus élevé que C01, c'est la vraie mesure de l'efficacité commerciale · jauge · Rapports · **P0**
- **STA-C03 — Entonnoir complet** · `Bruts → Qualifiés → Disponibles → Contactés → RDV tenus → Devis émis → Devis consultés → Signés` · entier + % de passage · entonnoir horizontal avec le taux de fuite entre chaque étape surligné · Rapports · **P0**
- **STA-C04 — Taux de passage par étape** · `COUNT(entrée étape n+1) / COUNT(entrée étape n)` · % · chaque taux porte son intervalle de Wilson · flèches annotées sur l'entonnoir · Rapports · **P0**
- **STA-C05 — Taux de présence au rendez-vous** · `rdv_tenus / rdv_fixés × 100` · % · vert > 85 · jauge · Rapports · **P1**
- **STA-C06 — Taux de devis après RDV** · `devis_émis / rdv_tenus × 100` · % · info · Rapports · **P1**
- **STA-C07 — Taux de signature après devis** · `signés / devis_émis × 100` · % · vert > 45 `[HYP]` · jauge · Rapports · **P0**
- **STA-C08 — Taux de consultation du devis** · `COUNT(devis avec first_viewed_at) / devis_émis × 100` · % · exige un lien de consultation suivi (§4, page 8) · jauge · Rapports · **P2**
- **STA-C09 — Signature par canal / formule / budget / lead-time / tranche TTFT** · `C02` découpé sur la dimension choisie · % avec intervalle de confiance et n · tableau + barres · Rapports · **P0**
- **STA-C10 — Motifs de perte** · liste fermée : _Prix · Date prise ailleurs · A choisi un confrère · Pas de réponse du couple · Annulation du projet · Hors zone · Style non adapté · Autre_ · `COUNT(lost_reason) / COUNT(PERDU)` · % · camembert + évolution mensuelle · Rapports · **P0**
- **STA-C11 — Taux de réactivation après relance** · `COUNT(lead dormant relancé puis répondant sous 7 j) / COUNT(lead dormant relancé)` · % · mesure séparément J+3 et J+7 · barres · Rapports · **P1**
- **STA-C12 — Taux de perte silencieuse** · `COUNT(PERDU motif « Pas de réponse ») / COUNT(PERDU)` · % · > 40 % = le suivi est insuffisant · jauge · Rapports · **P2**
- **STA-C13 — Effet de la vitesse de réponse (mesuré)** · taux de signature par tranche de TTFT (§1.4) · % · remplace l'affirmation « ×2,4 » de la V3 par la valeur réelle du prestataire, avec ratio relatif et intervalle de confiance · barres · Rapports · **P1**
- **STA-C14 — Taux d'annulation après signature** · `COUNT(contrat annulé) / COUNT(SIGNE) × 100` · % · info, avec montant d'acompte conservé ou remboursé · Contrats · **P1**

_(Suite du catalogue — familles D à H : revenus, trésorerie, calendrier, production, IA et santé système — dans la section suivante.)_

### FAMILLE D — REVENUS, MARGE ET TRÉSORERIE

- **STA-D01 — CA signé HT (base Réservation)** · `Σ montant_HT des contrats dont signed_at ∈ période` · € · barre de progression vers l'objectif de saison · Dashboard (KPI n°4), Contrats, Rapports · **P0**
- **STA-D02 — CA signé TTC** · `Σ montant_TTC` · € · bascule HT/TTC · Contrats · **P0**
- **STA-D03 — CA de la saison (base Prestation)** · `Σ montant_HT des contrats signés dont event.date ∈ saison` · € · comparé à N-1 · Rapports · **P0**
- **STA-D04 — CA encaissé (base Encaissement)** · `Σ paiements dont paid_at ∈ période` · € · courbe cumulée mensuelle · Contrats · **P0**
- **STA-D05 — Carnet de commandes (backlog)** · `Σ HT des contrats signés dont event.date > aujourd'hui` · € · indique la visibilité sur l'activité à venir, exprimée aussi en « mois d'activité » (`backlog / CA mensuel moyen`) · Rapports · **P1**
- **STA-D06 — CA prévisionnel pondéré** · formule calibrée §3.2, avec **trois scénarios** (prudent, central, optimiste) · € · zone ombrée à trois niveaux · Rapports, Dashboard · **P0**
- **STA-D07 — Avancement vs objectif et rythme requis** · `D01 / objectif × 100` et `(objectif − D01) / semaines_restantes` · % et €/semaine · vert si le rythme actuel ≥ rythme requis · jauge + phrase « il vous reste 6 200 € à signer, soit 1,4 mariage » · Dashboard · **P1**
- **STA-D08 — Panier moyen et médian (HT)** · `Σ HT / n` et `médiane(HT)` · € · écart moyenne/médiane > 15 % signale un contrat atypique · double valeur · Rapports · **P0**
- **STA-D09 — Mix de formules** · `contrats_formule / contrats_total` · % · anneau · Rapports, Tarifs · **P1**
- **STA-D10 — Taux de rattachement d'options** · `contrats avec ≥ 1 option / contrats × 100` · % · vert > 50 `[HYP]` · jauge · Tarifs, Rapports · **P1**
- **STA-D11 — Revenu par option** · `Σ HT option / nombre de ventes de l'option` · € · classement des options par contribution au CA · Tarifs · **P2**
- **STA-D12 — Taux de remise** · `Σ remises / Σ prix catalogue × 100` · % · alerte > 8 % `[HYP]` · valeur · Rapports · **P2**
- **STA-D13 — Taux d'acomptes perçus** · `acomptes encaissés / acomptes dus × 100` · % · vert 100, rouge si un acompte dû a plus de 7 jours de retard · Contrats · **P0**
- **STA-D14 — Délai médian signature → acompte** · `médiane(paid_at acompte − signed_at)` · jours · vert < 5 · Contrats · **P1**
- **STA-D15 — Soldes à échoir dans les 30 jours** · `Σ solde dont due_at ∈ [now, now + 30 j]` · € · liste détaillée avec action « Relancer » · Contrats, Dashboard · **P0**
- **STA-D16 — Soldes en souffrance et vieillissement** · `Σ solde dont due_at < now et non payé`, ventilé en tranches **0–7 j, 8–15 j, 16–30 j, > 30 j** · € · barres empilées oranges → rouges · Contrats · **P0**
- **STA-D17 — DSO (délai moyen de recouvrement)** · `(créances ouvertes / CA TTC facturé sur 90 j) × 90` · jours · vert < 15 · valeur · Contrats · **P2**
- **STA-D18 — Prévision de trésorerie 12 mois** · modèle §3.4 · € par mois · courbe des entrées attendues + zone d'incertitude · Contrats · **P1**
- **STA-D19 — Marge brute par mariage** · `HT − coûts directs` (second photographe, déplacement, fabrication d'album, stockage, sous-traitance) · € et % · vert > 65 % `[HYP]` · tableau trié · Rapports · **P1**
- **STA-D20 — Taux horaire effectif** · formule §3.7 · €/h · comparé à l'objectif horaire fixé dans le profil · Rapports · **P1**
- **STA-D21 — Seuil de rentabilité annuel** · formule §3.7 · nombre de mariages · jauge « 7 mariages sur 11 pour couvrir vos charges » · Rapports · **P1**
- **STA-D22 — Annulations et remboursements** · `Σ acomptes remboursés` et `Σ acomptes conservés` · € · liste · Contrats · **P2**
- **STA-D23 — Concentration du CA par canal (indice HHI)** · `HHI = Σ (part_canal)²` avec parts en fraction (0 à 1) · indice · alerte si > 0,50 (dépendance à un seul canal) · valeur + phrase d'explication · Rapports · **P2**
- **STA-D24 — Potentiel restant** · `dates disponibles × panier moyen HT × taux de signature` · € · estimation du CA encore atteignable avant la fin de saison · Dashboard, Rapports · **P2**

### FAMILLE E — CALENDRIER ET CAPACITÉ

- **STA-E01 — Indice de saturation calendaire pondéré (SSI)** · formule §3.3 · % · vert < 60, ambre 60–85, rouge > 85 (le rouge est une bonne nouvelle commerciale mais déclenche une révision tarifaire) · jauge · Agenda, Dashboard · **P0**
- **STA-E02 — Samedis signés** · `COUNT(samedis avec un mariage signé)` sur `N` samedis de saison · « 14 / 22 » · barre segmentée (1 segment = 1 samedi) · Agenda · **P0**
- **STA-E03 — Options en cours et prochaine expiration** · `COUNT(options actives)` et `min(option.expires_at)` · entier + date · rouge si une option expire dans moins de 48 h · Agenda, Dashboard · **P0**
- **STA-E04 — Dates en concurrence** · `COUNT(dates avec ≥ 2 leads actifs)` · entier · badge orange · Agenda · **P0**
- **STA-E05 — Dates les plus convoitées** · `top 10 dates par nombre de demandes` (y compris celles refusées) · liste · sert à décider d'un tarif majoré · Agenda, Rapports · **P1**
- **STA-E06 — Valeur moyenne d'une journée selon le jour de semaine** · `moyenne(HT) group by jour (ven., sam., dim.)` · € · histogramme · Rapports · **P2**
- **STA-E07 — Date de saturation projetée** · formule §3.3 (T90) · date · phrase « à ce rythme, votre saison sera pleine à 90 % le 12 mars » · Agenda, Dashboard · **P1**
- **STA-E08 — Charge hebdomadaire** · `Σ heures (prestation + trajet + post-production + RDV + administratif)` par semaine ISO · heures · vert < 45, ambre 45–55, rouge > 55 `[HYP]` · barres par semaine · Agenda · **P1**
- **STA-E09 — Chaîne de week-ends** · `max(nombre de week-ends consécutifs avec mariage)` · entier · ambre ≥ 4, rouge ≥ 6 (risque d'épuisement et de retards de livraison) · Agenda · **P2**
- **STA-E10 — Distance cumulée de la saison** · `Σ km aller-retour` calculés depuis l'adresse du prestataire vers chaque lieu · km et coût estimé au barème configuré · Rapports · **P2**
- **STA-E11 — Remplissage par mois** · `jours réservés / jours ouvrables du mois × 100` · % · carte thermique 12 mois · Agenda · **P1**
- **STA-E12 — Fenêtres creuses** · mois ou week-ends sous 40 % de remplissage à moins de 90 jours · liste de suggestions d'actions (offre vendredi/dimanche, mise en avant sur un canal) · Agenda · **P2**
- **STA-E13 — Options expirées sans signature** · `COUNT(option expirée) / COUNT(options posées) × 100` · % · > 50 % signale des options posées trop largement · Agenda · **P2**

### FAMILLE F — PRODUCTION, LIVRAISON ET SATISFACTION

- **STA-F01 — Backlog de post-production** · `Σ jours-travail estimés des mariages dont livraison non effectuée` · jours · vert < 10, ambre 10–20, rouge > 20 `[HYP]` · jauge · Production, Dashboard · **P1**
- **STA-F02 — Délai de livraison médian** · `médiane(delivered_at − event.date)` · jours · comparé à l'engagement contractuel · Production · **P1**
- **STA-F03 — Livraisons dans les délais** · `COUNT(livrées ≤ engagement) / COUNT(livrées) × 100` · % · vert > 95 · jauge · Production · **P1**
- **STA-F04 — Livraisons en retard** · `COUNT(mariages dont now > event.date + engagement et non livré)` · entier · tout > 0 est rouge et remonte sur le Dashboard · **P0**
- **STA-F05 — Note moyenne des avis** · `moyenne(note sur 5)` · note · vert ≥ 4,7 · étoiles + n · Rapports · **P2**
- **STA-F06 — Net Promoter Score** · `%(notes 9–10) − %(notes 0–6)` sur une question « recommanderiez-vous ? » · points de −100 à +100 · vert > 50 · jauge · Rapports · **P2**
- **STA-F07 — Taux de collecte d'avis** · `avis reçus / demandes d'avis envoyées × 100` · % · vert > 40 · Rapports · **P2**
- **STA-F08 — Recommandations générées** · `COUNT(lead dont le canal est « bouche-à-oreille » ET rattaché à un ancien couple)` · entier · Rapports · **P2**
- **STA-F09 — Ventes complémentaires post-mariage** · `Σ HT albums, tirages, galeries prolongées vendus après le jour J / nombre de mariages` · € par mariage · Rapports · **P2**
- **STA-F10 — Engagement sur la galerie** · `couples ayant ouvert la galerie sous 7 j / galeries livrées` · % · Production · **P3**
- **STA-F11 — Avancement de la checklist Jour J** · `éléments cochés / total` par mariage à J-7 · % · rouge < 80 % à J-7 · Fiche mariage, Dashboard · **P1**

### FAMILLE G — INTELLIGENCE ARTIFICIELLE ET COMMUNICATION

- **STA-G01 — Précision, rappel et F1 du tri** · par classe (`Demande`, `Conversation`, `Administratif`, `Publicité`) : `précision = VP/(VP+FP)`, `rappel = VP/(VP+FN)`, `F1 = 2·P·R/(P+R)` · % · **objectif rappel Demande ≥ 98 %** (ne jamais rater un vrai lead) · tableau · Activité · **P0**
- **STA-G02 — Matrice de confusion** · compte des couples (classe prédite, classe corrigée) · grille 4×4 · Activité · **P1**
- **STA-G03 — Taux de correction manuelle** · `COUNT(requalifications) / COUNT(e-mails triés) × 100` · % · vert < 5 · courbe · Activité · **P0**
- **STA-G04 — Brouillons acceptés sans modification** · `COUNT(envoyés identiques) / COUNT(brouillons générés) × 100` · % · Activité · **P1**
- **STA-G05 — Taux d'édition** · `moyenne(distance de Levenshtein normalisée entre brouillon et message envoyé)` · 0 à 1 · vert < 0,15 · Activité · **P2**
- **STA-G06 — Brouillons rejetés** · `COUNT(brouillons supprimés sans envoi) / COUNT(générés)` · % · > 25 % = le persona IA doit être revu · Activité · **P1**
- **STA-G07 — Violations de la règle « ne jamais inventer un prix »** · `COUNT(brouillons contenant un montant absent du catalogue ou du devis)` · entier · **tolérance zéro** : toute valeur > 0 bloque l'envoi du brouillon et alerte en rouge · Activité · **P0**
- **STA-G08 — Latence de traitement** · `P95(temps entre réception de l'e-mail et classement)` · secondes · vert < 90 s · Activité · **P1**
- **STA-G09 — Coût IA par lead** · `Σ coût des appels modèle / leads traités` · € · Activité · **P2**
- **STA-G10 — Temps gagné estimé** · `brouillons acceptés × temps de rédaction manuelle moyen` (`[HYP]` 6 min) · heures · phrase « Aumatly vous a fait gagner 14 h ce mois-ci » · Dashboard, Activité · **P2**
- **STA-G11 — Calibration de la confiance** · erreur de calibration attendue `ECE = Σ (n_b/N) · |précision_b − confiance_b|` sur 10 tranches de score · 0 à 1 · vert < 0,05 · diagramme de fiabilité · Activité · **P2**

### FAMILLE H — SANTÉ DES DONNÉES ET DU SYSTÈME

- **STA-H01 — Fraîcheur de la synchronisation Gmail** · `now − dernière lecture réussie` · secondes · vert < 120, ambre 120–600, rouge > 600 · pastille · Connexions, en-tête · **P0**
- **STA-H02 — Taux d'erreur du démon de fond** · `cycles en erreur / cycles totaux sur 24 h` · % · vert < 1 · Connexions · **P0**
- **STA-H03 — Échecs d'envoi** · `COUNT(e-mails sortants en échec non repris)` · entier · tout > 0 est rouge et visible dans l'en-tête · **P0**
- **STA-H04 — Jours avant expiration du jeton Google** · `token.expires_at − now` (ou statut de refresh) · jours · ambre < 7 · Connexions · **P0**
- **STA-H05 — Quotas d'API consommés** · `appels / quota quotidien` pour Gmail, Drive, Calendar · % · ambre > 60, rouge > 85 · Connexions · **P1**
- **STA-H06 — Complétude des fiches mariage** · `champs critiques remplis / champs critiques attendus` (téléphone, adresse du lieu, programme, contact tiers) · % · rouge < 70 % à J-30 · Couples · **P1**
- **STA-H07 — Performance perçue** · `P95 du temps d'affichage de chaque page` · secondes · vert < 1,5 s · supervision interne · **P1**
- **STA-H08 — Sessions sans erreur front** · `sessions sans exception / sessions totales` · % · vert > 99,5 · supervision interne · **P1**
- **STA-H09 — Dernière sauvegarde et test de restauration** · dates · rouge si la sauvegarde a plus de 26 h ou si aucune restauration n'a été testée depuis 90 j · Connexions (zone administrateur) · **P0**

---

## 3. MODÈLES MATHÉMATIQUES, PRÉVISION ET RIGUEUR STATISTIQUE

Les formules ci-dessous sont **normatives** : l'implémentation doit les reproduire exactement, avec des tests unitaires dont les valeurs attendues sont calculées à la main (au moins 3 cas par formule, dont un cas limite : n = 0, n = 1, division par zéro).

### 3.1 Intervalle de confiance de Wilson pour une proportion

Pour `k` succès sur `n` essais, `p = k / n`, `z = 1,96` (niveau 95 %) :

```
centre   = (p + z²/(2n)) / (1 + z²/n)
demi_larg = z · √( p(1−p)/n + z²/(4n²) ) / (1 + z²/n)
IC95 = [ centre − demi_larg ; centre + demi_larg ]
```

Cas limites : si `n = 0`, afficher « — » ; si `k = 0` ou `k = n`, la formule reste valable (contrairement à l'intervalle normal). Exemple de rendu : _Taux de signature 38 % [IC95 : 24 – 54 %], n = 21_.

### 3.2 CA prévisionnel pondéré calibré (remplace la V3)

**Principe.** La probabilité de signature d'un lead dépend de son étape. Au départ, on utilise une probabilité `a priori` (`[HYP]`), puis on la « tire » progressivement vers la fréquence réelle observée (estimateur bayésien de type Beta-Binomial) :

```
p_k = ( s_k + m · p0_k ) / ( n_k + m )
```

- `n_k` = nombre de leads clôturés qui ont atteint l'étape `k` ; `s_k` = parmi eux, ceux qui ont signé.
- `p0_k` = a priori : RDV planifié `0,35`, Devis émis `0,70` `[HYP]`, Répondu `0,15` `[HYP]`, Nouveau `0,05` `[HYP]`.
- `m` = force de l'a priori `[HYP : 20]`. Avec peu de données, on reste proche de l'a priori ; avec 200 leads, les données dominent.

**Ajustement par l'ancienneté du devis.** Un devis sans réaction depuis longtemps vaut moins :

```
f(a) = exp( − max(0, a − d50) / τ )
```

avec `a` = ancienneté du devis en jours, `d50` = délai médian de décision observé (STA-B09), `τ = 14 j` `[HYP]`.

**CA prévisionnel (base Prestation ou Réservation selon la bascule) :**

```
CA_prév = CA_signé + Σ_leads_actifs  Montant_HT_i · p_k(i) · f(a_i)
```

**Trois scénarios** : _prudent_ = remplacer `p_k` par la borne basse de Wilson ; _central_ = `p_k` ; _optimiste_ = borne haute de Wilson. L'interface affiche le central en grand, et les deux bornes en dessous. Les leads sans montant utilisent le panier moyen HT (STA-D08) et sont comptabilisés dans un compteur « 2 leads valorisés au panier moyen ».

### 3.3 Saturation du calendrier et date de saturation projetée

```
SSI_pond = ( S + q · O ) / N × 100
```

- `S` = dates signées dans la fenêtre de saison ; `O` = dates sous option ; `q` = probabilité qu'une option se transforme `[HYP : 0,5]`, remplacée dès 20 options clôturées par la fréquence réelle (STA-E13 complémentaire).
- `N` = nombre de dates ouvrées à la vente, **paramétrable** : par défaut les samedis du 1er mai au 30 septembre, mais le prestataire peut inclure vendredis, dimanches et d'autres mois. Le nombre `22` de la V3 n'est plus une constante.

**Date de saturation projetée.** Avec `v` le rythme de signature des 8 dernières semaines (dates signées par semaine) :

```
T90 = aujourd'hui + ( 0,9 · N − S ) / v   (en semaines)
```

Si `v = 0`, afficher « rythme insuffisant pour projeter ». Si `S ≥ 0,9N`, afficher « seuil de 90 % atteint ».

### 3.4 Prévision de trésorerie

Pour chaque échéance `j` (montant `M_j`, date prévue `d_j`) :

```
Encaissement_attendu(mois m) = Σ_j  M_j · P(payée dans le mois m)
```

- Pour une échéance **non échue** : `P` = loi empirique du délai de paiement du prestataire (par exemple 70 % à l'échéance, 20 % sous 15 j, 8 % sous 45 j, 2 % au-delà, `[HYP]` jusqu'à 20 paiements observés).
- Pour une échéance **déjà en retard** de `r` jours : `P` décroît avec `r` selon le même modèle (probabilité conditionnelle).
- Les contrats **en option** (non signés) ne sont jamais comptés ; les leads pondérés (§3.2) sont affichés dans une couche séparée, atténuée.

### 3.5 Mesure de l'effet de la vitesse de réponse (sans surpromettre)

- **Mode simple (n < 40 leads clôturés)** : tableau du taux de signature par tranche de TTFT, avec n et IC95 de chaque tranche.
- **Mode régression (n ≥ 40)** : régression logistique

```
logit P(signé) = β0 + β1·ln(1 + TTFT_h) + β2·budget + β3·lead_time + β4·canal + …
```

L'interface affiche l'**odds ratio** `exp(β1)` et sa significativité, accompagné de la mention obligatoire : _« Corrélation observée, non preuve de causalité : les leads les plus sérieux peuvent aussi être ceux auxquels vous répondez le plus vite. »_

### 3.6 Comparer deux périodes sans se tromper

- Deux taux (ex. signature 2026 vs 2025) : **test z de deux proportions** si `n ≥ 30` des deux côtés ; **test exact de Fisher** sinon.
- Une flèche « ↑ +22 % vs 2025 » n'est colorée (vert/rouge) que si `p < 0,05`. Sinon : flèche grise et mention « écart non significatif ».
- La comparaison N / N-1 est **alignée sur le même jour de l'année** (`1er janvier → aujourd'hui` contre `1er janvier → même jour N-1`), jamais année pleine contre année partielle.

### 3.7 Rentabilité réelle

```
Heures_mariage = présence + trajet + RDV/visio + préparation + post-production + administratif
Taux_horaire_effectif = ( CA_HT − coûts_directs ) / Heures_mariage
Seuil_rentabilité (en mariages) N* = Charges_fixes_annuelles / ( Panier_moyen_HT − Coût_variable_moyen )
```

Les heures sont saisies (ou chronométrées) par mariage ; en l'absence de saisie, un forfait par formule `[HYP]` est utilisé et l'indicateur porte la mention « estimation ».

### 3.8 Score de lead (0 à 100)

```
Score = 100 · Σ w_i · s_i     avec Σ w_i = 1 et chaque s_i ∈ [0 ; 1]
```

- `s1` Disponibilité de la date (1 libre, 0,3 option concurrente, 0 prise) · `w1 = 0,25`
- `s2` Adéquation du budget au panier moyen (`min(1, budget / prix_formule)`) · `w2 = 0,20`
- `s3` Taux de signature historique du canal · `w3 = 0,15`
- `s4` Lead-time dans la zone favorable (3–12 mois = 1) · `w4 = 0,10`
- `s5` Complétude de la demande (STA-A15) · `w5 = 0,10`
- `s6` Engagement (a répondu, a ouvert le devis, a posé une question) · `w6 = 0,20`

Poids `[HYP]`, ajustables ; après 60 leads clôturés, ils peuvent être ré-estimés par régression. Le score trie la file « À faire aujourd'hui » et colore un petit indicateur (flamme) sur la carte du lead. **Le score n'est jamais un critère de refus automatique.**

### 3.9 Saisonnalité et détection d'anomalies

- **Indice saisonnier** (≥ 24 mois de données) : rapport `valeur / moyenne mobile centrée sur 12 mois`, moyenné par mois.
- **Anomalie robuste** : `z = 0,6745 · (x − médiane) / MAD`, où `MAD = médiane(|x − médiane|)`. Alerte si `|z| > 3,5` (par exemple une chute brutale de demandes sur un canal, ou un pic de faux leads).

### 3.10 Décision de tri optimale : l'asymétrie des coûts

Rater un vrai lead (faux négatif) coûte un panier moyen (par exemple 2 500 €) ; examiner un faux lead (faux positif) coûte une minute. Le classement en « Demande » doit donc se faire dès que :

```
P(Demande | e-mail) > C_FP / ( C_FP + C_FN )
```

avec `C_FN = panier moyen × probabilité de signature` et `C_FP = valeur du temps passé à vérifier`. En pratique, ce seuil est **très bas (≈ 0,05 à 0,15)**. Conséquence de conception : l'IA ne **crée pas un couple** sous ce seuil de confiance, mais place l'e-mail dans une **file « À vérifier »** en haut de la boîte, plutôt que de le classer comme publicité. Les 3 critères de qualification (identité, date, prestation) décident de la création automatique d'une fiche ; le seuil de probabilité décide de la **mise en file de vérification**.

### 3.11 Table des constantes `[HYP]` et de leurs valeurs par défaut

- `sla_reponse_min = 120` · `stagnation_days = 10` · `option_validity_days = 7` · `acompte_pct = 30` · `solde_due_days_before = 15`
- `prior_p_nouveau = 0,05` · `prior_p_repondu = 0,15` · `prior_p_rdv = 0,35` · `prior_p_devis = 0,70` · `prior_strength_m = 20` · `quote_decay_tau_days = 14`
- `option_conversion_q = 0,5` · `week_hours_amber = 45` · `week_hours_red = 55` · `manual_draft_minutes = 6`
- `sample_min_for_color = 10` · `sample_min_regression = 40` · `sample_min_priors_override = 30`
- `business_hours` : lun–ven 09:00–19:00, sam 10:00–14:00 · `season_dates` : samedis du 1er mai au 30 septembre.

Toutes ces valeurs sont visibles et modifiables dans **Profil → Réglages métier**, chacune accompagnée d'une ligne d'aide (« que fait ce réglage ? ») et d'un bouton « réinitialiser ».

---

## 4. FONCTIONNALITÉS DÉTAILLÉES, PAGE PAR PAGE

**Structure de chaque page** : objet · données affichées · actions disponibles · règles métier · états (vide, chargement, erreur) · critères d'acceptation. Les statistiques référencées (`STA-xxx`) sont définies en section 2.

### 4.0 FONCTIONNALITÉS TRANSVERSALES (présentes sur toutes les pages)

- **FNC-T01 · Authentification (P0)** : connexion par compte Google (OAuth), session sécurisée, déconnexion, expiration de session après 30 jours d'inactivité, redirection vers la page demandée après connexion. Aucune page `/dashboard/*` n'est accessible sans session.
- **FNC-T02 · En-tête global (P0)** : logo, palette de commandes, pastille de synchronisation à 3 états (vert « à jour », ambre « retard de synchro », rouge « connexion rompue », STA-H01), CA signé de la saison (avec rappel de la base de calcul), cloche de notifications avec compteur, sélecteur de saison, menu du profil (profil, raccourcis clavier, aide, déconnexion). Aucune valeur n'est écrite en dur.
- **FNC-T03 · Barre latérale (P0)** : 5 groupes (Pilotage, Relation Couple, Production, Business, Système), élément actif surligné, **pastilles de compteurs** (Demandes sans réponse, E-mails à vérifier, Soldes en retard, Livraisons en retard), repli en rail de 64 px mémorisé, navigation à la flèche du clavier.
- **FNC-T04 · Palette de commandes ⌘K (P0)** : recherche universelle dans couples, leads, e-mails, devis, dates (« 14 juin ») et actions (« nouvelle demande », « aller à l'agenda »). Préfixes : `@` couple, `#` date, `>` action, `?` aide. Résultats groupés par type, derniers éléments consultés en premier, **résultat affiché en moins de 150 ms** à la frappe (index local), tolérance aux fautes (distance de Damerau-Levenshtein ≤ 2) et aux accents.
- **FNC-T05 · Centre de notifications (P0)** : types = nouveau lead, réponse d'un couple, brouillon IA prêt, option expirant dans 48 h, solde en retard, livraison en retard, erreur de synchro, devis consulté, RDV dans 1 h. Chaque notification est cliquable (mène à l'objet), marquable lue, regroupée par jour. **Préférences par type et par canal** (dans l'application, résumé e-mail quotidien à 08:00, notification navigateur), **heures silencieuses** configurables.
- **FNC-T06 · Sélecteur de saison global (P0)** : un choix unique (2025, 2026, 2027, Toutes) qui conditionne tous les compteurs, graphiques et listes, mémorisé dans l'URL.
- **FNC-T07 · État dans l'URL (P1)** : filtres, tri, vue, onglet et tiroir ouvert sont encodés dans l'adresse ; coller le lien restitue exactement la même vue. Le bouton Précédent ferme un tiroir avant de quitter la page.
- **FNC-T08 · Annulation universelle (P0)** : toute action déplacement, archivage, suppression ou envoi différé affiche un toast avec « Annuler » pendant 10 s. Un e-mail sortant est retenu 10 s avant l'envoi réel.
- **FNC-T09 · Historique par entité (P1)** : chaque lead, couple, devis et paiement possède une chronologie complète (qui, quand, quoi, ancienne et nouvelle valeur).
- **FNC-T10 · Exports (P1)** : tout tableau s'exporte en CSV, XLSX ; tout rapport en PDF ; l'ensemble des données du compte en archive JSON ; le dossier complet d'un couple en archive ZIP (export RGPD).
- **FNC-T11 · Imports (P1)** : CSV/XLSX avec **assistant en 4 étapes** : dépôt → mappage des colonnes (proposé automatiquement) → prévisualisation des 20 premières lignes avec erreurs soulignées → import avec rapport (créés, fusionnés, rejetés et raison).
- **FNC-T12 · Assistant de première utilisation (P0)** : 7 étapes (connexion Google → identité légale → tarifs → horaires et saison → persona IA → objectifs de saison → import de l'historique). Chaque étape est passable ; une jauge « profil complété à 60 % » reste visible jusqu'à 100 %.
- **FNC-T13 · États vides pédagogiques (P1)** : chaque liste vide explique ce qu'elle contiendra et propose l'action à effectuer (« aucune demande pour l'instant — ajoutez-en une ou connectez votre boîte »).
- **FNC-T14 · Aide contextuelle (P2)** : icône « ? » sur chaque indicateur affichant sa définition, sa formule en langage clair et son seuil.
- **FNC-T15 · Mode démonstration (P2)** : jeu de données fictif activable pour tester ou former, clairement marqué par une bande « Démonstration », sans jamais écrire dans les vraies données ni envoyer d'e-mail.
- **FNC-T16 · Corbeille (P1)** : tout élément supprimé reste récupérable 30 jours, puis est purgé définitivement.
- **FNC-T17 · Listes performantes (P1)** : virtualisation dès 100 lignes, pagination serveur au-delà de 1 000, chargement progressif.
- **FNC-T18 · Préférences d'interface (P2)** : densité (confortable / compacte), format de date, premier jour de la semaine, widgets du cockpit réorganisables.

---

### PAGE 1 — `/dashboard` : COCKPIT OPÉRATIONNEL

**Objet.** Traiter les urgences en moins de 3 minutes et savoir en un coup d'œil si la saison est sur la bonne trajectoire.

- **FNC-P01-01 · Bandeau d'accueil (P0)** : date réelle en français, salutation avec le prénom du compte, phrase dynamique (« 3 couples attendent une réponse, le plus ancien depuis 4 h 12 », STA-B06). Si rien n'est urgent : « Tout est à jour. »
- **FNC-P01-02 · Bandeau d'alertes critiques (P0)** : apparaît uniquement si l'une des conditions est vraie : lead sans réponse > 24 h (B05), échec d'envoi (H03), solde en souffrance > 15 j (D16), livraison en retard (F04), connexion Google rompue (H01/H04). Une ligne par alerte, avec bouton d'action direct.
- **FNC-P01-03 · 4 indicateurs principaux (P0)** : Nouvelles demandes (A01 filtré « Nouveau »), TTFT (B01), Taux de signature (C01) et CA signé (D01). Chaque carte affiche : valeur, variation vs N-1 (avec test de significativité, §3.6), mini-courbe 12 semaines, et un **clic qui mène à la vue filtrée correspondante**.
- **FNC-P01-04 · Indicateurs secondaires repliables (P1)** : SSI (E01), backlog (D05), CA prévisionnel central (D06), soldes à échoir (D15), backlog de post-production (F01).
- **FNC-P01-05 · Pipeline compact 70 % (P0)** : les 6 colonnes avec compteur et **total pondéré en €** par colonne ; cartes triées par score (§3.8) ; glisser-déposer entre colonnes (voir règles de transition en page 2).
- **FNC-P01-06 · « À faire aujourd'hui » 30 % (P0)** : file priorisée, **ordre déterministe** : (1) leads sans réponse, (2) brouillons IA à valider, (3) relances J+3/J+7 dues, (4) options expirant sous 48 h, (5) RDV du jour, (6) conflits de date, (7) soldes à relancer, (8) livraisons en retard, (9) checklists Jour J à J-7. Dans une même catégorie, tri par `urgence × valeur du dossier`. Chaque tâche propose : **action en un clic**, « Reporter » (demain / dans 3 jours / dans 1 semaine), « Terminé ». Estimation du temps restant (B12).
- **FNC-P01-07 · Encart du brouillon IA (P0)** : brouillon complet du lead le plus urgent, éditable sur place, avec les variables remplies mises en surbrillance et une pastille de confiance. Boutons : **Relire et envoyer**, **Régénérer** (avec choix du ton), **Ignorer**. Un brouillon contenant un montant non issu du catalogue est bloqué (G07).
- **FNC-P01-08 · Projets récents (P1)** : 4 pochettes `TactileFolder` des dossiers actifs les plus proches de la date du jour, avec compte à rebours et prochain jalon.
- **FNC-P01-09 · Personnalisation (P2)** : widgets masquables et réordonnables ; configuration mémorisée.
- **États** : compte neuf → assistant de démarrage dans la zone du pipeline ; aucune donnée sur la période → valeurs « — » ; erreur d'un widget → carte d'erreur locale avec « Réessayer » sans bloquer le reste.
- **Acceptation** : aucun nombre n'est affiché sans sa base de calcul accessible en infobulle ; le cockpit est utilisable (interactif) en moins de 1,5 s sur connexion 4G.

---

### PAGE 2 — `/dashboard/demandes` : PIPELINE CRM

- **FNC-P02-01 · Bascule de vue (P0)** : Kanban ou Liste, choix mémorisé.
- **FNC-P02-02 · Filtres cumulables (P0)** : saison, canal, statut, tranche de budget, plage de dates de mariage, département, score, « sans réponse », « dormant », « date en conflit ». Chaque filtre actif est une pastille supprimable ; compteur de résultats visible.
- **FNC-P02-03 · Recherche instantanée (P0)** : nom, ville, date, e-mail, téléphone, contenu des messages.
- **FNC-P02-04 · Vues enregistrées (P2)** : sauvegarder une combinaison de filtres sous un nom (« Chauds juin », « À relancer »).
- **FNC-P02-05 · Kanban à 6 colonnes (P0)** : `Nouveau`, `Répondu`, `Rendez-vous`, `Devis`, `Signé`, `Perdu`. En-tête de colonne : nombre, **total pondéré (§3.2)**, âge du plus ancien lead.
- **FNC-P02-06 · Règles de transition (P0)** :
    - `Nouveau → Répondu` : automatique à l'envoi du premier message personnalisé (renseigne `first_response_at`).
    - `Répondu → Rendez-vous` : à la création d'un RDV lié (et événement Google Agenda créé).
    - `Rendez-vous → Devis` : à l'envoi d'un devis (renseigne `quote.sent_at`).
    - `Devis → Signé` : à l'acceptation (saisie manuelle de la date de signature, ou signature en ligne en P2). **Déclenche** : création de la fiche couple, du dossier Drive, du plan de paiement, du blocage ferme de la date, annulation des options concurrentes, proposition d'e-mail de refus aux autres leads sur la même date.
    - `Tout → Perdu` : **motif obligatoire** (liste C10) ; propose le modèle « date indisponible » ou « confrères » si pertinent.
    - Retours en arrière autorisés avec confirmation et trace dans l'historique ; `Signé → autre` exige une confirmation renforcée (action rare et lourde).
    - Toute transition est **optimiste** côté client et **annulable** (FNC-T08).
- **FNC-P02-07 · Carte de lead (P0)** : prénoms, date avec compte à rebours, lieu, invités, budget, canal, âge de la demande, **flamme de score**, icône de conflit si date disputee, icône « devis consulté ». Survol : aperçu du dernier message.
- **FNC-P02-08 · Vue Liste (P0)** : colonnes triables et redimensionnables (couple, date, lieu, invités, budget, canal, statut, score, âge, dernière activité, prochaine action) ; sélection multiple avec **actions groupées** (changer le canal, décaler une relance, archiver, exporter, relancer avec un modèle).
- **FNC-P02-09 · Saisie manuelle (P0)** : formulaire minimal (prénoms + date) qui s'enrichit progressivement (e-mail, téléphone, lieu, invités, budget, canal, notes). **Détection de doublons à la frappe** (e-mail, téléphone, prénoms + date proches) avec proposition de fusion.
- **FNC-P02-10 · Fusion de doublons (P1)** : choix champ par champ, conservation de tous les messages, trace de fusion.
- **FNC-P02-11 · Tiroir de lead 580 px (P0)** : onglets **Résumé** (données éditables en ligne, score expliqué par ses 6 composantes), **Messages** (fil complet, réponse intégrée), **Devis**, **Notes**, **Historique**. Boutons : générer un devis, créer un RDV, décaler la relance, marquer perdu (avec motif), archiver.
- **FNC-P02-12 · Relances automatiques planifiées (P1)** : à chaque devis envoyé, deux tâches sont créées (J+3 et J+7) avec le brouillon correspondant préparé ; elles s'annulent seules dès qu'un message entrant du couple est reçu.
- **FNC-P02-13 · Alerte de conflit (P0)** : si la date d'un lead est signée ou sous option, bandeau orange dans la carte et le tiroir, avec les modales d'actions possibles (proposer des dates alternatives, recommander des confrères).
- **États** : colonne vide → indication « glissez un lead ici » ; liste filtrée vide → « aucun résultat » + bouton « effacer les filtres ».

---

### PAGE 3 — `/dashboard/agenda` : CALENDRIER, DISPONIBILITÉS ET CONFLITS

- **FNC-P03-01 · Vues (P0)** : Mois, Semaine, Liste, **Année en carte thermique** (remplissage par mois, E11).
- **FNC-P03-02 · Types de dates (P0)** : _Signé_ (vert), _Option_ (ambre hachuré), _Demande en cours_ (bleu), _Événement personnel Google_ (violet), _Indisponibilité manuelle_ (gris), _Jour férié_ et _vacances scolaires_ (repères discrets, P2).
- **FNC-P03-03 · Synchronisation Google Agenda bidirectionnelle (P0)** : un calendrier dédié « Aumatly – Mariages » est créé ; les mariages signés y sont écrits ; les événements des autres calendriers sélectionnés sont lus pour détecter les indisponibilités. Conflit de modification : la dernière écriture gagne, avec trace.
- **FNC-P03-04 · Poser une option (P0)** : depuis un lead, bouton « Poser une option » ; durée par défaut 7 j (réglable) ; **expiration automatique** avec notification 48 h avant ; prolongation en un clic ; libération manuelle avec proposition d'e-mail.
- **FNC-P03-05 · Détecteur de collision (P0)** : si deux leads actifs visent la même date, la case clignote orange et un panneau d'**arbitrage** compare côte à côte : budget, score, lead-time, canal, ancienneté, étape, historique d'échanges. L'outil **recommande sans décider** ; le prestataire choisit.
- **FNC-P03-06 · Liste d'attente par date (P1)** : les leads refusés sur une date prise sont placés en liste d'attente ; si la date se libère, une notification propose de contacter le premier de la liste avec le modèle adapté.
- **FNC-P03-07 · Règles de disponibilité (P1)** : nombre de mariages max par jour (défaut 1), tampons « la veille » et « le lendemain » optionnels, jours ouvrés à la vente (samedis par défaut, vendredis/dimanches optionnels), mois d'ouverture.
- **FNC-P03-08 · Blocages manuels (P0)** : congés, indisponibilités ; durée multi-jours ; raison privée.
- **FNC-P03-09 · Panneau de date (P0)** : clic sur une date → tiroir affichant le statut, le couple ou les leads concernés, la distance depuis le domicile, la météo prévue à J-7 (P3), les actions rapides (poser option, bloquer, créer une demande).
- **FNC-P03-10 · Indicateurs (P0)** : E01 à E05, E07, E08 en bandeau repliable.
- **FNC-P03-11 · Export iCal (P2)** : lien d'abonnement privé en lecture seule.
- **FNC-P03-12 · Impression (P2)** : vue « saison » en une page A3 paysage.

---

### PAGE 4 — `/dashboard/couples` : ANNUAIRE CRM

- **FNC-P04-01 · Tableau (P0)** : colonnes de la V3 (noms, date, lieu et département, formule, montant TTC, statut financier, dossier Drive, dernier échange) **plus** : statut du dossier (_En préparation · J-30 · Jour J · Post-production · Livré · Archivé_), prochaine action, complétude de fiche (H06), canal d'origine. Colonnes affichables/masquables, ordre mémorisé.
- **FNC-P04-02 · Tri multi-colonnes (P1)**, **filtres** (saison, statut dossier, statut financier, département, formule, canal) et **recherche** multi-critères (P0).
- **FNC-P04-03 · Regroupement (P2)** : par saison, par mois, par statut de dossier, avec sous-totaux HT.
- **FNC-P04-04 · Import Excel/CSV (P1)** : assistant FNC-T11, avec correspondance spécifique (colonnes françaises reconnues : « Prénom», « Date du mariage », « Montant », « Tel »).
- **FNC-P04-05 · Actions groupées (P1)** : envoyer le questionnaire de préparation, demander un avis, relancer les soldes, exporter, archiver.
- **FNC-P04-06 · Totaux de pied de tableau (P1)** : somme HT/TTC, nombre de dossiers, acomptes perçus, soldes dus pour la sélection courante.
- **FNC-P04-07 · Création directe d'un couple (P0)** : pour un dossier ne venant pas du pipeline (client existant, saisie d'historique), sans passer par un lead.
- **FNC-P04-08 · Archive (P1)** : les dossiers d'anciennes saisons restent consultables en lecture ; la désarchive est possible.

---

### PAGE 5 — `/dashboard/couples/[id]` : FICHE MARIAGE 360°

- **FNC-P05-01 · En-tête (P0)** : noms, téléphones et e-mails cliquables (`tel:`, `mailto:`) avec bouton « copier », compte à rebours **`J-128`**, adresse du lieu avec lien de navigation (Maps / Waze), statut du dossier, pastille financière, bouton d'actions (devis, contrat, facture, questionnaire, avis, archiver).
- **FNC-P05-02 · Onglets (P0)** : **Aperçu**, **Messages**, **Devis & Paiements**, **Jour J**, **Fichiers**, **Livraison & Avis**, **Historique**. L'onglet actif est dans l'URL.
- **FNC-P05-03 · Messages (P0)** : fil chronologique groupé par conversation, pièces jointes vers Drive en un clic, éditeur intégré (modèles, variables, assistance IA, envoi différé), **notes privées de terrain** (jamais visibles par le couple, distinctes visuellement).
- **FNC-P05-04 · Devis & Paiements (P0)** : devis actif (lignes, remises, TVA, PDF), **plan de règlement** (acompte, solde, échéances supplémentaires éventuelles) avec statut de chaque échéance, bouton « marquer comme payé » (date, moyen, référence), génération de **facture d'acompte** et de **facture de solde**, relance en un clic avec modèle.
- **FNC-P05-05 · Jour J (P0)** :
    - **Déroulé horaire** (préparatifs, cérémonie, vin d'honneur, photos de groupe, départ des mariés, soirée, première danse, coupure) avec lieux et heures.
    - **Lieux** (mairie, église, réception, hébergement) avec adresses, accès, contraintes de lumière, restrictions de photo.
    - **Contacts clés** (témoins, wedding planner, salle, traiteur, DJ, fleuriste) cliquables.
    - **Shot-list de familles** (groupes nommés, ordre, personnes à mobilité réduite, sensibilités familiales).
    - **Checklist matériel** et **checklist avant-Jour-J** (STA-F11).
    - **Fiche Jour J imprimable en 1 page (PDF)** et **mode hors-ligne** sur mobile (la fiche reste lisible sans réseau).
- **FNC-P05-06 · Fichiers (P0)** : documents Drive du couple par sous-dossier, aperçu, téléversement, renommage normalisé.
- **FNC-P05-07 · Livraison & Avis (P1)** : jalons de post-production (tri, retouche, album, galerie), date de livraison promise et réelle, lien de galerie, demande d'avis automatique N jours après livraison, note reçue.
- **FNC-P05-08 · Questionnaire de préparation (P1)** : lien public sécurisé (jeton) permettant au couple de remplir déroulé, contacts, familles ; les réponses alimentent directement l'onglet Jour J.
- **FNC-P05-09 · Suppression RGPD (P0)** : « Effacer ce dossier » avec récapitulatif de ce qui sera supprimé (données, messages, fichiers Drive liés si choisi) et conservation légale des seules pièces comptables (BIZ-L05).

---

### PAGE 6 — `/dashboard/emails` : BOÎTE TRIÉE

- **FNC-P06-01 · Onglets (P0)** : `Tous`, `À vérifier` (file de sécurité, §3.10), `Demandes`, `Conversations`, `Administratif & Prestataires`, `Publicités & Newsletters`, chacun avec compteur.
- **FNC-P06-02 · Liste (P0)** : expéditeur, objet, extrait, date relative, classe, **lien vers le couple ou lead** s'il existe, pièce jointe, pastille de confiance IA. Virtualisée (FNC-T17).
- **FNC-P06-03 · Recherche et filtres (P0)** : texte intégral, expéditeur, période, avec/sans pièce jointe, classe, confiance < seuil.
- **FNC-P06-04 · Visualiseur 580 px (P0)** : en-tête détaillé, **requalification en un clic** (4 classes), corps nettoyé (signatures et mentions légales repliées mais dépliables), fil de conversation complet, pièces jointes prévisualisables.
- **FNC-P06-05 · Apprentissage par correction (P1)** : après une requalification, proposer « Toujours classer les e-mails de cet expéditeur comme … » (règle persistante, éditable dans une liste de règles).
- **FNC-P06-06 · Actions (P0)** : **Rédiger une réponse assistée**, répondre, transférer, **Créer une fiche couple / un lead** (champs pré-remplis par extraction : noms, date, lieu, invités, budget, téléphone, canal), marquer non lu, archiver dans Gmail, rattacher à un dossier existant.
- **FNC-P06-07 · Envoi (P0)** : copie, copie cachée, signature automatique, **envoi différé** (heure libre ou « demain 09:00 »), annulation sous 10 s.
- **FNC-P06-08 · Liste des expéditeurs automatiques (P1)** : tableau des domaines et adresses blacklistés, ajout, retrait, motif ; domaines grand public (gmail.com, outlook.com…) **non blacklistables au niveau domaine**.
- **FNC-P06-09 · Pièces jointes (P1)** : enregistrement automatique dans `02_Pieces_Jointes_Emails` du dossier du couple lorsque l'expéditeur est identifié.
- **FNC-P06-10 · Désabonnement assisté (P3)** : pour les newsletters, proposer le désabonnement en un clic.

---

### PAGE 7 — `/dashboard/modeles` : MODÈLES DE RÉPONSE

- **FNC-P07-01 · Bibliothèque (P0)** : les 7 modèles de la V3 + 5 nouveaux : _Confirmation de réservation et prochaines étapes_, _Demande d'acompte_, _Rappel de solde J-30_, _Envoi du questionnaire de préparation_, _Demande d'avis post-livraison_. Catégories, recherche, favoris.
- **FNC-P07-02 · Variables dynamiques (P0)** : `{{prenoms_maries}}`, `{{date_mariage}}`, `{{lieu}}`, `{{formule}}`, `{{montant_ttc}}`, `{{acompte}}`, `{{solde}}`, `{{echeance_solde}}`, `{{lien_devis}}`, `{{lien_rdv}}`, `{{dates_alternatives}}` (calculées depuis l'agenda), `{{confreres}}` (liste de recommandations du profil), `{{delai_option}}`, `{{prenom_prestataire}}`, `{{signature}}`.
- **FNC-P07-03 · Éditeur (P0)** : texte riche minimal (gras, listes, lien), insertion de variable par menu ou frappe de `{{`, **aperçu en direct avec un vrai lead choisi**, détection de variable inconnue ou **manquante** (l'envoi est bloqué tant qu'une variable est vide).
- **FNC-P07-04 · Garde-fou des prix (P0)** : un modèle ne peut contenir un montant fixe en dur ; toute somme passe par une variable liée au catalogue ou au devis.
- **FNC-P07-05 · Versions (P1)** : historique des modifications, restauration.
- **FNC-P07-06 · Statistiques par modèle (P1)** : nombre d'envois, **taux de réponse du couple sous 7 jours** (avec n et IC95), pour identifier les modèles efficaces.
- **FNC-P07-07 · Variantes de ton (P2)** : chaque modèle existe en tutoiement et vouvoiement, choisis selon le persona du profil.
- **FNC-P07-08 · Langues (P2)** : FR par défaut, EN en option pour mariages internationaux.

Vous avez parfaitement raison : une liste de fonctionnalités textuelles ne
suffit pas pour construire une interface.

Pour qu'un développeur ou une IA comme Cline implémente le produit sans dériver,
il a besoin de l'architecture spatiale au millimètre : les wireframes, les
ratios de colonnes, les zones d'attention visuelle (eye-tracking), les
mécanismes de déclenchement des tiroirs L3, et les ruptures responsives pour
chacune des 14 pages.

Voici le module d'ingénierie ergonomique complet à insérer directement dans
votre fichier ERGONOMIE.md sous la section 4. ARCHITECTURE SPATIALE, WIREFRAMES
& ERGONOMIE DÉTAILLÉE PAGE PAR PAGE.

4. ARCHITECTURE SPATIALE, WIREFRAMES & ERGONOMIE DÉTAILLÉE PAGE PAR PAGE

4.0 LE SHELL GLOBAL (CANEVAS 100% PLEIN ÉCRAN)

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [◎ Aumatly]      [🔍 ⌘K Rechercher couple, devis, date...]      [● Sync Google Active]   [18 400 € Signés]   [Avatar]  │ ← Header L1 (56px)
├──────────────┬─────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ PILOTAGE     │                                                                                                         │
│  Accueil     │  ZONE DE TRAVAIL PRINCIPALE (L0 — 100% largeur fluide restante)                                         │
│  Demandes    │                                                                                                         │
│  Agenda      │  • Fond noir absolu #050505 avec micro-grille pointillée continue 8px × 8px                             │
│              │  • Padding intérieur : 24px (vertical) × 32px (horizontal)                                              │
│ RELATION     │  • Les tableaux et pipelines occupent 100% de la largeur sans bandes noires mortes                      │
│  Couples     │  • Défilement vertical fluide et indépendant (overflow-y: auto, scrollbar invisible 4px)                │
│  Boîte triée │                                                                                                         │
│  Modèles     │                                                                                                         │
│              │                                                                                                         │
│ PRODUCTION   │                                                                                                         │
│  Devis/Tarifs│                                                                                                         │
│  Contrats    │                                                                                                         │
│  Fichiers    │                                                                                                         │
│              │                                                                                                         │
│ BUSINESS     │                                                                                                         │
│  Rapports    │                                                                                                         │
│  Activité IA │                                                                                                         │
│              │                                                                                                         │
│ SYSTÈME      │                                                                                                         │
│  Connexions  │                                                                                                         │
│  Profil      │                                                                                                         │
└──────────────┴─────────────────────────────────────────────────────────────────────────────────────────────────────────┘
  Sidebar L1
   (250px)

Grille CSS & Comportement Responsive Universel

/* Layout Global Shell */
.app-shell {
  display: grid;
  grid-template-columns: 250px 1fr;
  grid-template-rows: 56px 1fr;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background-color: #050505;
}

/* Ruptures d'écran */
@media (max-width: 1024px) {
  .app-shell {
    grid-template-columns: 1fr;
    grid-template-rows: 56px 1fr 64px; /* Sidebar devient Bottom Bar mobile */
  }
  .sidebar { display: none; }
  .bottom-nav { display: flex; position: fixed; bottom: 0; left: 0; right: 0; height: 64px; z-index: 50; }
}

CLUSTER 1 : PILOTAGE

PAGE 1 : /dashboard — LE COCKPIT OPÉRATIONNEL

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ Lundi 26 octobre 2026                                                                                                  │
│ Bonjour fogon.gaming, 3 couples attendent une réponse.                   [🔍 ⌘K Rechercher]    [+ Nouvelle demande]     │
├─────────────────────────┬─────────────────────────┬─────────────────────────┬──────────────────────────────────────────┤
│ NOUVELLES DEMANDES      │ TEMPS DE RÉPONSE        │ TAUX DE SIGNATURE       │ CA SIGNÉ (SAISON 2026)                   │
│ 3                       │ 1 h 42                  │ 38 %                    │ 28 600 €                                 │
│ [● 2 reçues ce matin]   │ [↗ +22% vs N-1]         │ [Objectif: 35%]         │ [11 mariages · Objectif: 35 000 €]       │
│ [Halo Bleu nuit #438BFF]│ [Halo Violet #875BFF]   │ [Halo Rose #FF62B8]     │ [Halo Orange doré #FF9A48]               │
├─────────────────────────┴─────────────────────────┴─────────────────────────┴──────────────────────────────────────────┤
│ PIPELINE KANBAN INTERACTIF (Largeur 68%)                   │ CENTRE D'URGENCE & BROUILLON IA (Largeur 32%)             │
│ ┌──────────────┬──────────────┬──────────────┬───────────┐ │ ⚠️ Conflit Date : 14 Juin 2026 (2 demandes simultanées)   │
│ │ NOUVEAU (3)  │ RÉPONDU (2)  │ RDV FIXÉ (1) │ ...       │ │                                                          │
│ │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │           │ │ 🪄 BROUILLON IA PRÊT (Priorité n°1)                      │
│ │ │Julie & Th│ │ │Sarah & Léo│ │ │Camille & A│ │           │ │ Pour : Julie Martin & Thomas Dubois (14 juin 2026)       │
│ │ │14 juin 26│ │ │Relance J+3│ │ │Samedi 18h │ │           │ │ ┌──────────────────────────────────────────────────────┐ │
│ │ │2 800 €   │ │ │3 200 €   │ │ │2 400 €   │ │           │ │ │« Bonjour Julie et Thomas,                             │ │
│ │ └──────────┘ │ └──────────┘ │ └──────────┘ │           │ │ │  Merci pour votre message ! Je suis disponible pour   │ │
│ └──────────────┴──────────────┴──────────────┴───────────┘ │ │  votre mariage le 14 juin au Domaine des Oliviers... » │ │
│                                                            │ │ └──────────────────────────────────────────────────────┘ │
│                                                            │ │ [✉️ Relire & Envoyer]   [🪄 Modifier]   [✕ Ignorer]    │
├────────────────────────────────────────────────────────────┴──────────────────────────────────────────────────────────┤
│ PROJETS RÉCENTS (Zone basse — Les 4 TactileFolders physiques avec reflets et feuilles en relief)                       │
│ ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐                 │
│ │ [Dossier Physique]   │  │ [Dossier Physique]   │  │ [Dossier Physique]   │  │ [Dossier Sombre dk]  │                 │
│ │ Julie & Thomas       │  │ Sarah & Léo          │  │ Camille & Alexandre  │  │ Archives Saison 2025 │                 │
│ │ 14 juin 2026 · 2800 €│  │ 22 août 2026 · 3200 €│  │ 05 sept 2026 · 2400 € │  │ 18 mariages clôturés │                 │
│ └──────────────────────┘  └──────────────────────┘  └──────────────────────┘  └──────────────────────┘                 │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

1. Structure Spatiale & Hiérarchie Visuelle

  - Zone A (En-tête contextuel — 72px) : Date dynamique en français
    (text-muted, 13px), Salutation H1 (text-white, 24px, font-weight 600),
    actions alignées à droite.
  - Zone B (Grille des 4 KPIs L1 — 110px) : 4 cartes égales
    (grid-template-columns: repeat(4, 1fr); gap: 16px;). Fond #111113, bordure
    #1f1f23, halo diffus en arrière-plan (opacity: 0.12, filter: blur(35px)).
    Chiffres tabulaires (28px bold).
  - Zone C (Grille Opérationnelle 68% / 32% — min-height: 420px) :
      - Gauche (68%) : Pipeline Kanban compact à défilement horizontal fluide. 6
        colonnes de 160px minimum.
      - Droite (32%) : Tour d'action. Encart d'alerte orange ambré (#f59e0b15,
        bordure #f59e0b40) + Encart brouillon IA avec fond dégradé violet feutré
        (#875bff10, bordure #875bff35).
  - Zone D (Zone Projets Récents — 180px) : Grille des 4 dossiers TactileFolder
    physiques alignés en bas.

2. Ergonomie & Parcours Visuel (Eye-Tracking)

3.  L'œil se pose d'abord sur l'action urgente : l'encart « Brouillon IA prêt »
    en haut à droite.
4.  L'œil glisse vers la gauche pour vérifier les 4 KPIs de santé (Nouvelles
    demandes et CA signé).
5.  L'œil descend sur le Pipeline Kanban pour visualiser le flux des couples en
    cours.
6.  L'œil accède aux dossiers récents en bas pour reprendre un projet client en
    cours d'édition.

7. Comportements Interactifs Détaillés

  - Glisser-déposer Kanban : Glisser une carte de Nouveau vers RDV fixé ouvre
    automatiquement une mini-popover pour caler la date/heure du rendez-vous et
    génère l'événement Google Calendar.
  - Édition du Brouillon IA : Le clic sur [ Modifier ] transforme le cartouche
    de texte en zone de saisie active avec focus violet. Les variables
    dynamiques ({{date}}, {{lieu}}) apparaissent surlignées en bleu clair.
  - Clic sur un TactileFolder : Navigation instantanée vers
    /dashboard/couples/[id] avec transition fluide de continuité spatiale
    (180ms).

PAGE 2 : /dashboard/demandes — LE PIPELINE CRM PLEINE LARGEUR

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ DEMANDES DE MARIAGE                                                  [☷ Kanban]  [☰ Liste]    [+ Saisir une demande]   │
│ [Saison 2026 ▼]  [Tous les canaux ▼]  [Filtre budget ▼]  [🔍 Filtrer par nom, commune, téléphone...]                  │
├──────────────┬──────────────┬──────────────┬──────────────┬──────────────┬─────────────────────────────────────────────┤
│ NOUVEAU (3)  │ RÉPONDU (2)  │ RDV FIXÉ (1) │ DEVIS ÉMIS(2)│ SIGNÉ (4)    │ PERDU / DÉCLINÉ (0)                         │
│ Σ 8 400 €    │ Σ 5 600 €    │ Σ 2 400 €    │ Σ 6 200 €    │ Σ 11 200 €   │ Σ 0 €                                       │
├──────────────┼──────────────┼──────────────┼──────────────┼──────────────┼─────────────────────────────────────────────┤
│ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │ ┌──────────┐ │                                             │
│ │Julie & Th│ │ │Sarah & Lé│ │ │Camille & │ │ │Inès & Mal│ │ │Emma & Rob│ │ [Zone de dépôt vide]                        │
│ │14 juin 26│ │ │03 mai 26 │ │ │15 oct 26 │ │ │20 juil 26│ │ │06 juin 26│ │ Glissez un lead ici                        │
│ │Domaine O.│ │ │Château L.│ │ │Mairie (75│ │ │2 400 €   │ │ │3 100 €   │ │ pour le marquer perdu                     │
│ │2 800 €   │ │ │3 200 €   │ │ │2 400 €   │ │ │Devis vu👁│ │ │Acompte OK│ │                                             │
│ │[Mariages]│ │ │[Insta]   │ │ │[Direct]  │ │ │[Mariages]│ │ │[Site Web]│ │                                             │
│ │🔥 Score 92│ │ │🔥 Score 74│ │ │🔥 Score 85│ │ │🔥 Score 88│ │ │✓ Verrou  │ │                                             │
│ └──────────┘ │ └──────────┘ │ └──────────┘ │ └──────────┘ │ └──────────┘ │                                             │
└──────────────┴──────────────┴──────────────┴──────────────┴──────────────┴─────────────────────────────────────────────┘

1. Structure Spatiale

  - En-tête de commandes (64px) : Titre H1, sélecteur de vue segmenté L2 (Kanban
    / Liste), barre de filtres déroulants (Saison, Canal, Budget), champ de
    recherche instantané à tolérance de fautes.
  - Corps Kanban (100% largeur, hauteur: calc(100vh - 180px)) : 6 colonnes
    étanches (min-width: 220px; flex: 1;). Fond des colonnes #0c0c0e, bordure
    fine #1c1c20. En-têtes de colonnes avec compteur et sous-total financier
    pondéré.
  - Tiroir Latéral L3 (TactileSheet — 580px) : Se déploie depuis la droite au
    clic sur n'importe quelle carte sans quitter la page.

2. Ergonomie du Tiroir Latéral L3 (Le Dossier Express)

┌────────────────────────────────────────────────────────┐
│ TIROIR PROSPECT : Julie Martin & Thomas Dubois   [✕]   │
│ Statut : [ Nouveau ▼ ]     Date : 14 Juin 2026 (J-231) │
├────────────────────────────────────────────────────────┤
│ COORDONNÉES ÉDITABLES INLINE                           │
│ • Tél. : 06 12 34 56 78 [📞 Appeler] [💬 SMS]          │
│ • E-mail : julie.martin@gmail.com [✉️ Répondre]        │
│ • Lieu : Domaine des Oliviers, Aix-en-Provence (13)    │
│ • Budget estimé : 2 800 € · Invités : 120 pers.        │
├────────────────────────────────────────────────────────┤
│ HISTORIQUE DU FIL & DERNIER MESSAGE REÇU               │
│ ┌────────────────────────────────────────────────────┐ │
│ │ 26 oct. à 08h14 via Mariages.net :                 │ │
│ │ « Bonjour, nous recherchons notre photographe pour │ │
│ │ notre mariage le 14 juin. Vos photos nous ont      │ │
│ │ beaucoup touchés... Seriez-vous disponible ? »     │ │
│ └────────────────────────────────────────────────────┘ │
├────────────────────────────────────────────────────────┤
│ ACTIONS RAPIDES TACTILES                               │
│ [ ✉️ Rédiger une réponse avec l'IA ]                   │
│ [ 📄 Générer un devis officiel (2 800 €) ]             │
│ [ 📅 Poser une option sur le samedi 14 juin ]          │
│ [ 🚫 Marquer comme Perdu (sélectionner motif...) ]     │
└────────────────────────────────────────────────────────┘

3. Comportements Clavier & Raccourcis

  - J / K : Sélectionner la carte suivante / précédente dans la colonne active.
  - H / L : Déplacer la carte sélectionnée vers la colonne de gauche / droite.
  - Entrée : Ouvrir le tiroir latéral du prospect sélectionné.
  - Espace : Ouvrir l'éditeur de réponse rapide.
  - Échap : Fermer le tiroir latéral.

PAGE 3 : /dashboard/agenda — LE CALENDRIER DE SAISON & CONFLITS

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ AGENDA DE SAISON · OCTOBRE 2026                               [< Mois précédent] [Aujourd'hui] [Mois suivant >]        │
│ ● Synchronisé avec Google Agenda (fogon.gaming@gmail.com)     [Vue Mois] [Vue 52 Samedis de Saison]                    │
├──────────────────┬──────────────────┬──────────────────┬──────────────────┬──────────────────┬─────────────────────────┤
│ SAMEDIS RÉSERVÉS │ OPTIONS ACTIVES  │ DATES CONCURRENCÉ│ OBJECTIF SAISON  │ PRESSION (SSI)   │ FENÊTRE CRITIQUE        │
│ 14 / 22 Samedis  │ 3 Options (J+7)  │ 2 Samedis alertes│ 28 600 / 35 000 €│ 77 % (Saturé)    │ Juin-Juillet : 100% plein│
├──────────────────┴──────────────────┴──────────────────┴──────────────────┴──────────────────┴─────────────────────────┤
│ LUNDI            MARDI            MERCREDI         JEUDI            VENDREDI         SAMEDI (Mise en exergue L1)DIMANCHE│
├────────────────┬────────────────┬────────────────┬────────────────┬────────────────┬────────────────┬──────────────────┤
│ 28             │ 29             │ 30             │ 01             │ 02             │ 03             │ 04               │
│                │                │                │                │                │ [Libre]        │                  │
├────────────────┼────────────────┼────────────────┼────────────────┼────────────────┼────────────────┼──────────────────┤
│ 05             │ 06             │ 07             │ 08             │ 09             │ 10             │ 11               │
│                │                │                │                │                │ 🟩 MARIAGE SIGNÉ│                  │
│                │                │                │                │                │ Sophie & Marc  │                  │
│                │                │                │                │                │ Chât. de La Tour│                  │
├────────────────┼────────────────┼────────────────┼────────────────┼────────────────┼────────────────┼──────────────────┤
│ 12             │ 13             │ 14             │ 15             │ 16             │ 17             │ 18               │
│                │                │                │                │                │ ⚠️ CONFLIT CRIT│                  │
│                │                │                │                │                │ 🟨 Julie & Tho │                  │
│                │                │                │                │                │ 🟦 Marie & Nico│                  │
└────────────────┴────────────────┴────────────────┴────────────────┴────────────────┴────────────────┴──────────────────┘

1. Structure Spatiale & Grille de Saison

  - En-tête de métriques calendaires (80px) : 6 micro-cartes L1 alignées
    montrant le taux de remplissage des samedis, les options en cours, les dates
    en conflit et l'indice SSI (§2).
  - Grille calendaire (100% largeur) : 7 colonnes égales. Les colonnes Samedi et
    Dimanche possèdent un fond contrasté L1 (#0f0f13) pour attirer l'œil
    instantanément sur les jours de prestation.
  - Panneau d'Arbitrage de Conflit (Popover L3 ancrée au clic sur une date en
    alerte) :
      - Présente les deux couples face à face : Budget, Canal, Ancienneté de la
        demande, Délai de réponse.
      - Bouton tactile : [ Confirmer Julie & Thomas ] (verrouille la date et
        bascule automatiquement Marie & Nicolas sur le modèle de proposition du
        vendredi ou recommandation de confrères).

CLUSTER 2 : RELATION COUPLE

PAGE 4 : /dashboard/couples — L'ANNUAIRE CRM MARIAGES 360°

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ANNUAIRE DES MARIAGES                                                [🔍 Rechercher mariés, lieu...]  [+ Nouveau couple│
│ [Saison 2026 ▼]  [Statut : Tous ▼]  [Région : Toutes ▼]              [📄 Importer fichier Excel / CSV] [📥 Exporter CSV │
├────────────────────────┬──────────────┬─────────────────────────┬───────────────┬────────────┬─────────────┬───────────┤
│ COUPLE & CONTACT       │ DATE MARIAGE │ LIEU & DÉPARTEMENT      │ FORMULE       │ TOTAL TTC  │ FINANCES    │ DRIVE     │
├────────────────────────┼──────────────┼─────────────────────────┼───────────────┼────────────┼─────────────┼───────────┤
│ Julie Martin & Thomas D│ 14 Juin 2026 │ Domaine des Oliviers    │ Journée Compl.│ 2 800,00 € │ 🟩 Acompte  │ [📁 Ouvrir│
│ 06 12 34 56 78         │ (Dans 4 mois)│ Aix-en-Provence (13)    │ + Option Drone│            │    30% Reçu │  Dossier] │
├────────────────────────┼──────────────┼─────────────────────────┼───────────────┼────────────┼─────────────┼───────────┤
│ Sarah Bellini & Léo V. │ 22 Août 2026 │ Château de La Tour      │ Formule Écrin │ 3 200,00 € │ 🟨 Contrat  │ [📁 Ouvrir│
│ 06 98 76 54 32         │ (Dans 6 mois)│ Chantilly (60)          │ + Album Luxe  │            │  En attente │  Dossier] │
├────────────────────────┼──────────────┼─────────────────────────┼───────────────┼────────────┼─────────────┼───────────┤
│ Emma Richard & Robin M.│ 05 Sept 2026 │ Manoir de Kerilis       │ Formule 8h    │ 2 100,00 € │ 🟥 Solde à  │ [📁 Ouvrir│
│ 07 11 22 33 44         │ (Dans 7 mois)│ Quimper (29)            │               │            │   J-15 Dû   │  Dossier] │
├────────────────────────┴──────────────┴─────────────────────────┴───────────────┴────────────┴─────────────┴───────────┤
│ TOTAL SÉLECTION : 11 Mariages signés                          CA Total : 28 600,00 € HT    Acomptes encaissés : 8 580 €│
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

1. Structure du Tableau CRM

  - Lignes de données L2 (height: 64px) : Alternance feutrée, bordure inférieure
    #1a1a1f.
  - Actions inline : Le survol d'une ligne fait apparaître à droite les
    raccourcis tactiles : [ 📞 Appeler ], [ ✉️ E-mail ], [ 📄 Devis PDF ], [ ⋯
    Actions ].
  - Clic sur la ligne : Ouvre directement la page maîtresse
    /dashboard/couples/[id].

PAGE 5 : /dashboard/couples/[id] — LA FICHE MARIAGE 360° UNIQUE

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [← Retour aux couples]                                                    Compte à rebours : ⏳ J-231 jours avant Jour │
│ JULIE MARTIN & THOMAS DUBOIS                                              Statut : [ 🟩 Contrat Signé / Confirmé ▼ ]   │
│ 📞 Julie : 06 12 34 56 78   📞 Thomas : 06 87 65 43 21   ✉️ couple@julie-thomas.fr    [📍 Voir sur Google Maps]        │
├────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ ONGLET ACTIF : [ 👁️ Vue 360° ]  [ 💬 Messages (8) ]  [ 📄 Devis & Factures ]  [ 📋 Fiche Jour J ]  [ 📁 Fichiers Drive ]│
├────────────────────────────────────────────────────────────┬───────────────────────────────────────────────────────────┤
│ COLONNE GAUCHE (60%) : TIMELINE & ÉCHANGES RÉCENTS         │ COLONNE DROITE (40%) : GESTION COMMERCIALE & FICHIERS     │
│ ┌────────────────────────────────────────────────────────┐ │ ┌───────────────────────────────────────────────────────┐ │
│ │ 24 oct. à 16:30 — Devis n° DEV-2026-018 validé         │ │ │ PLAN DE FINANCEMENT                                   │ │
│ │ Le contrat signé en ligne a été archivé dans Drive.    │ │ │ Montant Total TTC : 2 800,00 €                        │ │
│ ├────────────────────────────────────────────────────────┤ │ │ • Acompte 30% : 840,00 € [🟩 Encaissé le 12/01/26]    │ │
│ │ 22 oct. à 10:15 — E-mail envoyé (Brouillon IA validé)  │ │ │ • Solde 70%   : 1 960,00 € [Exigible le 30/05/26]     │ │
│ │ « Bonjour Julie et Thomas, voici les disponibilités...»│ │ │                                                       │ │
│ ├────────────────────────────────────────────────────────┤ │ │ [ 📄 Télécharger Devis PDF ]  [ 📄 Facture Acompte ]  │ │
│ │ ┌────────────────────────────────────────────────────┐ │ │ └───────────────────────────────────────────────────────┘ │
│ │ │ ÉDITEUR DE MESSAGE RAPIDE                          │ │ │ ┌───────────────────────────────────────────────────────┐ │
│ │ │ [Modèles ▼]   [Insérer variable ▼]   [🪄 IA Assist]│ │ │ │ FICHIERS GOOGLE DRIVE ASSOCIÉS                        │ │
│ │ │ Écrire un e-mail à Julie & Thomas...               │ │ │ │ • 01_Contrat_Signe_Julie_Thomas.pdf                   │ │
│ │ │                                                    │ │ │ │ • 02_Moodboard_Inspiration_Fleurs.pdf                 │ │
│ │ │ [ ✉️ Envoyer via Gmail ]       [ 📎 Joindre fichier]│ │ │ │ • 03_Planning_Deroule_Jour_J.xlsx                    │ │
│ │ └────────────────────────────────────────────────────┘ │ │ │ [ 📤 Déposer un document ]   [ 📁 Ouvrir dans Drive ] │ │
│ └────────────────────────────────────────────────────────┘ │ └───────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

1. Ergonomie des Onglets

  - Onglet Fiche Jour J (Le mode terrain du photographe) :
      - Déroulé horaire complet (Préparatifs mariée 10h, Cérémonie laïque 14h30,
        Vin d'honneur 17h, Entrée salle 20h, Première danse 22h).
      - Liste des contacts d'urgence du Jour J (Témoin 1, Témoin 2, Maman de la
        mariée, Traiteur, DJ).
      - Bouton d'export : [ 📥 Télécharger Fiche Jour J (1 page PDF imprimable)
        ].

PAGE 6 : /dashboard/emails — LA BOÎTE TRIÉE & VISUALISEUR TACTILE

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ BOÎTE DE RÉCEPTION TRIÉE                                             [🔍 Rechercher dans les 204 e-mails...]           │
│ ● Synchronisation Gmail active (dernière relève il y a 42s)          [🔄 Forcer la synchronisation]                    │
├────────────────────┬────────────────────┬────────────────────┬─────────────────────────┬───────────────────────────────┤
│ TOUS (204)         │ DEMANDES MARIAGE(21│ CONVERSATIONS (34) │ ADMINISTRATIF (44)      │ PUBLICITÉS / SPAM (105)       │
├────────────────────┴────────────────────┴────────────────────┴─────────────────────────┴───────────────────────────────┤
│ EXPÉDITEUR              │ OBJET DU MESSAGE                     │ CATÉGORIE ACTUELLE      │ REÇU LE       │ ACTIONS RAPID │
├─────────────────────────┼──────────────────────────────────────┼─────────────────────────┼───────────────┼───────────────┤
│ contact@mariages.net    │ Nouvelle demande : Julie & Thomas    │ [ Demande de mariage ]  │ Aujourd'hui 08h│ [👁️ Lire] [🪄│
├─────────────────────────┼──────────────────────────────────────┼─────────────────────────┼───────────────┼───────────────┤
│ Domaine des Oliviers    │ Confirmation accès parking prestatair│ [ Administratif ]       │ Hier 17h40    │ [👁️ Lire] [📁│
├─────────────────────────┼──────────────────────────────────────┼─────────────────────────┼───────────────┼───────────────┤
│ no-reply@supabase.com   │ Your project invoice is available    │ [ Administratif / Syst ]│ 24 oct. 14h10 │ [👁️ Lire] [🗑️│
└─────────────────────────┴──────────────────────────────────────┴─────────────────────────┴───────────────┴───────────────┘

1. Ergonomie du Tiroir de Lecture L3 (Clic sur un e-mail)

  - Le clic sur n'importe quelle ligne ouvre instantanément un volet latéral
    de 580px :
      - Barre d'action supérieure : Sélecteur de requalification immédiat.
        L'utilisateur peut corriger l'IA en 1 clic :
        [ Demande de mariage ] [ Conversation ] [ Administratif ] [ Publicité ].
      - Si l'e-mail était un faux positif (ex: un e-mail de test), cliquer sur
        Administratif retire immédiatement le contact du CRM.
      - Si l'e-mail est une vraie demande non détectée, cliquer sur Demande de
        mariage extrait automatiquement les prénoms et crée le lead dans le
        Kanban.
      - Corps du message nettoyé : La citation des anciens messages ("Le 12 oct.
        à 14h, untel a écrit...") est masquée derrière un accordéon discret.

PAGE 7 : /dashboard/modeles — L'USINE À MODÈLES DE RÉPONSE

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ BIBLIOTHÈQUE DE MODÈLES                                              [+ Nouveau modèle]   [🔍 Rechercher un modèle...] │
├────────────────────────────────────────────────────────────┬───────────────────────────────────────────────────────────┤
│ VOS MODÈLES PRÉ-CONFIGURÉS (Largeur 35%)                   │ ÉDITEUR AVEC VARIABLES DYNAMIQUES (Largeur 65%)           │
│ ┌────────────────────────────────────────────────────────┐ │ Titre : Accusé de réception chaleureux & Brochure         │
│ │ ⭐ Accusé réception + Plaquette tarifaire               │ │ Objet e-mail : Votre mariage le {{date_mariage}} · {{prenom│
│ │   Envoyé 28 fois · Taux de réponse 64%                 │ │ ┌───────────────────────────────────────────────────────┐ │
│ ├────────────────────────────────────────────────────────┤ │ │Bonjour {{prenom_mariee}} et {{prenom_marie}},         │ │
│ │ 📅 Date indisponible (Proposition alternatives)        │ │ │                                                       │ │
│ │   Envoyé 12 fois · Taux conversion 18%                 │ │ │C'est avec grand plaisir que je découvre votre message │ │
│ ├────────────────────────────────────────────────────────┤ │ │pour votre mariage au {{lieu_reception}} le            │ │
│ │ 🤝 Date indisponible (Recommandation confrères)        │ │ │{{date_mariage}} !                                     │ │
│ │   Envoyé 9 fois · Taux remerciements 85%               │ │ │                                                       │ │
│ ├────────────────────────────────────────────────────────┤ │ │Je suis très heureux de vous confirmer ma              │ │
│ │ ⏰ Relance devis sans réponse à J+3                    │ │ │disponibilité pour cette date. Vous trouverez ma       │ │
│ │   Envoyé 15 fois · Taux réveil 42%                     │ │ │brochure tarifaire détaillée en pièce jointe...        │ │
│ └────────────────────────────────────────────────────────┘ │ └───────────────────────────────────────────────────────┘ │
│                                                            │ Variables : [{{prenoms}}] [{{date}}] [{{lieu}}] [{{tarifs}}]│
└────────────────────────────────────────────────────────────┴───────────────────────────────────────────────────────────┘

CLUSTER 3 : PRODUCTION & LOGISTIQUE

PAGE 8 : /dashboard/tarifs — CATALOGUE & DEVIS EXPRESS

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ CATALOGUE DES PRESTATIONS & FORFAITS                                 [+ Ajouter un forfait]  [+ Ajouter une option]    │
├────────────────────────────────────────────────────────────┬───────────────────────────────────────────────────────────┤
│ VOS FORMULES OFFICIELLES (Largeur 55%)                     │ CRÉATEUR DE DEVIS EXPRESS EN 1 CLIC (Largeur 45%)         │
│ ┌────────────────────────────────────────────────────────┐ │ Couple destinataire : [ Julie & Thomas (14 juin 2026) ▼ ] │
│ │ FORMULE PRESTIGE · JOURNÉE COMPLÈTE                    │ ├─────────────────────────────────────────────────────────┤
│ │ Préparatifs jusqu'à 02h du matin · 500 photos HD       │ │ Prestations sélectionnées :                             │
│ │ Tarif : 2 800,00 € TTC (TVA 20% incluse : 466,67 €)    │ │ [x] Formule Prestige (Journée complète) ..... 2 800,00 €│
│ │ [Modifier] [Dupliquer]                                 │ │ [x] Option Prise de vue Drone homologué ....... 350,00 €│
│ ├────────────────────────────────────────────────────────┤ │ [ ] Option Album Luxe 30×30 cm ................ 450,00 €│
│ │ FORMULE ÉCRIN · 8 HEURES DE PRÉSENCE                   │ ├─────────────────────────────────────────────────────────┤
│ │ Cérémonie au Vin d'honneur · Galerie web sécurisée 1 an│ │ SOUS-TOTAL H.T. :                          2 625,00 €   │
│ │ Tarif : 2 100,00 € TTC                                 │ │ T.V.A. (20 %)   :                            525,00 €   │
│ ├────────────────────────────────────────────────────────┤ │ TOTAL T.T.C.    :                          3 150,00 €   │
│ │ OPTIONS À LA CARTE                                     │ │ • Acompte 30% exigible à la signature :    945,00 €   │
│ │ • Prise de vue Drone homologué : 350,00 € TTC          │ │ • Solde 70% exigible à J-15 (30 mai 2026) :2 205,00 €   │
│ │ • Séance Engagement avant mariage : 400,00 € TTC       │ ├─────────────────────────────────────────────────────────┤
│ │ • Album Luxe 30×30 cm cuir : 450,00 € TTC              │ │ [ 👁️ Prévisualiser Devis PDF ]   [ 📥 Télécharger PDF ]  │
│ └────────────────────────────────────────────────────────┘ │ │ [ ✉️ Joindre au brouillon d'e-mail et envoyer ]        │
└────────────────────────────────────────────────────────────┴───────────────────────────────────────────────────────────┘

1. Règle d'Intégrité Commerciale Absolue

  - L'IA n'a JAMAIS le droit d'inventer un tarif dans les e-mails. Tout devis
    émis doit être une combinaison mathématique exacte des forfaits et options
    de cette page.

PAGE 9 : /dashboard/contrats — TRÉSORERIE & SUIVI DES PAIEMENTS

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ TRÉSORERIE & CONTRATS DE SAISON                                      [📥 Exporter rapport comptable pour expert (Excel)│
├─────────────────────────┬─────────────────────────┬─────────────────────────┬──────────────────────────────────────────┤
│ CA TOTAL CONTRACTUALISÉ │ ACOMPTES 30% ENCAISSÉS  │ TRÉSORERIE RESTANTE     │ ÉCHÉANCES CRITIQUES CE MOIS-CI           │
│ 28 600,00 €             │ 8 580,00 €              │ 20 020,00 €             │ 3 920,00 € (2 soldes à J-15)             │
│ [11 contrats signés]    │ [100% à jour]           │ [À percevoir d'ici oct.]│ [1 solde en retard de 4 jours]           │
├─────────────────────────┴─────────────────────────┴─────────────────────────┴──────────────────────────────────────────┤
│ TABLEAU DE TRÉSORERIE ET ÉCHÉANCES DE RÈGLEMENT                                                                        │
├────────────────────────┬─────────────┬────────────┬─────────────┬──────────────┬──────────────┬──────────────┬─────────────┤
│ COUPLE                 │ DATE MARIAGE│ MONTANT TTC│ ACOMPTE 30% │ DATE ACOMPTE │ SOLDE 70%    │ ÉCHÉANCE J-15│ STATUT      │
├────────────────────────┼─────────────┼────────────┼─────────────┼──────────────┼──────────────┼──────────────┼─────────────┤
│ Julie & Thomas         │ 14 Juin 2026│ 2 800,00 € │ 840,00 €    │ 12 Janv 2026 │ 1 960,00 €   │ 30 Mai 2026  │ 🟩 En règle │
├────────────────────────┼─────────────┼────────────┼─────────────┼──────────────┼──────────────┼──────────────┼─────────────┤
│ Sarah & Léo            │ 22 Août 2026│ 3 200,00 € │ 960,00 €    │ 04 Fév 2026  │ 2 240,00 €   │ 07 Août 2026 │ 🟩 En règle │
├────────────────────────┼─────────────┼────────────┼─────────────┼──────────────┼──────────────┼──────────────┼─────────────┤
│ Camille & Alexandre    │ 02 Mai 2026 │ 2 400,00 € │ 720,00 €    │ 15 Nov 2025  │ 1 680,00 €   │ 17 Avr 2026  │ 🟥 En retard│
│                        │             │            │             │              │              │ (J-15 dépass)│ [🔔 Relance]│
└────────────────────────┴─────────────┴────────────┴─────────────┴──────────────┴──────────────┴──────────────┴─────────────┘

PAGE 10 : /dashboard/fichiers — EXPLORATEUR GOOGLE DRIVE TACTILE

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ESPACE FICHIERS & DOSSIERS DRIVE                                     [+ Créer un dossier]  [🔄 Forcer l'actualisation] │
│ ● Dossier Racine : Google Drive / Aumatly_Mariages / 2026            [Vue Pochettes Tactiles] [Vue Liste Détaillée]    │
├────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ GRILLE DES POCHETTES SKEUOMORPHIQUES TACTILES (Composant TactileFolder conforme à index.html)                          │
│ ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐  ┌──────────────────────┐                 │
│ │ [Feuilles -1°/+0.8°] │  │ [Feuilles -1°/+0.8°] │  │ [Feuilles -1°/+0.8°] │  │ [Feuilles sombres]   │                 │
│ │ [Biseau blanc inset] │  │ [Biseau blanc inset] │  │ [Biseau blanc inset] │  │ [Biseau graphite]    │                 │
│ │ [Art: Bleu / Nacre]  │  │ [Art: Rose poudré]   │  │ [Art: Lavande]       │  │ [Art: Émeraude foncé]│                 │
│ │                      │  │                      │  │                      │  │                      │                 │
│ │ Julie & Thomas       │  │ Sarah & Léo          │  │ Camille & Alexandre  │  │ Modèles & Contrats   │                 │
│ │ 14 juin 2026         │  │ 22 août 2026         │  │ 05 sept 2026         │  │ Pièces administratives│                 │
│ │ 6 documents Drive    │  │ 4 documents Drive    │  │ 8 documents Drive    │  │ 14 modèles PDF       │                 │
│ │ [Pastille vitrée : +]│  │ [Pastille vitrée : +]│  │ [Pastille vitrée : +]│  │ [Pastille vitrée : +]│                 │
│ └──────────────────────┘  └──────────────────────┘  └──────────────────────┘  └──────────────────────┘                 │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

1. Ergonomie de la Modale de Dossier (TactileDialog — 100% Opaque)

  - Le clic sur n'importe quel dossier ouvre une fenêtre modale centrée :
      - Fond #121214 100 % opaque (aucun texte d'arrière-plan ne transparaît).
      - Arborescence interne visible :
          - 📁 01_Devis_et_Contrats
          - 📁 02_Pieces_Jointes_Emails (alimenté automatiquement par la
            réception des mails des mariés).
          - 📁 03_Livrables_Photos.
      - Actions immédiates sur chaque fichier : [ 👁️ Visualiser ], [ 📥
        Télécharger ], [ 🔗 Partager au couple ].
      - Zone de glisser-déposer pour téléverser un fichier directement dans le
        Google Drive sans ouvrir l'application Google.

CLUSTER 4 : BUSINESS & ANALYTICS

PAGE 11 : /dashboard/rapports — BUSINESS INTELLIGENCE & CONVERSION

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ANALYSE COMMERCIALE & STATISTIQUES                                   [Saison 2026 ▼]  [Comparaison vs N-1 cochée]       │
├────────────────────────────────────────────────────────────┬───────────────────────────────────────────────────────────┤
│ ENTONNOIR DE CONVERSION DES DEMANDES (Largeur 55%)         │ SOURCES D'ACQUISITION & RENTABILITÉ (Largeur 45%)         │
│ ┌────────────────────────────────────────────────────────┐ │ ┌───────────────────────────────────────────────────────┐ │
│ │ 1. DEMANDES BRUTES REÇUES ........... 48 leads (100 %) │ │ │ CANAL             | LEADS | SIGNÉS | TAUX  | CA APPORTÉ  │ │
│ │    ↓ Taux de qualification : 79 %                      │ │ │ Mariages.net      |  24   |   6    |  25 % |  16 800 €   │ │
│ │ 2. DEMANDES QUALIFIÉES DISPONIBLES .. 38 leads ( 79 %) │ │ │ Instagram         |  12   |   3    |  25 % |   8 400 €   │ │
│ │    ↓ Taux de prise de contact : 100 %                  │ │ │ Bouche-à-oreille  |   8   |   2    |  25 % |   5 600 €   │ │
│ │ 3. DEVIS OFFICIELS TRANSMIS ......... 22 devis ( 46 %) │ │ │ Site Web Direct   |   4   |   0    |   0 % |       0 €   │ │
│ │    ↓ Taux de concrétisation : 50 %                     │ │ └───────────────────────────────────────────────────────┘ │
│ │ 4. CONTRATS SIGNÉS ET ENCAISSÉS ..... 11 mariages (23%)│ │ Coût d'abonnement Mariages.net : 1 200 € / an             │ │
│ └────────────────────────────────────────────────────────┘ │ R.O.I. Mariages.net : 1 300 % (14 € gagnés pour 1 € dépensé│
├────────────────────────────────────────────────────────────┴───────────────────────────────────────────────────────────┤
│ CA PRÉVISIONNEL PONDÉRÉ : 32 400 €                         Objectif Saison : 35 000 € (Avancement : 92 % de la cible)   │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

PAGE 12 : /dashboard/activite — LE JOURNAL D'AUDIT DE L'IA

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ JOURNAL DE BORD DE L'INTELLIGENCE ARTIFICIELLE                       [Filtrer par type d'action ▼]  [Tout exporter]    │
│ Transparence totale : chaque décision prise par le moteur d'écoute est tracée ici avec son score de confiance.         │
├───────────────┬───────────────────┬────────────────────────────────────────────────────────┬─────────────┬─────────────┤
│ HORODATAGE    │ TYPE D'ACTION     │ DÉTAILS DE L'OPÉRATION EFFECTUÉE                       │ CONFIANCE   │ STATUT      │
├───────────────┼───────────────────┼────────────────────────────────────────────────────────┼─────────────┼─────────────┤
│ 26 oct. 08:14 │ TRI_DEMANDE_LEAD  │ E-mail Mariages.net analysé : Détection du mariage     │ 98 %        │ [✓ Validé]  │
│               │                   │ Julie Martin & Thomas Dubois le 14/06/2026. Lead créé. │             │             │
├───────────────┼───────────────────┼────────────────────────────────────────────────────────┼─────────────┼─────────────┤
│ 26 oct. 08:15 │ DRAFT_ASSISTANT   │ Brouillon de réponse rédigé pour Julie & Thomas        │ 95 %        │ [Prêt dans  │
│               │                   │ (Formule Prestige mentionnée, ton chaleureux tutoyé).  │             │  Cockpit]   │
├───────────────┼───────────────────┼────────────────────────────────────────────────────────┼─────────────┼─────────────┤
│ 25 oct. 14:10 │ EXCLUSION_SYSTEM  │ E-mail de no-reply@supabase.com identifié dans la      │ 100 %       │ [Archivé en │
│               │                   │ Blacklist des domaines techniques. Aucune action CRM. │             │  Admin]     │
└───────────────┴───────────────────┴────────────────────────────────────────────────────────┴─────────────┴─────────────┘

CLUSTER 5 : SYSTÈME & CONFIGURATION

PAGE 13 : /dashboard/connexions — LE HUB DES CONNEXIONS API

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ÉTAT DES CONNEXIONS & SERVICES EXTÉRIEURS                                                                              │
├────────────────────────────────────────────────────────────┬───────────────────────────────────────────────────────────┤
│ GOOGLE WORKSPACE UNIFIÉ (Gmail + Drive + Agenda)           │ DÉMON D'ÉCOUTE D'ARRIÈRE-PLAN (Background Worker)         │
│ Statut : 🟩 Connecté en continu                            │ Statut : 🟩 Démon actif en tâche de fond                  │
│ Compte : fogon.gaming@gmail.com                            │ Fréquence de vérification : Toutes les 60 secondes        │
│ • Scopes : Lecture/Écriture e-mails Gmail validée          │ Dernier battement de cœur : Il y a 14 secondes            │
│ • Scopes : Accès Google Drive (Fichiers SaaS) validé       │ Messages traités aujourd'hui : 14 e-mails                 │
│ • Scopes : Accès Google Calendar (Événements) validé       │                                                           │
│ [ 🔄 Forcer la synchronisation ]   [ Déconnecter le compte]│ [ Redémarrer le démon ]                                   │
└────────────────────────────────────────────────────────────┴───────────────────────────────────────────────────────────┘

PAGE 14 : /dashboard/profil — PERSONA IA & MENTIONS LÉGALES

┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PARAMÈTRES DU PRESTATAIRE & PERSONA IA                                                    [💾 Enregistrer les réglages│
├────────────────────────────────────────────────────────────┬───────────────────────────────────────────────────────────┤
│ PERSONA RÉDACTIONNEL DE L'INTELLIGENCE ARTIFICIELLE        │ MENTIONS LÉGALES & COORDONNÉES DE FACTURATION             │
│ • Formalisme : [ Tutoiement chaleureux (Recommandé) ▼ ]    │ • Nom commercial : Aumatly Photographie                   │
│ • Ton d'écriture : [ Chaleureux, enthousiaste et concis ▼ ]│ • Dirigeant : Axel C.                                     │
│ • Démarche artistique & Signature :                        │ • Numéro SIRET : 123 456 789 00014 (Vérifié)              │
│   ┌──────────────────────────────────────────────────────┐ │ • Code APE / NAF : 7420Z (Activités photographiques)      │
│   │« Photographe passionné par les émotions vraies et la │ │ • Régime de TVA : [ Franchise art. 293 B du CGI (Auto)▼] │
│   │ lumière naturelle. Je vous accompagne avec discrétion│ │ • I.B.A.N. pour encaissement des acomptes :               │
│   │ pour capturer des instants spontanés... »            │ │   FR76 3000 4000 5000 6000 7000 890                      │
│   └──────────────────────────────────────────────────────┘ │ • Adresse studio : 14 rue de la République, 75001 Paris   │
└────────────────────────────────────────────────────────────┴───────────────────────────────────────────────────────────┘

5. SYNTHÈSE DES GESTES, INTERACTIONS & TOUCHES CLAVIER

| Touche / Raccourci    | Action Déclenchée                                                             | Portée Applicative              |
| :-------------------- | :---------------------------------------------------------------------------- | :------------------------------ |
| `⌘ + K` ou `Ctrl + K` | Ouvre la palette de recherche universelle (Couples, Devis, Dates).            | Universelle (Partout).          |
| `N`                   | Ouvre le modal de saisie manuelle d'une nouvelle demande.                     | Hors champ de texte actif.      |
| `Échap` (`Esc`)       | Ferme tout tiroir latéral L3, popover ou modale active.                       | Universelle.                    |
| `Entrée`              | Valide une modification inline (nom, budget, date) et la persiste en DB.      | Dans un champ d'édition direct. |
| `Tab` / `Shift + Tab` | Parcourt les champs et cartes interactives avec focus visible cyan `#50E4F2`. | Universelle (Accessibilité).    |

# 6 SYSTEMES FONDAMENTAUX

1. **L'Espace Client Mariés en « Magic Link »** (sans mot de passe, où les mariés signent, paient et remplissent leur journée).
2. **Le Blindage Juridique Spécifique au Droit Français** (Acompte vs Arrhes, Droit à l'image des mariés et mineurs, Cession de droits d'auteur, Clause de maladie/remplacement d'urgence).
3. **Le Mode Terrain 100% Hors-Ligne (Offline PWA)** (car 70 % des châteaux et domaines de mariage sont dans des zones blanches sans 4G).
4. **Le Calculateur de Frais de Déplacement & Heures de Nuit** (Barème kilométrique officiel, péages, hébergement, heures sup après 01h du matin).
5. **Le Carnet d'Équipe & Coordination Prestataires** (Coordonnées du Traiteur, DJ, Wedding Planner, MUA pour synchroniser les moments clés).
6. **Le Pipeline Industriel de Post-Production** (Règle de sauvegarde 3-2-1, tri des RAW, retouche, livraison galerie et album).

---

Voici le document d'extension intégrale à ajouter directement à la fin de votre fichier **`Aumatly-Brain/01_Architecture/ERGONOMIE.md`** :

---

```markdown
# EXTENSION V4.2 — LES 6 SYSTÈMES CRITIQUES MÉTIER DU MARIAGE

---

## SYSTÈME I : LE PORTAIL CLIENT MARIÉS (L'ACCÈS « MAGIC LINK » SANS MOT DE PASSE)

Un couple de mariés prépare 15 prestataires en même temps ; **ils refusent de créer un énième compte avec mot de passe**. Tout passe par un lien chiffré unique généré pour leur dossier :  
`https://app.aumatly.com/mariage/[token_secret_sha256]`

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│  ESPACE PRIVÉ : Julie & Thomas · 14 Juin 2026 · Domaine des Oliviers                                   │
│  Photographe : Axel C. (Aumatly Photographie) · 📞 06 00 00 00 00 · ✉️ contact@aumatly.fr              │
├─────────────────────────┬─────────────────────────┬─────────────────────────┬──────────────────────────┤
│ 1. CONTRAT & DEVIS      │ 2. PLAN DE RÈGLEMENT    │ 3. DÉROULÉ JOUR J       │ 4. VOS PHOTOS            │
│ 🟩 Devis n°042 validé   │ • Acompte 30% : 840 € ✓ │ • Questionnaire : 85%   │ • Galerie : Prévue pour  │
│ 🟩 Contrat signé en ligne│ • Solde 70% : 1 960 €   │   rempli [Compléter]    │   le 14 juillet 2026     │
│ [📥 Télécharger PDF]    │   (Échéance: 30 mai 26) │ • 14 photos de groupe   │ • [Lien Cloud Drive]     │
│                         │   [Régler par CB / Vir.]│   déclarées             │                          │
└─────────────────────────┴─────────────────────────┴─────────────────────────┴──────────────────────────┘
```

### 1.1 Fonctionnalités de l'Espace Mariés
* **Signature Électronique Certifiée eIDAS** : Visualisation du devis et du contrat, case obligatoire de consentement RGPD, signature manuscrite sur écran tactile (ou souris), enregistrement de l'adresse IP, horodatage UTC certifié et empreinte SHA-256 du document figé.
* **Passerelle de Paiement Intégrée** : Règlement de l'acompte (30 %) et du solde par Carte Bancaire (Stripe Elements intégré) ou affichage de l'IBAN avec référence de virement unique (`MARIAGE-2026-JULIE-THOMAS`).
* **Le Questionnaire Collaboratif Jour J (Rempli à 4 mains)** :
  * Adresses exactes des préparatifs (avec codes de porte, étage, numéro de contact sur place).
  * Horaires précis et contraintes des cérémonies (laïque, religieuse, civile).
  * **La Liste VIP des Photos de Famille** : Les mariés saisissent à l'avance les combinaisons de groupes (ex: *Groupe 1 : Mariés + Parents Julie ; Groupe 2 : Mariés + Témoins Thomas*) avec les prénoms des personnes pour que le photographe n'oublie personne le Jour J.
* **Sécurité & Révocation** : Le token expire automatiquement 90 jours après la livraison définitive des photos, ou peut être régénéré en 1 clic par le photographe en cas de fuite de lien.

---

## SYSTÈME II : LE BLINDAGE JURIDIQUE & CONTRACTUEL (DROIT FRANÇAIS)

Dans le secteur du mariage, un litige sur les photos ou une annulation peut coûter des milliers d'euros. Aumatly applique strictement le cadre légal français :

### 2.1 La Règle Inviolable : Acompte contre Arrhes (Art. L214-1 Code de la Consommation)
* **Erreur fatale à bannir** : Ne jamais utiliser le terme « Arrhes » ou « Réservation ». En droit français, les arrhes permettent aux mariés d'annuler en abandonnant simplement la somme versée, et contraignent le photographe qui annule à verser le double !
* **Règle Aumatly** : Tous les contrats stipulent formellement le mot **« ACOMPTE »** (Art. 1590 du Code Civil) :
  * L'engagement est ferme et définitif pour les deux parties.
  * Si le couple annule sans motif légal de force majeure, la totalité de la prestation reste due au photographe au titre du préjudice subi (date bloquée non revendable).

### 2.2 Clauses Contractuelles Obligatoires Intégrées au Générateur de Contrats
1. **Cession de Droits d'Auteur (Art. L122-7 du Code de la Propriété Intellectuelle)** :
   * Cession du droit de reproduction pour l'usage strictement privé et familial des mariés.
   * Interdiction formelle de toute exploitation commerciale ou revente à des tiers (traiteur, lieu, maquilleuse) sans accord écrit du photographe.
2. **Clause Droit à l'Image Séparée (Mariés vs Invités)** :
   * Autorisation de publication sur le portfolio et Instagram du photographe (avec option d'anonymisation ou de refus sans surcoût pour les mariés).
   * **Clause de protection des mineurs** : Engagement formel du photographe de flouter ou ne pas publier de visages d'enfants sans consentement parental exprès.
3. **Clause de Remplacement d'Urgence / Force Majeure** :
   * En cas d'accident grave, maladie incapacitante ou hospitalisation du photographe le Jour J : obligation de moyen de proposer un confrère de niveau artistique et tarifaire équivalent issu du réseau professionnel Aumatly, ou restitution intégrale des sommes perçues sans indemnité supplémentaire.
4. **Clause Météo & Conditions Dégradées** :
   * Dégagement de responsabilité du photographe si les mariés refusent de sortir sous la pluie et n'ont pas prévu de solution de repli abritée pour les photos de couple.

---

## SYSTÈME III : LE MODE TERRAIN HORS-LIGNE (PWA CRITICAL-OFFLINE)

**Constat de terrain :** 70 % des domaines de mariage, abbayes et granges sont situés en pleine campagne, avec des murs de pierre de 80 cm sans aucune connexion 4G/5G. Un SaaS qui tourne sur écran blanc sans réseau est inutilisable le samedi.

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│  AUMATLY MOBILE · MODE TERRAIN JOUR J                                           [● HORS-LIGNE LOCAL]   │
│  Mariage : Julie Martin & Thomas Dubois · Samedi 14 Juin 2026                                          │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 📋 TIMELINE DU JOUR J (Stockée en mémoire locale IndexDB)                                              │
│ • 10:00 — Préparatifs Julie (Gîte des Roses, 12 rue du Moulin, 1er étage - Sonnette "Dubois")          │
│ • 13:30 — Cérémonie Civile (Mairie d'Aix, Salle des Mariages - Stationnement Place Verdun)            │
│ • 15:00 — Cérémonie Laïque (Parc du Domaine des Oliviers - Attention soleil direct à contre-jour)     │
│ • 17:30 — Vin d'Honneur & Photos de Groupes (Voir la Shot-List VIP ci-dessous)                        │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 👥 LISTE VIP DES GROUPES (Cochable hors-ligne d'un doigt)                                              │
│ [x] 1. Mariés + Parents de Julie (Jacques & Françoise)                                                 │
│ [ ] 2. Mariés + Parents de Thomas (Alain & Martine)                                                    │
│ [ ] 3. Mariés + Tous les Témoins (Lucas, Maxime, Chloé, Camille)                                       │
│ [ ] 4. Mariés + Grands-Parents (Papy René en fauteuil roulant — prévoir ombre)                         │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ 📞 NUMÉROS D'URGENCE TÉLÉPHONIQUES (Appelable directement sans Internet)                               │
│ [📞 Appeler Témoin Julie (Lucas)]   [📞 Appeler Wedding Planner (Sophie)]   [📞 Appeler Traiteur]      │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 3.1 Spécifications Techniques Hors-Ligne (Service Worker & IndexedDB)
* **Mise en cache automatique à J-2** : 48 heures avant le mariage, l'application télécharge automatiquement en mémoire locale :
  * La fiche complète du mariage (adresses, horaires, notes privées).
  * La shot-list des photos de famille cochable.
  * Les numéros de téléphone des mariés et des témoins (composables hors ligne).
  * Le contrat signé et le devis au format PDF.
* **Synchronisation Bidirectionnelle à la Reconnexion** : Les photos de groupe cochées ou les notes prises sur place sont enregistrées localement et synchronisées silencieusement avec le serveur dès que le photographe retrouve du réseau le dimanche soir.

---

## SYSTÈME IV : LE CALCULATEUR DE FRAIS KILOMÉTRIQUES & HEURES DE NUIT

Les déplacements et les débordements horaires sont la première cause de perte de marge d'un photographe.

### 4.1 Calcul Automatique des Indemnités Kilométriques (IK)
À chaque saisie du lieu de réception, l'application interroge l'API de calcul d'itinéraire (Google Distance Matrix / OpenRouteService) depuis l'adresse du studio :
$$\text{Distance Totale Aller-Retour} = 2 \times d(\text{Studio}, \text{Lieu Réception})$$
* **Règle Métier** :
  * Si $\text{Distance A/R} \le \text{Franchise Offerte (ex: 50 km)}$ : Frais de déplacement = `0,00 €`.
  * Si $\text{Distance A/R} > 50\text{ km}$ : Facturation au barème officiel de l'entreprise (ex: `0,65 € / km supplémentaire`).
  * Si $\text{Temps de route Aller} > 1\text{ h } 45\text{ min}$ : Le devis suggère automatiquement l'ajout d'une ligne **« Forfait Nuit d'Hôtel & Hébergement Veille/Jour J »** (ex: `120,00 €`).

### 4.2 Le Détecteur d'Heures Supplémentaires de Nuit
* La plupart des contrats stipulent une présence jusqu'à la fin de la pièce montée / ouverture de bal, au maximum **01h00 du matin**.
* **Le Bouton d'Avenant d'Heures Sup'** : Sur la fiche couple, un bouton tactile `[ + Heures supplémentaires constatées ]` permet au photographe d'ajouter les heures de nuit réelles (ex: 2h de présence jusqu'à 03h00 du matin à 150 €/h HT). L'application génère automatiquement la facture d'avenant complémentaire envoyée le lundi matin.

---

## SYSTÈME V : LE CARNET D'ÉQUIPE & COORDINATION PRESTATAIRES (VENDOR NETWORK)

Un mariage est une production collective. Si le DJ coupe la lumière pendant la pièce montée ou si le traiteur a 1 heure de retard, les photos en pâtissent.

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│  ÉQUIPE DU JOUR J (DOMAINE DES OLIVIERS · 14 JUIN 2026)                       [+ Ajouter un prestataire│
├──────────────────┬─────────────────────────────┬───────────────────────────┬───────────────────────────┤
│ MÉTIER           │ NOM DU CONTACT & ENTREPRISE │ COORDONNÉES               │ RÔLE & SYNCHRO JOUR J     │
├──────────────────┼─────────────────────────────┼───────────────────────────┼───────────────────────────┤
│ Wedding Planner  │ Sophie Danvers (Agence Bloom│ 📞 06 11 22 33 44         │ Maître du planning.       │
│                  │                             │ ✉️ sophie@bloom-wed.fr    │ Partage du conducteur V3. │
├──────────────────┼─────────────────────────────┼───────────────────────────┼───────────────────────────┤
│ Traiteur         │ Maison Ruggieri             │ 📞 04 90 00 11 22         │ Service entrée à 20h30.   │
│                  │ Maître d'hôtel : Jérôme     │ ✉️ contact@ruggieri.fr     │ Pièce montée à 23h45.     │
├──────────────────┼─────────────────────────────┼───────────────────────────┼───────────────────────────┤
│ DJ / Éclairagiste│ Marc V. (Night Events)      │ 📞 06 77 88 99 00         │ Caler l'éclairage de la   │
│                  │                             │ ✉️ marc@nightevents.com   │ première danse (pas de spot│
│                  │                             │                           │ vert sur les visages !).  │
├──────────────────┼─────────────────────────────┼───────────────────────────┼───────────────────────────┤
│ Second Shooter   │ Lucas M. (Photographe Indép)│ 📞 06 44 55 66 77         │ Brief : Préparatifs marié │
│ (Sous-traitant)  │ Contrat d'assistance signé  │ ✉️ lucas.photo@gmail.com  │ + angles larges vin d'honn│
└──────────────────┴─────────────────────────────┴───────────────────────────┴───────────────────────────┘
```

### 5.1 Fiche Contact d'Urgence Partagée & Recommandations Confrères
* **Envoi Automatique de Prise de Contact aux Confrères** : À J-15, l'application propose d'envoyer un e-mail courtois automatique au Traiteur, DJ et Vidéaste :  
  *« Bonjour à tous, je serai le photographe du mariage de Julie & Thomas le 14 juin. Je me réjouis de collaborer avec vous ! Voici mon numéro de portable pour synchroniser nos moments clés (entrée des mariés, discours, pièce montée). »*
* **Carnet d'Adresses Pérenne & Partage de Photos Partenaires** : Après le mariage, Aumatly permet d'envoyer en 1 clic une sélection de photos en haute définition au Traiteur, Fleuriste et Lieu (avec mention de crédit obligatoire), transformant ces prestataires en **premiers apporteurs d'affaires pour les saisons suivantes**.

---

## SYSTÈME VI : LA CHAÎNE DE POST-PRODUCTION & WORKFLOW DE SURVIE

Le travail du photographe commence réellement le dimanche soir : vider 3 000 photos RAW et livrer dans les délais contractuels.

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│  SUIVI DE POST-PRODUCTION · MARIAGE DE JULIE & THOMAS (14 JUIN 2026)                                   │
│  Engagement contractuel : Livraison sous 30 jours (Date limite : 14 Juillet 2026 · ⏳ Reste 21 jours)  │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ ÉTAPE 1 : SÉCURISATION DES DONNÉES (RÈGLE 3-2-1)                                                       │
│ [x] 1. Sauvegarde Copie 1 : Vidage des 4 cartes SD sur SSD de travail local (3 420 fichiers RAW / 84 Go│
│ [x] 2. Sauvegarde Copie 2 : Duplication miroir sur NAS Studio RAID-1                                  │
│ [x] 3. Sauvegarde Copie 3 : Synchronisation Cloud hors-site chiffrée (Google Drive / Backblaze B2)     │
│ ⚠️ VERROU DE SÉCURITÉ : Les cartes SD ne doivent jamais être formatées avant validation des 3 étapes ! │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ ÉTAPE 2 : DÉRUSHAGE & COLORIMÉTRIE (LIGHTROOM / CAPTURE ONE)                                           │
│ [x] Tri sélectif terminé : 680 photos retenues sur 3 420 (Taux de sélection : 20%)                    │
│ [x] Retouche colorimétrique & noir et blanc terminée (680 photos prêtes)                              │
│ [ ] Retouches complexes sur portraits de couple (effacement éléments parasites) (4 / 15 faites)        │
├────────────────────────────────────────────────────────────────────────────────────────────────────────┤
│ ÉTAPE 3 : LIVRAISON & FINALISATION                                                                     │
│ [ ] Export JPEG Haute Définition (300 DPI sRGB) et Web                                                 │
│ [ ] Téléversement Galerie Client en ligne (Pic-Time / Pixieset / Drive) : [Coller l'URL de la galerie] │
│ [ ] Commande Album Luxe chez le labo imprimeur (Labo sélectionné : DreambooksPro / Graphistudio)       │
│ [ ] Envoi de l'e-mail officiel d'annonce de livraison aux mariés avec leurs identifiants              │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 6.1 Indicateur de Risque de Retard de Livraison
* Si la date limite contractuelle approche à moins de 7 jours et que l'étape d'export n'est pas cochée :
  * Le tableau de bord affiche une alerte rouge ambrée : `⚠️ Julie & Thomas : Livraison contractuelle à J-7 (Retard potentiel)`.
  * L'application propose un modèle d'e-mail de courtoisie pour rassurer les mariés et leur donner un avant-goût (*sneak peek* de 5 photos) si un léger délai supplémentaire est nécessaire.
```

---

AUCUNE FAUSSE INFO OU SIMULATION N'EST TOLERE SUR LE SITE A PART EN CAS DE  DEMANDE EXPLICITE DU CLIENT

SPÉCIFICATION D'INGÉNIERIE MATHÉMATIQUE, DONNÉES & FONCTIONNALITÉS (V4)

1. SCHÉMA DE DONNÉES STRICT (DRIZZLE ORM / PGLITE / POSTGRES)

Pour éliminer les erreurs d'arrondis en virgule flottante (norme IEEE 754),
toutes les devises sont stockées sous forme d'entiers stricts en centimes
(integer ou bigint). Aucune valeur monétaire n'est stockée en float ou real.

// ============================================================================
// ÉNUMÉRATIONS STRICTES (FINITE STATE ENUMS)
// ============================================================================
export const leadStatusEnum = pgEnum('lead_status', [
  'NOUVEAU',          // Entrant non traité (first_response_at IS NULL)
  'REPONDU',          // Premier message sortant émis
  'RDV_PLANIFIE',     // Entretien calé (Google Calendar event_id présent)
  'DEVIS_ENVOYE',     // Au moins un devis généré et transmis
  'SIGNE',            // Contrat validé + Acompte encaissé
  'PERDU'             // Clôturé sans signature (lost_reason obligatoire)
]);

export const lostReasonEnum = pgEnum('lost_reason', [
  'PRIX_TROP_ELEVE',
  'DATE_INDISPONIBLE',
  'CONFRERE_CHOISI',
  'SANS_REPONSE_PROLONGEE',
  'ANNULATION_MARIAGE',
  'HORS_ZONE_GEOGRAPHIQUE',
  'AUTRE'
]);

export const quoteStatusEnum = pgEnum('quote_status', [
  'DRAFT',            // En cours de rédaction
  'SENT',             // Transmis au couple
  'VIEWED',           // Consulté via le lien public
  'ACCEPTED',         // Signé électroniquement
  'EXPIRED',          // Validité dépassée (now() > valid_until)
  'REJECTED'          // Refusé expressément
]);

export const emailCategoryEnum = pgEnum('email_category', [
  'DEMANDE',          // Lead entrant qualifié
  'CONVERSATION',     // Échange rattaché à un lead ou couple existant
  'ADMINISTRATIF',    // Fournisseurs, factures d'outils, banques
  'PUBLICITE'         // Spam, newsletters, démarchage
]);

// ============================================================================
// TABLES RELATIONNELLES MAÎTRESSES
// ============================================================================

// 1. UTILISATEURS & PARAMÈTRES PRESTATAIRE
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  fullName: varchar('full_name', { length: 255 }).notNull(),
  studioName: varchar('studio_name', { length: 255 }),
  siret: varchar('siret', { length: 14 }),
  vatApplicable: boolean('vat_applicable').notNull().default(false), // Franchise 293 B CGI
  vatRateBps: integer('vat_rate_bps').notNull().default(2000),      // 20.00% = 2000 points de base
  annualRevenueTargetCents: bigint('annual_revenue_target_cents', { mode: 'number' }).notNull().default(3500000),
  businessHoursStart: integer('business_hours_start').notNull().default(9),  // 09:00
  businessHoursEnd: integer('business_hours_end').notNull().default(19),     // 19:00
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 2. VAULT SÉCURISÉ DES JETONS OAUTH (CHIFFRÉS AES-256-GCM)
export const oauthConnections = pgTable('oauth_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider: varchar('provider', { length: 50 }).notNull().default('google'),
  encryptedAccessToken: text('encrypted_access_token').notNull(),
  encryptedRefreshToken: text('encrypted_refresh_token').notNull(),
  iv: varchar('iv', { length: 32 }).notNull(),
  authTag: varchar('auth_tag', { length: 32 }).notNull(),
  scopes: text('scopes').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  syncStatus: varchar('sync_status', { length: 20 }).notNull().default('ACTIVE'), // ACTIVE, DEGRADED, REVOKED
});

// 3. LEADS (PROSPECTS MARIAGES)
export const leads = pgTable('leads', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  partner1Name: varchar('partner1_name', { length: 100 }).notNull(),
  partner2Name: varchar('partner2_name', { length: 100 }),
  email: varchar('email', { length: 255 }).notNull(),
  phone: varchar('phone', { length: 30 }),
  eventDate: date('event_date'),                                     // YYYY-MM-DD
  eventLocation: varchar('event_location', { length: 255 }),
  guestCount: integer('guest_count'),
  declaredBudgetCents: bigint('declared_budget_cents', { mode: 'number' }),
  source: varchar('source', { length: 50 }).notNull().default('EMAIL_DIRECT'),
  status: leadStatusEnum('status').notNull().default('NOUVEAU'),
  lostReason: lostReasonEnum('lost_reason'),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
  firstResponseAt: timestamp('first_response_at', { withTimezone: true }),
  signedAt: timestamp('signed_at', { withTimezone: true }),
  score: integer('score').notNull().default(0),                      // Entier 0 à 100
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// 4. HISTORIQUE STRICT APPEND-ONLY DES STATUTS (AUDIT TRAIL)
export const leadStatusHistory = pgTable('lead_status_history', {
  id: uuid('id').primaryKey().defaultRandom(),
  leadId: uuid('leadId').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  fromStatus: leadStatusEnum('from_status'),
  toStatus: leadStatusEnum('to_status').notNull(),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  changedBy: varchar('changed_by', { length: 50 }).notNull(),        // 'USER', 'IA', 'SYSTEM'
  reason: text('reason'),
});

// 5. CATALOGUE DES PRESTATIONS & FORFAITS
export const pricingItems = pgTable('pricing_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 150 }).notNull(),
  description: text('description'),
  priceHtCents: bigint('price_ht_cents', { mode: 'number' }).notNull(),
  vatRateBps: integer('vat_rate_bps').notNull().default(2000),      // 2000 = 20.00%
  isDefaultPackage: boolean('is_default_package').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

// 6. DEVIS (OFFRES COMMERCIALES HORODATÉES)
export const quotes = pgTable('quotes', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
  quoteNumber: varchar('quote_number', { length: 30 }).notNull().unique(), // ex: DEV-2026-001
  status: quoteStatusEnum('status').notNull().default('DRAFT'),
  totalHtCents: bigint('total_ht_cents', { mode: 'number' }).notNull(),
  vatTotalCents: bigint('vat_total_cents', { mode: 'number' }).notNull(),
  totalTtcCents: bigint('total_ttc_cents', { mode: 'number' }).notNull(),
  depositRequiredCents: bigint('deposit_required_cents', { mode: 'number' }).notNull(),
  balanceDueCents: bigint('balance_due_cents', { mode: 'number' }).notNull(),
  validUntil: date('valid_until').notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  firstViewedAt: timestamp('first_viewed_at', { withTimezone: true }),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  pdfUrl: text('pdf_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 7. LIGNES DU DEVIS
export const quoteItems = pgTable('quote_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  quoteId: uuid('quote_id').notNull().references(() => quotes.id, { onDelete: 'cascade' }),
  pricingItemId: uuid('pricing_item_id').references(() => pricingItems.id),
  title: varchar('title', { length: 255 }).notNull(),
  quantity: integer('quantity').notNull().default(1),
  unitPriceHtCents: bigint('unit_price_ht_cents', { mode: 'number' }).notNull(),
  vatRateBps: integer('vat_rate_bps').notNull().default(2000),
  totalHtCents: bigint('total_ht_cents', { mode: 'number' }).notNull(),
  totalTtcCents: bigint('total_ttc_cents', { mode: 'number' }).notNull(),
});

// 8. CONTRATS & SUIVI DE PAIEMENT
export const contracts = pgTable('contracts', {
  id: uuid('id').primaryKey().defaultRandom(),
  quoteId: uuid('quote_id').notNull().references(() => quotes.id),
  leadId: uuid('lead_id').notNull().references(() => leads.id),
  contractNumber: varchar('contract_number', { length: 50 }).notNull().unique(),
  signedAt: timestamp('signed_at', { withTimezone: true }).notNull(),
  signerIp: varchar('signer_ip', { length: 45 }).notNull(),
  documentChecksumSha256: varchar('checksum', { length: 64 }).notNull(),
  depositPaidAt: timestamp('deposit_paid_at', { withTimezone: true }),
  balanceDueDate: date('balance_due_date').notNull(),               // eventDate - 15 jours
  balancePaidAt: timestamp('balance_paid_at', { withTimezone: true }),
  driveFolderId: varchar('drive_folder_id', { length: 255 }),
});

2. MODÈLES MATHÉMATIQUES & FORMULES D'AGRÉGATION

2.1 Arithmétique Financière & Calcul des Devis

Soit un devis composé de M lignes d'articles indexées par i \in \{1, \dots, M\}.
Chaque ligne possède une quantité q_i \in \mathbb{N}^*, un prix unitaire hors
taxe u_i \in \mathbb{N} (en centimes) et un taux de TVA exprimé en points de
base \tau_i \in \mathbb{N} (ex: 2000 pour 20{,}00\,\%).

\text{total\_ht\_cents}_i = q_i \times u_i

\text{vat\_cents}_i = \left\lfloor \frac{\text{total\_ht\_cents}_i \times \tau_i + 5000}{10000} \right\rfloor \quad \text{(Arrondi comptable au centime le plus proche)}

\text{total\_ttc\_cents}_i = \text{total\_ht\_cents}_i + \text{vat\_cents}_i

Pour le total général du devis :
\text{Total HT} = \sum_{i=1}^M \text{total\_ht\_cents}_i, \quad \text{Total TVA} = \sum_{i=1}^M \text{vat\_cents}_i, \quad \text{Total TTC} = \text{Total HT} + \text{Total TVA}

L'acompte légal de 30\,\% est calculé sur le Total TTC :
\text{Acompte 30\%} = \left\lfloor \frac{\text{Total TTC} \times 3000 + 5000}{10000} \right\rfloor, \quad \text{Solde 70\%} = \text{Total TTC} - \text{Acompte 30\%}

Garantie mathématique : \text{Acompte} + \text{Solde} \equiv \text{Total TTC}
sans perte ni création de centime orphelin.

2.2 Temps de Premier Contact en Heures Ouvrées (TTFT Ouvré)

Soit une demande reçue à l'instant t_r et répondue à t_a.
Soit la fonction caractéristique de travail W(t) \in \{0, 1\} définie par : W(t)
= \begin{cases} 1 & \text{si } \text{jour}(t) \in {\text{Lun..Ven}} \text{ et
} 09:00 \le \text{heure}(t) < 19:00 \ 1 & \text{si } \text{jour}(t) = \text{Sam}
\text{ et } 10:00 \le \text{heure}(t) < 14:00 \ 0 & \text{sinon (Nuits,
Dimanches, Jours fériés)} \end{cases}

Le délai de réaction réel en minutes ouvrées est l'intégrale temporelle discrète
: \text{TTFT}_{\text{ouvr\'e}} = \int_{t_r}^{t_a} W(t) \, dt

L'indicateur affiché sur la page /dashboard est la médiane sur les N leads de la
saison :
\text{TTFT}_{\text{m\'edian}} = \text{Q}_{50}\left(\{\text{TTFT}_{\text{ouvr\'e}}^{(1)}, \dots, \text{TTFT}_{\text{ouvr\'e}}^{(N)}\}\right)

2.3 Probabilité Dynamique de Signature & Algorithme du Chiffre d'Affaires Prévisionnel

Soit un lead k situé dans l'état commercial
s \in \{\text{NOUVEAU}, \text{REPONDU}, \text{RDV\_PLANIFIE}, \text{DEVIS\_ENVOYE}\}.
La probabilité calibrée de conversion de l'état s vers l'état \text{SIGNE} est
régie par un estimateur bayésien Beta-Binomial :

P(s) = \frac{C_{\text{sign\'es}}(s) + m \cdot p_0(s)}{C_{\text{total}}(s) + m}

Paramètres déterministes d'initialisation :

  - m = 20 (Poids d'amortissement de l'échantillon).
  - p_0(\text{NOUVEAU}) = 0{,}05 ; p_0(\text{REPONDU}) = 0{,}15 ;
    p_0(\text{RDV\_PLANIFIE}) = 0{,}35 ; p_0(\text{DEVIS\_ENVOYE}) = 0{,}70.

Facteur de dépréciation temporelle d'un devis stagnant depuis d jours :
\lambda(d) = \exp\left( - \frac{\max(0, d - 7)}{14} \right)

Pour l'ensemble \mathcal{L}_{\text{actifs}} des leads actifs en cours :
\text{CA Prévisionnel Pondéré} = \text{CA Signé TTC} + \sum_{k \in \mathcal{L}_{\text{actifs}}} \Big( \text{Montant Estimé}_k \times P(s_k) \times \lambda(d_k) \Big)

2.4 Matrice de Détection des Conflits de Dates (Collision Matrix)

Soit la fonction d'occupation calendaire pour une date d'événement
D \in \text{Calendrier} : \text{Conflit}(D) = \begin{cases} \text{CRITICAL} &
\text{si } \sum \mathbb{I}(\text{status} = \text{'SIGNE'}) \ge 1 \text{ ET }
\sum \mathbb{I}(\text{status} \in {\text{NOUVEAU}, \dots, \text{DEVIS}}) \ge 1 \
\text{COMPETITION} & \text{si } \sum \mathbb{I}(\text{status} = \text{'SIGNE'})
= 0 \text{ ET } \sum \mathbb{I}(\text{lead d'étape active}) \ge 2 \ \text{OK} &
\text{sinon} \end{cases}

3. SPÉCIFICATION TECHNIQUE, ERGONOMIQUE & FONCTIONNELLE DES 14 PAGES

PAGE 1 : /dashboard — COCKPIT OPÉRATIONNEL EN DIRECT

  - Accès RBAC : ROLE_OWNER, ROLE_COLLABORATOR.
  - Requêtes SQL / Drizzle d'entrée (Server-Side) :
    // 1. Nouvelles demandes
    const [newLeadsCount] = await db.select({ count: count() })
      .from(leads).where(eq(leads.status, 'NOUVEAU'));

    // 2. Chiffre d'affaires signé de la saison
    const [caSigned] = await db.select({ total: sum(quotes.totalTtcCents) })
      .from(quotes).innerJoin(leads, eq(quotes.leadId, leads.id))
      .where(and(eq(quotes.status, 'ACCEPTED'), eq(sql`EXTRACT(YEAR FROM ${leads.eventDate})`, currentSeason)));
  - Composants DOM & Layout Spécifique :
      - Zone 1 : Header 56px (display: flex; justify-content: space-between).
      - Zone 2 : Grille 4 colonnes grid-template-columns: repeat(4,
        minmax(0, 1fr)); gap: 16px;.
      - Zone 3 : Grille asymétrique grid-template-columns: 2fr 1fr; gap: 20px;.
          - À gauche : PipelineWidget (mini-kanban à 6 colonnes scrollables).
          - À droite : ActionWidget avec affichage direct du premier draft_reply
            IA non envoyé.
      - Zone 4 : RecentFolders (display: flex; gap: 18px;).
  - Interactions Mécaniques :
      - Clic sur le bouton [ ✉️ Relire & Envoyer ] : Exécute la Server Action
        sendEmailAction(leadId, messageText) qui dialogue avec l'API Gmail
        (users.messages.send). Si HTTP 200, met à jour leads.status = 'REPONDU'
        et leads.firstResponseAt = now().

PAGE 2 : /dashboard/demandes — PIPELINE KANBAN & CRM LEADS

  - Contrat de Données :
    type KanbanData = Record<LeadStatus, Array<LeadWithDetails>>;
  - Spécification d'Interaction Drag & Drop :
      - Au lâcher de carte (onDragEnd) : Émission immédiate de l'action
        updateLeadStatus(leadId, newStatus).
      - Règle de transition métier bloquante : Le passage à l'état PERDU
        déclenche obligatoirement une boîte de dialogue modale Radix
        TactileDialog exigeant le choix d'un motif dans lostReasonEnum.
        Impossible de fermer la modale sans motif.
  - Tiroir Latéral L3 (TactileSheet) :
      - Largeur fixe 580px, z-index: 50.
      - Tous les champs textuels (phone, eventLocation, declaredBudgetCents)
        implémentent le pattern InlineEditable :
          - État affichage : span avec icône feutrée de crayon au hover.
          - État édition : Clic transforme l'élément en input avec focus
            automatique.
          - Sauvegarde : Touche Entrée ou onBlur. Annulation : Touche Échap.

PAGE 3 : /dashboard/agenda — LE CALENDRIER & CONFLITS

  - Moteur d'Affichage :
      - Grille CSS display: grid; grid-template-columns: repeat(7, 1fr);.
      - Algorithme de génération des cellules du mois avec jours tampons du mois
        précédent et suivant pour garantir 35 ou 42 cases fixes.
  - Calculateur de Conflit en Direct :
      - Chaque cellule exécute la fonction \text{Conflit}(D).
      - Si \text{Conflit}(D) = \text{CRITICAL} : La cellule injecte la classe
        CSS .date-conflict-pulse (contour rouge #ef4444 pulsant à
        1{,}5\text{ Hz}).
      - Clic sur la cellule : Ouvre une popover ancrée listant les leads en
        collision avec leurs métriques comparatives : Budget, Délai de réponse,
        Canal source.

PAGE 4 : /dashboard/couples — ANNUAIRE RELATION CLIENT

  - Spécification de l'Importateur Tableur (Excel / CSV) :
      - Librairie d'ingestion : xlsx côté serveur (Node buffer).
      - Algorithme de détection des colonnes : Correspondance insensible à la
        casse sur dictionnaires de synonymes :
          - Prénoms : ['prénom', 'prenom', 'mariés', 'maries', 'couple', 'nom']
          - Date : ['date', 'jour j', 'date mariage', 'mariage le']
          - Budget : ['budget', 'prix', 'tarif', 'total']
      - Validation stricte : Chaque ligne importée passe par le validateur
        drizzle-zod. Les lignes invalides sont isolées dans un rapport d'erreurs
        téléchargeable (erreurs_import.csv).

PAGE 5 : /dashboard/couples/[id] — DOSSIER CLIENT MAÎTRE 360°

  - Structure de la Fiche Maîtresse :
      - Vue découpée en 5 onglets synchronisés via paramètre d'URL
        ?tab=overview|messages|quote|runsheet|files :
          - overview : Données globales, budget, compte à rebours jours J - X.
          - messages : Timeline chronologique unifiée intégrant les e-mails
            entrants/sortants et les notes privées du photographe.
          - quote : État financier temps réel (Devis, Acompte, Solde,
            Rapprochement de paiement).
          - runsheet : Déroulé horaire des étapes du Jour J avec contacts
            d'urgence.
          - files : Arborescence Google Drive rattachée au couple.
  - Calculateur du Compte à Rebours :
    \Delta_{\text{jours}} = \left\lceil \frac{t_{\text{event}} - t_{\text{actuel}}}{86400} \right\rceil

PAGE 6 : /dashboard/emails — BOÎTE DE RÉCEPTION TRIÉE & RFC 2047

  - Moteur de Triage & Ingestion IMAP/Gmail API :
      - Décodage obligatoire des en-têtes RFC 2047 (=?UTF-8?B?...?=).
      - Nettoyage du corps de message : Algorithme de stripping regex retirant
        les blocs de citation commençant par On ... wrote:, Le ... a écrit : et
        les séparateurs -- \n.
  - Requalification en Direct :
      - Dans le visualiseur d'e-mail, 4 boutons d'actions changent la colonne
        emailCategoryEnum dans la base :
        await db.update(emailMessages)
          .set({ category: newCategory })
          .where(eq(emailMessages.id, messageId));
      - Si la nouvelle catégorie est DEMANDE, la Server Action déclenche
        immédiatement l'analyse d'extraction NER et insère une nouvelle ligne
        dans leads.

PAGE 7 : /dashboard/modeles — MOTEUR DE GABARITS & BALISES

  - Moteur de Substitution Déterministe :
      - Les modèles contiennent des balises au format Mustache double accolade
        {{variable}}.
      - Liste exhaustive des balises autorisées :
          - {{partner1}}, {{partner2}}, {{event_date}}, {{event_location}},
            {{quote_total_ttc}}, {{deposit_cents}}.
      - Validation pré-envoi : Une regex scanne le corps du texte. Si une balise
        résiduelle non substituée subsiste (ex: {{partner2}} alors que le couple
        n'a renseigné qu'un seul prénom), l'envoi est bloqué avec l'erreur :
        ERREUR_VARIABLE_MANQUANTE : partner2 n'est pas renseigné pour ce lead.

PAGE 8 : /dashboard/tarifs — CATALOGUE & CONSTRUCTEUR DE DEVIS

  - Moteur de Rendu PDF Vectoriel :
      - Utilisation de @react-pdf/renderer pour générer le devis en mémoire sous
        forme de buffer binaire.
      - Normes comptables obligatoires intégrées au PDF :
          - Mention "Devis" et numéro chronologique séquentiel unique.
          - Date d'émission et date de validité (défaut : 30 jours).
          - SIRET du prestataire et mention d'assujettissement ou de franchise
            de TVA.
          - Nom et coordonnées des futurs mariés.
          - Tableau détaillé avec Prix Unitaire HT, Quantité, Taux TVA, Total HT
            et Total TTC par ligne.
          - Modalités de règlement : Acompte de 30 % à la commande, solde à
            J-15.

PAGE 9 : /dashboard/contrats — TRÉSORERIE & FACTURATION

  - Suivi des Échéances & Recouvrement :
      - Calcul automatique de la date d'échéance du solde :
        \text{balance\_due\_date} = \text{event\_date} - 15\text{ jours}
      - Détecteur d'impayés :
        \text{is\_overdue} = (\text{balance\_paid\_at IS NULL}) \text{ AND } (\text{now}() > \text{balance\_due\_date})
      - Si is_overdue = true, la ligne passe en surbrillance rouge #ef444420 et
        le bouton tactile [ 🔔 Envoyer relance solde ] est activé en priorité.

PAGE 10 : /dashboard/fichiers — EXPLORATEUR DRIVE BIDIRECTIONNEL

  - Mapping des Dossiers Google Drive (API v3) :
      - À la confirmation d'un lead (passage à SIGNE ou RDV_PLANIFIE), appel
        direct à drive.files.create avec le schéma hiérarchique strict :
          - Dossier Racine : Aumatly_Mariages (créé si inexistant).
          - Sous-dossier Saison : 2026.
          - Sous-dossier Projet : 2026-06-14_Julie_et_Thomas.
              - 01_Devis_et_Contrats
              - 02_Pieces_Jointes_Emails
              - 03_Livrables_Photos
      - La base de données persiste l'ID Google Drive du dossier racine dans
        contracts.driveFolderId.

PAGE 11 : /dashboard/rapports — BUSINESS INTELLIGENCE & STATISTIQUES

  - Calcul des Métriques d'Entonnoir de Vente (Funnel) :
      - Exécution d'une requête d'agrégation groupée par saison :
        SELECT 
          COUNT(*) AS total_leads,
          COUNT(CASE WHEN first_response_at IS NOT NULL THEN 1 END) AS contacted_leads,
          COUNT(CASE WHEN status = 'DEVIS_ENVOYE' OR status = 'SIGNE' THEN 1 END) AS quoted_leads,
          COUNT(CASE WHEN status = 'SIGNE' THEN 1 END) AS signed_leads
        FROM leads
        WHERE EXTRACT(YEAR FROM event_date) = 2026;
      - Taux de conversion étape par étape :
        \tau_{1 \to 2} = \frac{\text{contacted}}{\text{total}}, \quad \tau_{2 \to 3} = \frac{\text{quoted}}{\text{contacted}}, \quad \tau_{3 \to 4} = \frac{\text{signed}}{\text{quoted}}

PAGE 12 : /dashboard/activite — AUDIT TRAIL DU SYSTÈME IA

  - Enregistrement des Télémétries :
      - Chaque décision automatisée insère une ligne dans ai_audit_logs :
          - actionType : 'TRI', 'EXTRACTION_NER', 'DRAFT_GENERATION'.
          - confidenceScore : Flottant de 0.00 à 1.00.
          - payload : Snapshot JSON contenant les métadonnées d'entrée et le
            texte produit.
      - Si confidenceScore < 0.70, le système force la mise en attente de
        validation humaine dans l'onglet "À vérifier" sans exécuter l'action.

PAGE 13 : /dashboard/connexions — SANTÉ TECHNIQUE & DAEMON

  - Supervision du Processus d'Écoute (Heartbeat) :
      - Le worker en arrière-plan met à jour un horodatage last_heartbeat_at
        toutes les 60 secondes dans la table système.
      - Règle de santé affichée sur la page : \text{État} = \begin{cases}
        \text{VERT (Opérationnel)} & \text{si } (\text{now}() -
        t_{\text{heartbeat}}) < 120\text{ secondes} \ \text{AMBRE (Latence)} &
        \text{si } 120\text{ s} \le (\text{now}() - t_{\text{heartbeat}})
        < 300\text{ secondes} \ \text{ROUGE (Arrêté)} & \text{si } (\text{now}()
        - t_{\text{heartbeat}}) \ge 300\text{ secondes} \end{cases}

PAGE 14 : /dashboard/profil — PARAMÈTRES JURIDIQUES & COMMERCIAUX

  - Contrôle d'Intégrité du Numéro SIRET :
      - Algorithme de Luhn obligatoire exécuté côté client et côté serveur sur
        les 14 chiffres : \sum_{i=1}^{14} f(c_i, i) \equiv 0 \pmod{10}
      - Si la somme modulo 10 est différente de 0, l'enregistrement est refusé
        avec le message d'erreur : SIRET_INVALIDE : Le numéro ne respecte pas
        l'algorithme de contrôle officiel INSEE.

4. ALGORITHME DE TRI D'E-MAILS & AUTOMATE DÉTERMINISTE

Le moteur de classification suit un arbre de décision strict :

[E-MAIL ENTRANT]
       │
       ▼
1. VÉRIFICATION BLACKLIST DOMAINE
   Expéditeur ∈ {supabase.com, github.com, vercel.com, n8n.io, zalando.fr, stripe.com, google.com...} ?
       ├── OUI ──► CLASSER EN "ADMINISTRATIF / SYSTEM" ──► STOP (ZÉRO LEAD CRÉÉ)
       │
       └── NON ──► 2. DÉTECTION APPORTEURS D'AFFAIRES (PLATEFORMES)
                    Expéditeur ∈ {mariages.net, zankyou.com} ?
                         ├── OUI ──► PARSER DOM DÉDIÉ ──► EXTRAIRE (Noms, Date, Lieu, Tél) ──► CRÉER LEAD
                         │
                         └── NON ──► 3. ANALYSE SÉMANTIQUE DE CONTENU (NER)
                                      Contient marqueur de célébration (mariage, cérémonie, vin d'honneur) ?
                                           ├── NON ──► CLASSER EN "AUTRE" OU "PUBLICITÉ"
                                           │
                                           └── OUI ──► Contient une date OU une saison cible ?
                                                        ├── OUI ──► CRÉER LEAD (Statut = NOUVEAU)
                                                        └── NON ──► METTRE EN FILE "À VÉRIFIER" (Alerte basse)

