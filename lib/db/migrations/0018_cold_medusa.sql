ALTER TABLE "mail_items" ADD COLUMN "body" text;--> statement-breakpoint
ALTER TABLE "mail_items" ADD COLUMN "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL;