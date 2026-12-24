import { db } from "~/server/db";
import { unstable_cache } from "next/cache";
import { desc, ilike } from "drizzle-orm";
import { videos } from "~/server/db/schema";

export type VideoRow = {
  id: string;
  title: string;
  description: string;
  viewCount: number;
  duration: number;
  publishedAt: Date;
};

export const VIDEOS_CACHE_TAG = "videos";

const getCachedVideos = unstable_cache(
  async () => {
    console.log("Fetching videos from DB");
    return db.query.videos.findMany({
      columns: {
        id: true,
        title: true,
        description: true,
        viewCount: true,
        duration: true,
        publishedAt: true,
      },
      where: ilike(videos.title, "%tiny desk%"),
      orderBy: [desc(videos.publishedAt)],
    });
  },
  ["videos"],
  { tags: [VIDEOS_CACHE_TAG] },
);

export async function getVideos(): Promise<VideoRow[]> {
  const rows = await getCachedVideos();
  // unstable_cache stores JSON, so on a cache hit publishedAt is a string, whatever its type says.
  return rows.map((row) => ({
    ...row,
    publishedAt: new Date(row.publishedAt),
  }));
}
