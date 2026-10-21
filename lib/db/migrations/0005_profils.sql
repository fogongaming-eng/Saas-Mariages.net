CREATE TABLE "runtime_profiles" (
	"name" varchar(20) PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"auto_send_enabled" boolean DEFAULT false NOT NULL,
	"escalation_mode" varchar(6) DEFAULT 'block' NOT NULL,
	"daily_call_cap" integer DEFAULT 200 NOT NULL,
	"daily_budget_cents" integer DEFAULT 50 NOT NULL,
	"global_daily_cap_cents" integer DEFAULT 300 NOT NULL,
	"max_autonomy" varchar(2) DEFAULT 'L0' NOT NULL
);
--> statement-breakpoint
INSERT INTO "runtime_profiles" ("name", "description", "auto_send_enabled", "escalation_mode", "daily_call_cap", "daily_budget_cents", "global_daily_cap_cents", "max_autonomy") VALUES
	('prudent', 'Lancement : le prestataire valide chaque message envoyé.', false, 'block', 200, 50, 300, 'L0'),
	('standard', 'Routine : envoi automatique quand rien n''est à vérifier ; une escalade prévient sans bloquer.', true, 'notify', 400, 100, 500, 'L1'),
	('libre', 'Autonome : surveillance de loin ; les escalades sont seulement journalisées.', true, 'log', 1000, 300, 1500, 'L2')
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "agents" ADD COLUMN "profile" varchar(20) DEFAULT 'prudent' NOT NULL;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_profile_runtime_profiles_name_fk" FOREIGN KEY ("profile") REFERENCES "public"."runtime_profiles"("name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" DROP COLUMN "max_autonomy";--> statement-breakpoint
ALTER TABLE "agents" DROP COLUMN "daily_call_cap";--> statement-breakpoint
ALTER TABLE "agents" DROP COLUMN "daily_budget_cents";