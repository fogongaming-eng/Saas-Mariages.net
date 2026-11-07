ALTER TABLE "business_profiles" ADD COLUMN "phone" varchar(40);--> statement-breakpoint
ALTER TABLE "business_profiles" ADD COLUMN "website" varchar(255);--> statement-breakpoint
ALTER TABLE "profile_suggestions" ADD COLUMN "origins" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_suggestions" ADD COLUMN "collected_at" timestamp;