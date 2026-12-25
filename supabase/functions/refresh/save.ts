import { isNull, lt, or, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { videos } from "db/schema.ts";
import { DELETE_AFTER_DAYS, isListTooShort } from "./limits.ts";

/**
 * Saves the videos that YouTube returned, and deletes the ones that it has not returned for too long.
 * All in one transaction: if a part failed in every run, the other parts would keep the newest
 * `updated_at` fresh, and nobody would see that the failed part gets old.
 */
export function saveVideos(
  db: PostgresJsDatabase,
  rows: (typeof videos.$inferInsert)[],
  refreshedAt: Date,
) {
  return db.transaction(async (tx) => {
    const stored = await tx.$count(videos);
    if (isListTooShort(rows.length, stored)) {
      return { stored, tooShort: true, deleted: 0 };
    }

    for (let i = 0; i < rows.length; i += 1000) {
      const upsertChunk = rows.slice(i, i + 1000);
      console.log(`       - upserting ${upsertChunk.length} videos`);
      await tx
        .insert(videos)
        .values(upsertChunk)
        .onConflictDoUpdate({
          target: videos.id,
          // TODO: https://github.com/drizzle-team/drizzle-orm/issues/1728
          set: {
            title: sql`excluded.title`,
            description: sql`excluded.description`,
            publishedAt: sql`excluded.published_at`,
            viewCount: sql`excluded.view_count`,
            likeCount: sql`excluded.like_count`,
            favouriteCount: sql`excluded.favourite_count`,
            commentCount: sql`excluded.comment_count`,
            duration: sql`excluded.duration`,
            updatedAt: sql`excluded.updated_at`,
          },
        });
    }

    const oldest = new Date(
      refreshedAt.getTime() - DELETE_AFTER_DAYS * 24 * 60 * 60 * 1000,
    );
    // After the upsert, NULL means that YouTube did not return the video and never refreshed it.
    const deleted = await tx
      .delete(videos)
      .where(or(lt(videos.updatedAt, oldest), isNull(videos.updatedAt)))
      .returning({ id: videos.id });
    return { stored, tooShort: false, deleted: deleted.length };
  });
}
