CREATE TABLE IF NOT EXISTS "game_details" (
	"game_id" uuid PRIMARY KEY NOT NULL,
	"summary" text,
	"release_date" date,
	"developers" text[] NOT NULL,
	"game_modes" jsonb NOT NULL,
	"perspectives" jsonb NOT NULL,
	"screenshots" jsonb NOT NULL,
	"trailer_video_id" varchar(11),
	"official_site_url" text,
	"steam_url" text,
	"similar_igdb_ids" integer[] NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "game_details" ADD CONSTRAINT "game_details_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
