-- Les e-mails triés avant le suivi par boîte (0014) n'ont pas de boîte Gmail : sans rattachement, une relecture
-- des messages récents (point de reprise Gmail expiré) les relirait et les retrierait en double.
-- Rattachement seulement quand l'équipe ne suit qu'une boîte (aucune supposition sinon), et jamais sur un
-- message que cette boîte a déjà enregistré.
UPDATE "mail_items" AS m
SET "destination_id" = s."destination_id"
FROM "mailbox_syncs" AS s
WHERE m."destination_id" IS NULL
  AND s."team_id" = m."team_id"
  AND (SELECT count(*) FROM "mailbox_syncs" AS o WHERE o."team_id" = m."team_id") = 1
  AND NOT EXISTS (
    SELECT 1 FROM "mail_items" AS d
    WHERE d."destination_id" = s."destination_id" AND d."gmail_id" = m."gmail_id"
  );
