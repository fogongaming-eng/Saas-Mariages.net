# Feuille de route d'Aumatly

Règle : une tranche à la fois, dans cet ordre. Chaque tranche terminée ajoute une ligne en bas.

## Déjà en place (avant le 21 oct. 2026)
- Comptes, équipes, invitations, mot de passe oublié, forfaits Stripe (désactivés)
- Capture des demandes par e-mail (webhook ou relève Gmail), doublons, rattachement des réponses
- Brouillons IA (Ollama local ou Claude), relances, modèles, agenda des dates bloquées
- Connecteur local : Discord, Telegram, webhook, Google (Agenda, Sheets, Docs) en un clic
- Boîte « À traiter », rapports hebdomadaires, mémoire des échanges

## Ordre de livraison
1. ✅ Plan de contrôle v1 : constitution, garde-fous déterministes, exécutions IA tracées et plafonnées
2. Suite d'évaluation (cas « golden ») qui doit passer avant toute modification des consignes IA
3. Expérience du prestataire refaite (`docs/EXPERIENCE-CLIENT.md`) : logos, arrivée guidée, pages vides utiles
4. Écran « Ce que l'IA a fait » : exécutions, points bloqués, escalades à traiter
5. Catalogue de prestations + devis à partir du modèle Word du prestataire (`docs/FONCTION-DEVIS.md`), prix calculés par le code
6. Pilote avec 1 prestataire réel, puis seulement : envoi automatique élargi (niveau L1)
7. Stripe et paiements, en dernier

## Journal des tranches
- 2026-10-21 — Plan de contrôle v1 : `CONSTITUTION.md`, tables `agents`, `agent_runs`, `agent_steps`,
  `agent_budget`, `escalations`, `constitution_violations` ; la rédaction IA passe par `runAgent`
  (plafond d'appels, arrêt d'urgence, idempotence) et par les garde-fous des articles 4, 5 et 8.
