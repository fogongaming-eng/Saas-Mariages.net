CREATE TABLE "mariages_sends" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"lead_id" integer NOT NULL,
	"draft_id" integer NOT NULL,
	"status" varchar(12) DEFAULT 'validee' NOT NULL,
	"reason" varchar(200),
	"approved_by" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "source_url" varchar(500);--> statement-breakpoint
ALTER TABLE "mariages_sends" ADD CONSTRAINT "mariages_sends_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mariages_sends" ADD CONSTRAINT "mariages_sends_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mariages_sends" ADD CONSTRAINT "mariages_sends_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mariages_sends_team_draft_idx" ON "mariages_sends" USING btree ("team_id","draft_id");--> statement-breakpoint
CREATE INDEX "mariages_sends_team_lead_idx" ON "mariages_sends" USING btree ("team_id","lead_id");