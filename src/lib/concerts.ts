import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { type Concert } from "~/lib/browse";
import { db } from "~/server/db";
import {
  artistSites,
  concerts,
  concertTags,
  videos,
  VISIBLE_TYPES,
} from "~/server/db/schema";

/** The refresh function sets updated_at each time YouTube returns the video. */
const lastSeen = sql`coalesce(${videos.updatedAt}, ${videos.createdAt})`;

const isVisible = and(
  inArray(concerts.type, [...VISIBLE_TYPES]),
  // Compared with the newest video, not with today. If refresh stops, nothing is hidden.
  sql`${lastSeen} > (select max(${lastSeen}) from ${videos}) - interval '7 days'`,
);

const date = sql<string>`coalesce(${concerts.performedOn}, (${videos.publishedAt} at time zone 'UTC')::date)::text`;

/** One tag can have several rows, one for each source. A person who rejects it has the last word. */
const tags = sql<string[]>`array(
  select ${concertTags.tag}::text from ${concertTags}
  where ${concertTags.videoId} = ${videos.id}
  group by ${concertTags.tag}
  having bool_and(${concertTags.status} = 'accepted')
  order by ${concertTags.tag}
)`;

/** Newest first. */
export async function getConcerts(): Promise<Concert[]> {
  console.log("Fetching concerts from DB");
  return db
    .select({
      id: videos.id,
      title: videos.title,
      artistName: concerts.artistName,
      viewCount: videos.viewCount,
      duration: videos.duration,
      date,
      groupSize: concerts.groupSize,
      instrumentsComplete: concerts.instrumentsComplete,
      tags,
      website: artistSites.url,
    })
    .from(videos)
    .innerJoin(concerts, eq(concerts.videoId, videos.id))
    .leftJoin(
      artistSites,
      and(eq(artistSites.artistName, concerts.artistName), artistSites.isShown),
    )
    .where(isVisible)
    .orderBy(desc(date), videos.id);
}

/** Null if there is no such concert, or if visitors cannot see it. */
export async function getDescription(id: string): Promise<string | null> {
  const [row] = await db
    .select({ description: videos.description })
    .from(videos)
    .innerJoin(concerts, eq(concerts.videoId, videos.id))
    .where(and(eq(videos.id, id), isVisible));
  return row?.description ?? null;
}
