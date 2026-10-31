---
name: "Établir la feuille de route de lancement"
assignee: "decisionnaire"
project: "produit-aumatly"
---

Objectif : qu'Aumatly soit vendable à de vrais prestataires le plus vite possible, en s'appuyant uniquement sur des faits vérifiés.

1. Lis `CONSTITUTION.md`, `CLAUDE.md`, `docs/ROADMAP.md` (où on en est) et la partie « Le jour de la publication » de `DEVELOPPEMENT.md`.
2. Lis les signaux produit (compétence `aumatly-signaux`) ; s'ils ne sont pas joignables, note-le et demande au fondateur `AUMATLY_URL` et `AUMATLY_AGENTS_TOKEN` plutôt que d'estimer.
3. Dresse la liste de ce qui empêche encore la vente : mise en ligne (VM Oracle gratuite prévue), validation Google des accès Gmail et Drive, pages légales à compléter, paiement (après les premiers clients), et ce qui reste sur la branche `v2-auth-google-appels` sans être dans la version réelle `plan-de-controle` (application Android d'identification des appels, son appairage). Compare les deux branches (`git log`, `git diff --stat plan-de-controle origin/v2-auth-google-appels`) et fais proposer par la Directrice technique un plan de reprise, fonction par fonction, sans rien perdre ni rien simuler.
4. Propose un plan sur deux semaines : objectifs, tâches par agent, ordre, risques, ce qui demande l'accord du fondateur. Enregistre-le comme document « plan » sur cette tâche.
5. Soumets le plan au fondateur pour approbation, puis crée et assigne les tâches une fois approuvé.
