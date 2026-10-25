DROP INDEX "mail_items_team_gmail_idx";--> statement-breakpoint
ALTER TABLE "mail_items" ADD COLUMN "destination_id" integer;--> statement-breakpoint
ALTER TABLE "mail_items" ADD CONSTRAINT "mail_items_destination_id_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_items_destination_gmail_idx" ON "mail_items" USING btree ("destination_id","gmail_id");