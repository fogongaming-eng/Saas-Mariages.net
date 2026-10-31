CREATE TABLE "error_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"route" varchar(200) NOT NULL,
	"kind" varchar(40) NOT NULL,
	"message" varchar(300) NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"first_at" timestamp DEFAULT now() NOT NULL,
	"last_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"user_id" integer,
	"kind" varchar(20) NOT NULL,
	"message" text NOT NULL,
	"page" varchar(200),
	"status" varchar(20) DEFAULT 'nouveau' NOT NULL,
	"agent_note" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "error_events_fingerprint_idx" ON "error_events" USING btree ("fingerprint");--> statement-breakpoint
CREATE INDEX "error_events_last_idx" ON "error_events" USING btree ("last_at");--> statement-breakpoint
CREATE INDEX "feedback_status_idx" ON "feedback" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "feedback_team_idx" ON "feedback" USING btree ("team_id","created_at");--> statement-breakpoint
-- Comme 0019 et 0023 : sur une base de type Supabase, les rôles de l'API publique ne reçoivent aucun droit sur ces
-- tables. Sans ces rôles (PGlite, moteur PostgreSQL d'Aumatly), rien n'est fait.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "feedback", "error_events" FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON SEQUENCE "feedback_id_seq", "error_events_id_seq" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
