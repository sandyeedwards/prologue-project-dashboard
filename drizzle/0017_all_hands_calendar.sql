CREATE TABLE "all_hands_calendar_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" text NOT NULL,
	"people" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"half_day" text,
	"status" text DEFAULT 'CONFIRMED' NOT NULL,
	"note" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "all_hands_calendar_entries_dates_check" CHECK ("all_hands_calendar_entries"."end_date" >= "all_hands_calendar_entries"."start_date"),
	CONSTRAINT "all_hands_calendar_entries_status_check" CHECK ("all_hands_calendar_entries"."status" in ('TENTATIVE', 'CONFIRMED')),
	CONSTRAINT "all_hands_calendar_entries_half_day_check" CHECK ("all_hands_calendar_entries"."half_day" is null or ("all_hands_calendar_entries"."half_day" in ('AM', 'PM') and "all_hands_calendar_entries"."start_date" = "all_hands_calendar_entries"."end_date"))
);
--> statement-breakpoint
ALTER TABLE "all_hands_calendar_entries" ADD CONSTRAINT "all_hands_calendar_entries_created_by_user_id_app_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "all_hands_calendar_entries_dates_idx" ON "all_hands_calendar_entries" USING btree ("start_date","end_date");
