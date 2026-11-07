CREATE TABLE "managed_spreadsheets" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"source" varchar(20) NOT NULL,
	"status" varchar(20) DEFAULT 'actif' NOT NULL,
	"spreadsheet_id" varchar(200),
	"sheet_id" integer,
	"title" varchar(200),
	"content_hash" varchar(64),
	"last_synced_at" timestamp,
	"last_error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sheet_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"name" varchar(100) NOT NULL,
	"columns" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "price_items" ALTER COLUMN "description" SET DATA TYPE varchar(2000);--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "category" varchar(80);--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "duration_minutes" integer;--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "default_quantity" integer;--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "options" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "variants" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "conditions" text;--> statement-breakpoint
ALTER TABLE "price_items" ADD COLUMN "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "managed_spreadsheets" ADD CONSTRAINT "managed_spreadsheets_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_templates" ADD CONSTRAINT "sheet_templates_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "managed_spreadsheets_team_sheet_idx" ON "managed_spreadsheets" USING btree ("team_id","spreadsheet_id");--> statement-breakpoint
CREATE UNIQUE INDEX "managed_spreadsheets_refusal_idx" ON "managed_spreadsheets" USING btree ("team_id","source") WHERE status = 'refuse';--> statement-breakpoint
CREATE INDEX "sheet_templates_team_idx" ON "sheet_templates" USING btree ("team_id");