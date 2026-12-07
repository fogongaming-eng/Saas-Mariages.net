ALTER TABLE "leads" ADD COLUMN "last_viewed_at" timestamp;--> statement-breakpoint
-- Les conversations existantes comptent comme lues : seules les réponses reçues après la mise à jour allument la pastille.
UPDATE "leads" SET "last_viewed_at" = now();
