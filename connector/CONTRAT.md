# Contrat connecteur ↔ SaaS

Le connecteur est un petit service Node (JavaScript ESM, Node 20+, aucune dépendance, `fetch` natif).
Il est SANS ÉTAT : à chaque événement, le SaaS lui envoie les destinations à prévenir et leur configuration.

## API

- `GET /v1/health` → `{ "ok": true, "adapters": ["discord", "telegram", "webhook", ...] }`
- `POST /v1/events` — en-tête obligatoire `x-connector-secret: <CONNECTOR_SECRET>` (sinon 401). Corps JSON :

```
{
  "id": "evt_123",
  "type": "lead.created" | "draft.ready" | "reply.sent" | "followup.due",
  "occurredAt": "2026-10-19T09:00:00.000Z",
  "teamName": "Atelier Lumière",
  "lead": { "id": 12, "coupleName": "Léa & Thomas", "email": "..." | null, "phone": "..." | null,
            "weddingDate": "2027-06-14" | null, "location": "..." | null, "guests": 120 | null,
            "budget": 2500 | null, "message": "...", "source": "mariages_net", "dateConflict": false },
  "recap": "Texte de récapitulatif prêt à partager",
  "links": { "lead": "https://.../dashboard/demandes/12", "generateReply": "https://...", "notifications": "https://..." },
  "draft": { "subject": "...", "body": "..." } | null,
  "destinations": [ { "id": 3, "kind": "discord", "config": { "webhookUrl": "https://discord.com/api/webhooks/..." } } ]
}
```

Réponse 200 : `{ "results": [ { "id": 3, "kind": "discord", "ok": true } , { "id": 4, "kind": "telegram", "ok": false, "error": "message" } ] }`.
Une destination en échec n'empêche pas les autres. Un événement invalide → 400.

## Adaptateurs

Chaque fichier `adapters/<kind>.mjs` exporte :
- `export const kind = '<kind>'`
- `export async function send(event, config)` → `{ ok: true }` ou `{ ok: false, error: 'texte court' }` (ne lève jamais d'exception).

`format.mjs` exporte `buildMessage(event)` → `{ title, text }` (texte brut, français, lisible dans un chat).
