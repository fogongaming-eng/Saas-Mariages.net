CREATE TABLE "call_transfers" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"lead_id" integer,
	"number" varchar(20) NOT NULL,
	"from_device_id" integer NOT NULL,
	"to_device_id" integer NOT NULL,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"delivered_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "call_transfers" ADD CONSTRAINT "call_transfers_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_transfers" ADD CONSTRAINT "call_transfers_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_transfers" ADD CONSTRAINT "call_transfers_from_device_id_device_tokens_id_fk" FOREIGN KEY ("from_device_id") REFERENCES "public"."device_tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_transfers" ADD CONSTRAINT "call_transfers_to_device_id_device_tokens_id_fk" FOREIGN KEY ("to_device_id") REFERENCES "public"."device_tokens"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "call_transfers_team_idx" ON "call_transfers" USING btree ("team_id","created_at");--> statement-breakpoint
CREATE INDEX "call_transfers_to_device_idx" ON "call_transfers" USING btree ("to_device_id","status");--> statement-breakpoint
-- Comme 0025 : sur une base de type Supabase, les rôles de l'API publique ne reçoivent aucun droit sur cette table.
-- Sans ces rôles (PGlite, moteur PostgreSQL d'Aumatly), rien n'est fait.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE "call_transfers" FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON SEQUENCE "call_transfers_id_seq" FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
