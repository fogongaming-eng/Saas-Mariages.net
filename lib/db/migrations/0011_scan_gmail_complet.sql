CREATE TABLE "mailbox_scan_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"destination_id" integer NOT NULL,
	"gmail_id" varchar(64) NOT NULL,
	"page" integer NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mailbox_syncs" ADD COLUMN "initial_scan_mode" varchar(10) DEFAULT 'recent' NOT NULL;--> statement-breakpoint
ALTER TABLE "mailbox_syncs" ADD COLUMN "initial_scan_phase" varchar(12) DEFAULT 'complete' NOT NULL;--> statement-breakpoint
ALTER TABLE "mailbox_syncs" ADD COLUMN "initial_page_token" text;--> statement-breakpoint
ALTER TABLE "mailbox_syncs" ADD COLUMN "initial_page" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "mailbox_scan_items" ADD CONSTRAINT "mailbox_scan_items_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailbox_scan_items" ADD CONSTRAINT "mailbox_scan_items_destination_id_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mailbox_scan_items_destination_gmail_idx" ON "mailbox_scan_items" USING btree ("destination_id","gmail_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mailbox_scan_items_destination_order_idx" ON "mailbox_scan_items" USING btree ("destination_id","page","position");--> statement-breakpoint
CREATE INDEX "mailbox_scan_items_team_destination_idx" ON "mailbox_scan_items" USING btree ("team_id","destination_id");