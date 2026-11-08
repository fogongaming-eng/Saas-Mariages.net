ALTER TABLE "work_tasks" ADD COLUMN "deleted_at" timestamp;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD COLUMN "deleted_by_id" integer;--> statement-breakpoint
ALTER TABLE "work_tasks" ADD CONSTRAINT "work_tasks_deleted_by_id_users_id_fk" FOREIGN KEY ("deleted_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;