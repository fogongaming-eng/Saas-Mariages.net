---
name: "Établir la feuille de route de lancement"
assignee: "decisionnaire"
project: "produit-aumatly"
---

Objectif : qu'Aumatly soit vendable à de vrais prestataires le plus vite possible, en s'appuyant uniquement sur des faits vérifiés.

1. Lis `README.md`, `docs/MISE-EN-PRODUCTION.md` et l'état de la demande de fusion n°1 (`gh pr view 1 --comments`, `gh pr checks 1`).
2. Lis les signaux produit s'ils sont disponibles (compétence `aumatly-signaux`) ; sinon, note qu'Aumatly n'est pas encore en ligne.
3. Dresse la liste de ce qui empêche encore la vente : mise en ligne, validation Google, pages légales, paiement, application Android signée, et surtout **une seule version du code**. Deux branches partent de `main` : `v2-auth-google-appels` (demande de fusion n°1 : Better Auth, liaison Google compte par compte, devis, appels Android, cette équipe d'agents) et `plan-de-controle` (version du Mac du fondateur : Temporal, robot Mariages.net, espace fondateur, Stripe). Compare-les (`git log`, `git diff --stat`) et fais proposer par la Directrice technique un plan de réunion, fonction par fonction, sans rien perdre.
4. Propose un plan sur deux semaines : objectifs, tâches par agent, ordre, risques, ce qui demande l'accord du fondateur. Enregistre-le comme document « plan » sur cette tâche.
5. Soumets le plan au fondateur pour approbation, puis crée et assigne les tâches une fois approuvé.
