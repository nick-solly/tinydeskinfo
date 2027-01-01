// Example model schema from the Drizzle docs
// https://orm.drizzle.team/docs/sql-schema-declaration

import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgTableCreator,
  primaryKey,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * This is an example of how to use the multi-project schema feature of Drizzle ORM. Use the same
 * database instance for multiple projects.
 *
 * @see https://orm.drizzle.team/docs/goodies#multi-project-schema
 */
export const createTable = pgTableCreator((name) => `tinydeskinfo_${name}`);

export const videos = createTable("video", {
  id: varchar("id", { length: 11 }).primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description").notNull().default(""),
  publishedAt: timestamp("published_at", { withTimezone: true }).notNull(),
  viewCount: integer("view_count").notNull().default(0),
  likeCount: integer("like_count").notNull().default(0),
  favouriteCount: integer("favourite_count").notNull().default(0),
  commentCount: integer("comment_count").notNull().default(0),
  duration: integer("duration").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .default(sql`CURRENT_TIMESTAMP`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).$onUpdate(
    () => new Date(),
  ),
});

/** Types that visitors can see. */
export const VISIBLE_TYPES = [
  "desk",
  "home",
  "festival",
  "family_hour",
  "international",
  "archive",
] as const;

export const CONCERT_TYPES = [
  ...VISIBLE_TYPES,
  "duplicate",
  "compilation",
  "talk",
  "clip",
] as const;

export const GROUP_SIZES = [
  "solo",
  "duo",
  "small",
  "large",
  "unknown",
] as const;

export type ConcertType = (typeof CONCERT_TYPES)[number];
export type GroupSize = (typeof GROUP_SIZES)[number];

/**
 * One row for each video with "tiny desk" in its title. Only the tagger writes here.
 *
 * Row-level security keeps the table out of Supabase's public API. The app connects as the owner,
 * so it can still read everything.
 */
export const concerts = createTable("concert", {
  videoId: varchar("video_id", { length: 11 })
    .primaryKey()
    .references(() => videos.id, { onDelete: "cascade" }),
  type: varchar("type", { length: 20, enum: CONCERT_TYPES }).notNull(),
  typeSource: varchar("type_source", {
    length: 10,
    enum: ["rule", "model", "manual"],
  }).notNull(),
  artistName: text("artist_name"),
  groupSize: varchar("group_size", { length: 10, enum: GROUP_SIZES })
    .notNull()
    .default("unknown"),
  instrumentsComplete: boolean("instruments_complete").notNull().default(false),
  /** Set only when the concert date differs from the upload date. */
  performedOn: date("performed_on", { mode: "string" }),
  /**
   * Fields that a person corrected, with their names in this file, such as "artistName". The tagger
   * never changes them.
   */
  manualFields: text("manual_fields").array().notNull().default([]),
  inputHash: varchar("input_hash", { length: 40 }).notNull(),
  model: text("model"),
  /** The input that the model saw for the vibes. Null means that the next run must ask. */
  vibeHash: varchar("vibe_hash", { length: 40 }),
  taggedAt: timestamp("tagged_at", { withTimezone: true }).notNull(),
}).enableRLS();

export const concertTags = createTable(
  "concert_tag",
  {
    videoId: varchar("video_id", { length: 11 }).notNull(),
    /** An id from src/lib/vocabulary.ts. */
    tag: varchar("tag", { length: 40 }).notNull(),
    source: varchar("source", {
      length: 10,
      enum: ["text", "image", "knowledge", "manual"],
    }).notNull(),
    /** Only manual rows can be "rejected". */
    status: varchar("status", { length: 10, enum: ["accepted", "rejected"] })
      .notNull()
      .default("accepted"),
    evidence: varchar("evidence", { length: 200 }),
  },
  (table) => [
    primaryKey({ columns: [table.videoId, table.tag, table.source] }),
    // The generated name is longer than the 63 characters that Postgres keeps.
    foreignKey({
      name: "tinydeskinfo_concert_tag_video_id_fk",
      columns: [table.videoId],
      foreignColumns: [concerts.videoId],
    }).onDelete("cascade"),
  ],
).enableRLS();

/**
 * The website of each artist: one row for each artist name that the tagger searched, or that a person
 * set. Without a row, the artist was not searched yet.
 */
export const artistSites = createTable(
  "artist_site",
  {
    /** The same text as in `concerts`, where it is not unique. So there is no foreign key. */
    artistName: text("artist_name").primaryKey(),
    /** Null if there is no website. */
    url: text("url"),
    /** A link that is not shown stays here, because a later check can accept it. */
    isShown: boolean("is_shown").notNull().default(false),
    /** The tagger never changes a manual row. */
    source: varchar("source", {
      length: 10,
      enum: ["model", "manual"],
    }).notNull(),
    /** Why, in a few words. */
    note: text("note"),
    searchedAt: timestamp("searched_at", { withTimezone: true }).notNull(),
    /** When the page was last checked. */
    checkedAt: timestamp("checked_at", { withTimezone: true }),
  },
  (table) => [
    check(
      "tinydeskinfo_artist_site_shown_has_url",
      sql`${table.url} IS NOT NULL OR NOT ${table.isShown}`,
    ),
  ],
).enableRLS();
