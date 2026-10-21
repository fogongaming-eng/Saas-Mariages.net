CREATE TABLE "mail_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"gmail_id" varchar(64) NOT NULL,
	"thread_id" varchar(64),
	"sender" varchar(255),
	"subject" varchar(255),
	"received_at" timestamp,
	"category" varchar(20) NOT NULL,
	"decided_by" varchar(10) NOT NULL,
	"reason" varchar(200),
	"lead_id" integer,
	"labeled" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mailbox_syncs" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"destination_id" integer NOT NULL,
	"email" varchar(255) NOT NULL,
	"history_id" varchar(32),
	"status" varchar(20) DEFAULT 'en_cours' NOT NULL,
	"last_sync_at" timestamp,
	"last_error" varchar(200),
	"labels" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mail_items" ADD CONSTRAINT "mail_items_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mail_items" ADD CONSTRAINT "mail_items_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailbox_syncs" ADD CONSTRAINT "mailbox_syncs_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mailbox_syncs" ADD CONSTRAINT "mailbox_syncs_destination_id_destinations_id_fk" FOREIGN KEY ("destination_id") REFERENCES "public"."destinations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mail_items_team_gmail_idx" ON "mail_items" USING btree ("team_id","gmail_id");--> statement-breakpoint
CREATE INDEX "mail_items_team_time_idx" ON "mail_items" USING btree ("team_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "mailbox_syncs_destination_idx" ON "mailbox_syncs" USING btree ("destination_id");--> statement-breakpoint
CREATE INDEX "mailbox_syncs_team_idx" ON "mailbox_syncs" USING btree ("team_id");