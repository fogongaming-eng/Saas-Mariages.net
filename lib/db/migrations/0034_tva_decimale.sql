ALTER TABLE "price_items" ALTER COLUMN "vat_rate" SET DATA TYPE numeric(5, 2);--> statement-breakpoint
ALTER TABLE "price_items" ALTER COLUMN "vat_rate" SET DEFAULT 20;