CREATE TABLE "agent_budget" (
	"id" serial PRIMARY KEY NOT NULL,
	"agent_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"day" date NOT NULL,
	"calls" integer DEFAULT 0 NOT NULL,
	"spent_cents" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"agent_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	"prompt_version" integer NOT NULL,
	"entity_type" varchar(20),
	"entity_id" integer,
	"trigger" varchar(40) NOT NULL,
	"idempotency_key" varchar(200) NOT NULL,
	"status" varchar(10) DEFAULT 'running' NOT NULL,
	"cost_cents" integer DEFAULT 0 NOT NULL,
	"tokens" integer DEFAULT 0 NOT NULL,
	"outcome" jsonb,
	"error" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"finished_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "agent_steps" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"seq" integer NOT NULL,
	"type" varchar(20) NOT NULL,
	"name" varchar(80),
	"input" jsonb,
	"output" jsonb,
	"model" varchar(80),
	"tokens" integer DEFAULT 0 NOT NULL,
	"cost_cents" integer DEFAULT 0 NOT NULL,
	"latency_ms" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agents" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(50) NOT NULL,
	"role" text NOT NULL,
	"status" varchar(10) DEFAULT 'active' NOT NULL,
	"max_autonomy" varchar(2) DEFAULT 'L0' NOT NULL,
	"prompt_version" integer DEFAULT 1 NOT NULL,
	"daily_call_cap" integer DEFAULT 200 NOT NULL,
	"daily_budget_cents" integer DEFAULT 50 NOT NULL,
	"kill_switch" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "agents_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "constitution_violations" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"agent_id" integer NOT NULL,
	"run_id" integer,
	"rule_id" varchar(40) NOT NULL,
	"severity" varchar(5) NOT NULL,
	"action_taken" varchar(20) NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "escalations" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"agent_id" integer,
	"run_id" integer,
	"entity_type" varchar(20),
	"entity_id" integer,
	"reason_code" varchar(40) NOT NULL,
	"priority" varchar(5) DEFAULT 'warn' NOT NULL,
	"status" varchar(10) DEFAULT 'open' NOT NULL,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"resolution" text,
	"resolved_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_budget" ADD CONSTRAINT "agent_budget_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_budget" ADD CONSTRAINT "agent_budget_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_steps" ADD CONSTRAINT "agent_steps_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "constitution_violations" ADD CONSTRAINT "constitution_violations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "constitution_violations" ADD CONSTRAINT "constitution_violations_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "constitution_violations" ADD CONSTRAINT "constitution_violations_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "escalations" ADD CONSTRAINT "escalations_run_id_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_budget_agent_team_day_idx" ON "agent_budget" USING btree ("agent_id","team_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_idempotency_idx" ON "agent_runs" USING btree ("team_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "agent_runs_team_time_idx" ON "agent_runs" USING btree ("team_id","started_at");--> statement-breakpoint
CREATE INDEX "agent_runs_entity_idx" ON "agent_runs" USING btree ("team_id","entity_type","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_steps_run_seq_idx" ON "agent_steps" USING btree ("run_id","seq");--> statement-breakpoint
CREATE INDEX "violations_team_rule_idx" ON "constitution_violations" USING btree ("team_id","rule_id","created_at");--> statement-breakpoint
CREATE INDEX "escalations_team_status_idx" ON "escalations" USING btree ("team_id","status","created_at");