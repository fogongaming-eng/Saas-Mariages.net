CREATE TABLE "task_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"task_id" integer NOT NULL,
	"author_id" integer,
	"body" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"recipient_id" integer NOT NULL,
	"actor_id" integer,
	"kind" varchar(30) NOT NULL,
	"task_id" integer,
	"title" varchar(200) NOT NULL,
	"body" text,
	"read_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "team_members" ADD COLUMN "job" varchar(60);--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "kind" varchar(16) DEFAULT 'tache' NOT NULL;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "lead_id" integer;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "quote_id" integer;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "created_by_id" integer;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "assignee_id" integer;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "duration_minutes" integer;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "deadline_at" timestamp;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "scheduled_start" timestamp;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "scheduled_end" timestamp;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "done_at" timestamp;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "done_by_id" integer;--> statement-breakpoint
ALTER TABLE "task_feedback" ADD CONSTRAINT "task_feedback_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_feedback" ADD CONSTRAINT "task_feedback_task_id_work_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."work_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_feedback" ADD CONSTRAINT "task_feedback_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_events" ADD CONSTRAINT "team_events_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_events" ADD CONSTRAINT "team_events_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_events" ADD CONSTRAINT "team_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_events" ADD CONSTRAINT "team_events_task_id_work_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."work_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_feedback_team_task_idx" ON "task_feedback" USING btree ("team_id","task_id");--> statement-breakpoint
CREATE INDEX "team_events_recipient_idx" ON "team_events" USING btree ("team_id","recipient_id","id");--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_done_by_id_users_id_fk" FOREIGN KEY ("done_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "work_tasks_team_assignee_idx" ON "work_tasks" USING btree ("team_id","assignee_id","status");--> statement-breakpoint
CREATE INDEX "work_tasks_team_schedule_idx" ON "work_tasks" USING btree ("team_id","scheduled_start");--> statement-breakpoint
CREATE INDEX "work_tasks_team_lead_idx" ON "work_tasks" USING btree ("team_id","lead_id");