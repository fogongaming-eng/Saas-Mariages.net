CREATE TABLE "drive_items" (
  "id" serial PRIMARY KEY NOT NULL,
  "team_id" integer NOT NULL,
  "google_id" text NOT NULL,
  "parent_google_id" text,
  "name" text NOT NULL,
  "kind" varchar(16) DEFAULT 'other' NOT NULL,
  "mime_type" text,
  "web_view_link" text,
  "content_text" text,
  "ai_summary" text,
  "ai_tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "trashed" boolean DEFAULT false NOT NULL,
  "modified_at" timestamp,
  "synced_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drive_links" (
  "id" serial PRIMARY KEY NOT NULL,
  "team_id" integer NOT NULL,
  "source_id" integer NOT NULL,
  "target_id" integer NOT NULL,
  "kind" varchar(16) DEFAULT 'wikilink' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drive_suggestions" (
  "id" serial PRIMARY KEY NOT NULL,
  "team_id" integer NOT NULL,
  "item_id" integer NOT NULL,
  "target_folder_google_id" text,
  "target_folder_name" text,
  "reason" text,
  "confidence" integer,
  "status" varchar(12) DEFAULT 'pending' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "decided_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "drive_sync_state" (
  "team_id" integer PRIMARY KEY NOT NULL,
  "page_token" text,
  "root_folder_google_id" text,
  "last_sync_at" timestamp,
  "last_error" text
);
--> statement-breakpoint
ALTER TABLE "drive_items" ADD CONSTRAINT "drive_items_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_links" ADD CONSTRAINT "drive_links_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_links" ADD CONSTRAINT "drive_links_source_id_drive_items_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."drive_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_links" ADD CONSTRAINT "drive_links_target_id_drive_items_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."drive_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_suggestions" ADD CONSTRAINT "drive_suggestions_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_suggestions" ADD CONSTRAINT "drive_suggestions_item_id_drive_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."drive_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drive_sync_state" ADD CONSTRAINT "drive_sync_state_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "drive_items_team_google_uq" ON "drive_items" USING btree ("team_id","google_id");--> statement-breakpoint
CREATE INDEX "drive_items_team_parent_idx" ON "drive_items" USING btree ("team_id","parent_google_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drive_links_uq" ON "drive_links" USING btree ("source_id","target_id","kind");--> statement-breakpoint
CREATE INDEX "drive_links_team_target_idx" ON "drive_links" USING btree ("team_id","target_id");--> statement-breakpoint
CREATE INDEX "drive_suggestions_team_status_idx" ON "drive_suggestions" USING btree ("team_id","status");
