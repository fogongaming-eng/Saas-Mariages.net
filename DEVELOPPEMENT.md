# Aumatly — guide de développement

L’application tourne entièrement en local, sans hébergement. On modifie l’interface et la logique ici, et on publie une fois que tout est prêt (voir « Le jour de la publication »).

## Lancer

```bash
npm run demarrer
```

Une seule commande : elle vérifie la configuration, applique les migrations, crée le compte de démonstration, puis lance l’application (http://localhost:3000) et le connecteur. Tant qu’elle tourne, elle exécute aussi les tâches de fond qu’un planificateur fera en production :

- relève de la boîte Gmail du projet toutes les 2 minutes (si `GMAIL_USER` et `GMAIL_APP_PASSWORD` sont renseignés) ;
- envoi des relances arrivées à échéance toutes les heures.

Pour entrer sans créer de compte : bouton **Essayer sans compte** sur la page de connexion (compte `demo@aumatly.fr` / `demo-aumatly-2026`, en local uniquement).

Les clés facultatives (boîte Gmail, IA Claude) s’ajoutent avec `npm run cles`. Sans elles, tout fonctionne : demandes par « Coller un e-mail » ou import CSV, réponses par modèles, envoi depuis la messagerie du prestataire.

Repartir d’une base vierge : `rm -rf .data && npm run setup`.

## Modifier l’interface (UI/UX)

| Quoi | Où |
| --- | --- |
| Nom, slogan, description | `lib/config.ts` |
| Couleurs, polices, arrondis (clair et sombre) | `app/globals.css` (variables `--primary`, `--gold`…) et `app/layout.tsx` (polices) |
| Logo | `components/brand.tsx` et `app/icon.svg` |
| Boutons, cartes, champs, badges | `components/ui/` |
| Site public : accueil, tarifs, pages légales | `app/(marketing)/` |
| Connexion, inscription, mot de passe | `app/(auth)/` |
| Espace client (une page par dossier) | `app/(app)/dashboard/` |
| Menu latéral | `components/app/sidebar.tsx` |
| Libellés et couleurs des statuts | `components/app/lead-status.ts` |
| Forfaits, limites et prix affichés | `lib/plans.ts` |

## Modifier le fonctionnement

| Quoi | Où |
| --- | --- |
| Lecture des e-mails de demande (nom, date, lieu…) | `lib/leads/parse-email.ts` — tests dans `tests/parse-email.test.ts` |
| Réception (webhook ou relève Gmail) : doublons, rattachement des réponses | `lib/leads/ingest.ts`, `lib/mailbox/gmail.ts` |
| Demandes, brouillons, envoi, relances | `lib/leads/service.ts` |
| Consignes données à l’IA | `lib/ai/draft.ts` |
| Envoi des e-mails (Gmail, Brevo, Resend) | `lib/email.ts` |
| Actions des formulaires de l’espace client | `app/(app)/dashboard/actions.ts` |
| Comptes, équipe, invitations | `app/(auth)/actions.ts` |
| Tables de la base | `lib/db/schema.ts`, puis `npm run db:generate` et `npm run db:migrate` |

Après une modification : `npm test`, `npm run typecheck`, puis `npm run build` avant de publier.

## Le jour de la publication

1. **Hébergement** : Netlify gratuit (usage commercial accepté) ou Vercel (offre gratuite non commerciale). Renseigner les variables de `.env.example`, avec `BASE_URL` = adresse publique.
2. **Base** : la base Supabase « Nuptia » (Paris) est déjà prête, tables créées et fermées à l’API publique. `npm run cles` enregistre son adresse dans `POSTGRES_URL`.
3. **Tâches planifiées** : appeler `/api/cron/boite` toutes les 5 minutes et `/api/cron/relances` toutes les heures, avec l’en-tête `Authorization: Bearer <CRON_SECRET>` (planificateur Supabase, GitHub Actions ou cron de l’hébergeur).
4. **Légal** : compléter les éléments entre crochets des pages Mentions légales, CGV et Confidentialité.
5. **À vérifier sur un vrai compte** : que Mariages.net accepte une adresse de réception contenant « + », et le format exact de ses e-mails de notification.
6. **Forfaits payants**, après les premiers clients : `PAID_PLANS_ENABLED=true`, clés Stripe, puis `npm run db:seed` pour créer les produits.
