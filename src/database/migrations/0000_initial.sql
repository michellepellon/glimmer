CREATE TABLE "applause" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sender" uuid NOT NULL,
	"recipient" uuid NOT NULL,
	"value" text NOT NULL,
	"message" text NOT NULL,
	"points" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "other_person" CHECK ("applause"."sender" <> "applause"."recipient"),
	CONSTRAINT "nonnegative_points" CHECK ("applause"."points" >= 0)
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"manager" boolean DEFAULT false NOT NULL,
	"birthday" text,
	"hired" date
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"tenant" text NOT NULL,
	"values" text[] NOT NULL,
	"employee_points" integer DEFAULT 1000 NOT NULL,
	"manager_points" integer DEFAULT 5000 NOT NULL,
	CONSTRAINT "singleton" CHECK ("settings"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "applause" ADD CONSTRAINT "applause_sender_employees_id_fk" FOREIGN KEY ("sender") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "applause" ADD CONSTRAINT "applause_recipient_employees_id_fk" FOREIGN KEY ("recipient") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "by_sender" ON "applause" USING btree ("sender","created_at");--> statement-breakpoint
CREATE INDEX "by_recipient" ON "applause" USING btree ("recipient","created_at");--> statement-breakpoint
CREATE INDEX "by_time" ON "applause" USING btree ("created_at");