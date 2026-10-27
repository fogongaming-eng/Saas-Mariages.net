CREATE TABLE "work_task_dependencies" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"task_id" integer NOT NULL,
	"depends_on_task_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"parent_id" integer,
	"title" varchar(200) NOT NULL,
	"description" text,
	"status" varchar(12) DEFAULT 'a_faire' NOT NULL,
	"due_date" date,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "work_task_dependencies" ADD CONSTRAINT "work_task_dependencies_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_task_dependencies" ADD CONSTRAINT "work_task_dependencies_task_id_work_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."work_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_task_dependencies" ADD CONSTRAINT "work_task_dependencies_depends_on_task_id_work_tasks_id_fk" FOREIGN KEY ("depends_on_task_id") REFERENCES "public"."work_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_parent_id_work_tasks_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."work_tasks"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "work_task_dependencies_unique_idx" ON "work_task_dependencies" USING btree ("team_id","task_id","depends_on_task_id");--> statement-breakpoint
CREATE INDEX "work_task_dependencies_blocker_idx" ON "work_task_dependencies" USING btree ("team_id","depends_on_task_id");--> statement-breakpoint
CREATE INDEX "work_tasks_team_parent_idx" ON "work_tasks" USING btree ("team_id","parent_id");--> statement-breakpoint
CREATE INDEX "work_tasks_team_status_idx" ON "work_tasks" USING btree ("team_id","status");