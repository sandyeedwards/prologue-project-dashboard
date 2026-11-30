CREATE TABLE "all_hands_meetings" (
	"week_start" date PRIMARY KEY NOT NULL,
	"held_at" timestamp with time zone NOT NULL,
	"held_by_user_id" uuid,
	"snapshot" jsonb NOT NULL,
	"locked" boolean DEFAULT true NOT NULL,
	"unlocked_at" timestamp with time zone,
	"unlocked_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "all_hands_meetings_week_monday_check" CHECK (extract(isodow from "all_hands_meetings"."week_start") = 1)
);
--> statement-breakpoint
CREATE TABLE "all_hands_notes_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"week_start" date NOT NULL,
	"version" integer NOT NULL,
	"notes" jsonb NOT NULL,
	"saved_by_user_id" uuid,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "all_hands_meetings" ADD CONSTRAINT "all_hands_meetings_held_by_user_id_app_users_id_fk" FOREIGN KEY ("held_by_user_id") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "all_hands_meetings" ADD CONSTRAINT "all_hands_meetings_unlocked_by_user_id_app_users_id_fk" FOREIGN KEY ("unlocked_by_user_id") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "all_hands_notes_history" ADD CONSTRAINT "all_hands_notes_history_saved_by_user_id_app_users_id_fk" FOREIGN KEY ("saved_by_user_id") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "all_hands_notes_history_week_idx" ON "all_hands_notes_history" USING btree ("week_start","saved_at");
