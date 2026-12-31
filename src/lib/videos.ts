import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "~/server/db";
import { concerts, videos, VISIBLE_TYPES } from "~/server/db/schema";

export type VideoRow = {
  id: string;
  title: string;
  description: string;
  viewCount: number;
  duration: number;
  publishedAt: Date;
};

/** The refresh function sets updated_at each time YouTube returns the video. */
const lastSeen = sql`coalesce(${videos.updatedAt}, ${videos.createdAt})`;

export async function getVideos(): Promise<VideoRow[]> {
  console.log("Fetching videos from DB");
  return db
    .select({
      id: videos.id,
      title: videos.title,
      description: videos.description,
      viewCount: videos.viewCount,
      duration: videos.duration,
      publishedAt: videos.publishedAt,
    })
    .from(videos)
    .innerJoin(concerts, eq(concerts.videoId, videos.id))
    .where(
      and(
        inArray(concerts.type, [...VISIBLE_TYPES]),
        // Compared with the newest video, not with today. If refresh stops, nothing is hidden.
        sql`${lastSeen} > (select max(${lastSeen}) from ${videos}) - interval '7 days'`,
      ),
    )
    .orderBy(desc(videos.publishedAt));
}
