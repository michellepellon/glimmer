CREATE TABLE "offices" (
	"name" text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "office" text;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_office_offices_name_fk" FOREIGN KEY ("office") REFERENCES "public"."offices"("name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Entra never reports people it does not manage, so everyone waits for the first SCIM sync.
UPDATE "employees" SET "active" = false WHERE EXISTS (SELECT 1 FROM "settings" WHERE "tenant" <> 'demo');
