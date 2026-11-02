ALTER TABLE "drive_items" ADD COLUMN "size" bigint;--> statement-breakpoint
ALTER TABLE "drive_items" ADD COLUMN "owner_name" text;--> statement-breakpoint
ALTER TABLE "drive_items" ADD COLUMN "owned_by_me" boolean;--> statement-breakpoint
ALTER TABLE "drive_items" ADD COLUMN "modified_by" text;--> statement-breakpoint
ALTER TABLE "drive_items" ADD COLUMN "has_thumbnail" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "drive_sync_state" ADD COLUMN "format" integer DEFAULT 0 NOT NULL;