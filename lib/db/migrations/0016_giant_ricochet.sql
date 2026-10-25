UPDATE "users" SET "name" = split_part("email", '@', 1) WHERE "name" IS NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "name" SET DEFAULT '';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "name" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "password_hash" SET DEFAULT '';--> statement-breakpoint
INSERT INTO "auth_accounts" ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
SELECT 'legacy-credential-' || "id"::text, "id"::text, 'credential', "id", "password_hash", now(), now()
FROM "users" WHERE "password_hash" <> ''
ON CONFLICT ("provider_id", "account_id") DO NOTHING;--> statement-breakpoint
INSERT INTO "auth_accounts" ("id", "account_id", "provider_id", "user_id", "created_at", "updated_at")
SELECT 'legacy-google-' || "id"::text, "google_subject", 'google', "id", now(), now()
FROM "users" WHERE "google_subject" IS NOT NULL
ON CONFLICT ("provider_id", "account_id") DO NOTHING;--> statement-breakpoint
UPDATE "users" SET "email_verified" = true WHERE "google_subject" IS NOT NULL;