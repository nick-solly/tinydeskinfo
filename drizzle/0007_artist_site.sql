CREATE TABLE "tinydeskinfo_artist_site" (
	"artist_name" text PRIMARY KEY NOT NULL,
	"url" text,
	"is_shown" boolean DEFAULT false NOT NULL,
	"source" varchar(10) NOT NULL,
	"note" text,
	"searched_at" timestamp with time zone NOT NULL,
	"checked_at" timestamp with time zone,
	CONSTRAINT "tinydeskinfo_artist_site_shown_has_url" CHECK ("tinydeskinfo_artist_site"."url" IS NOT NULL OR NOT "tinydeskinfo_artist_site"."is_shown")
);
--> statement-breakpoint
ALTER TABLE "tinydeskinfo_artist_site" ENABLE ROW LEVEL SECURITY;