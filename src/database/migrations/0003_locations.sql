CREATE TABLE "grants" (
	"employee" uuid NOT NULL,
	"location" uuid NOT NULL,
	"until" date,
	CONSTRAINT "grants_employee_location_pk" PRIMARY KEY("employee","location")
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"parent" uuid,
	CONSTRAINT "known_kind" CHECK ("locations"."kind" in ('site', 'market', 'region', 'shared'))
);
--> statement-breakpoint
ALTER TABLE "offices" ADD COLUMN "location" uuid;--> statement-breakpoint
ALTER TABLE "grants" ADD CONSTRAINT "grants_employee_employees_id_fk" FOREIGN KEY ("employee") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grants" ADD CONSTRAINT "grants_location_locations_id_fk" FOREIGN KEY ("location") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "locations" ADD CONSTRAINT "locations_parent_locations_id_fk" FOREIGN KEY ("parent") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "location_name" ON "locations" USING btree ("kind",lower("name"));--> statement-breakpoint
ALTER TABLE "offices" ADD CONSTRAINT "offices_location_locations_id_fk" FOREIGN KEY ("location") REFERENCES "public"."locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO "locations" ("id", "kind", "name") VALUES (gen_random_uuid(), 'shared', 'Shared Services');
