CREATE TABLE "tinydeskinfo_concert_tag" (
	"video_id" varchar(11) NOT NULL,
	"tag" varchar(40) NOT NULL,
	"source" varchar(10) NOT NULL,
	"status" varchar(10) DEFAULT 'accepted' NOT NULL,
	"evidence" varchar(200),
	CONSTRAINT "tinydeskinfo_concert_tag_video_id_tag_source_pk" PRIMARY KEY("video_id","tag","source")
);
--> statement-breakpoint
ALTER TABLE "tinydeskinfo_concert_tag" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tinydeskinfo_concert" (
	"video_id" varchar(11) PRIMARY KEY NOT NULL,
	"type" varchar(20) NOT NULL,
	"type_source" varchar(10) NOT NULL,
	"artist_name" text,
	"group_size" varchar(10) DEFAULT 'unknown' NOT NULL,
	"instruments_complete" boolean DEFAULT false NOT NULL,
	"performed_on" date,
	"manual_fields" text[] DEFAULT '{}' NOT NULL,
	"input_hash" varchar(40) NOT NULL,
	"model" text,
	"tagged_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tinydeskinfo_concert" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tinydeskinfo_concert_tag" ADD CONSTRAINT "tinydeskinfo_concert_tag_video_id_tinydeskinfo_concert_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."tinydeskinfo_concert"("video_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tinydeskinfo_concert" ADD CONSTRAINT "tinydeskinfo_concert_video_id_tinydeskinfo_video_id_fk" FOREIGN KEY ("video_id") REFERENCES "public"."tinydeskinfo_video"("id") ON DELETE cascade ON UPDATE no action;