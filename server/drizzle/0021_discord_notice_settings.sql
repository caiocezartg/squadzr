CREATE TABLE IF NOT EXISTS "discord_notice_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"enabled" boolean NOT NULL,
	"locale" text NOT NULL,
	"dm_channel_id" text NOT NULL,
	"disabled_at" timestamp with time zone,
	"disabled_reason" text,
	CONSTRAINT "discord_notice_settings_locale_in_enum" CHECK ("discord_notice_settings"."locale" IN ('en', 'pt-BR')),
	CONSTRAINT "discord_notice_settings_disabled_reason_in_enum" CHECK ("discord_notice_settings"."disabled_reason" IN ('user', 'refused')),
	CONSTRAINT "discord_notice_settings_disabled_stated" CHECK ("discord_notice_settings"."enabled" = ("discord_notice_settings"."disabled_at" IS NULL) AND "discord_notice_settings"."enabled" = ("discord_notice_settings"."disabled_reason" IS NULL))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "discord_notice_settings" ADD CONSTRAINT "discord_notice_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
