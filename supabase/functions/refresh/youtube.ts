import type google from "@googleapis/youtube";
import type { videos } from "db/schema.ts";

type YouTube = google.youtube_v3.Youtube;
type Row = typeof videos.$inferInsert;

/** The most that YouTube accepts in one request. */
const MAX_ITEMS = 50;

/**
 * Every public video of NPR Music, as rows for `saveVideos`. Each video is there once.
 *
 * Asks for the videos in the playlist and for the stored videos by their ids. So a stored video only
 * counts as gone when YouTube does not return it by its own id.
 */
export async function fetchVideos(
  youtube: YouTube,
  storedIds: string[],
  refreshedAt: Date,
): Promise<Row[]> {
  const playlistId = await findUploadPlaylist(youtube);
  const playlistIds = await listPlaylist(youtube, playlistId);
  const ids = [...new Set([...playlistIds, ...storedIds])];

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += MAX_ITEMS) {
    chunks.push(ids.slice(i, i + MAX_ITEMS));
  }
  console.log(`       - ${ids.length} videos by id`);
  const videos = await Promise.all(
    chunks.map((chunk) => listVideos(youtube, chunk)),
  );
  return (
    videos
      .flat()
      // The playlist has only public videos, but a stored id can now be unlisted or private.
      .filter((video) => video.status?.privacyStatus === "public")
      .map((video) => toRow(video, refreshedAt))
  );
}

async function findUploadPlaylist(youtube: YouTube) {
  const { data } = await youtube.channels.list({
    part: ["contentDetails"],
    forHandle: "@nprmusic",
  });
  const id = data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!id) throw new Error("Could not find the upload playlist");
  return id;
}

/** The ids of all videos in the playlist. */
async function listPlaylist(youtube: YouTube, playlistId: string) {
  const ids: string[] = [];
  let pageToken: string | undefined;
  let page = 1;
  do {
    console.log(`       - page ${page}`);
    const {
      data,
    }: { data: google.youtube_v3.Schema$PlaylistItemListResponse } =
      await youtube.playlistItems.list({
        part: ["snippet"],
        playlistId,
        maxResults: MAX_ITEMS,
        ...(pageToken ? { pageToken } : {}),
      });
    if (!data.items) {
      throw new Error("YouTube sent no items for the upload playlist");
    }
    ids.push(...data.items.map((item) => item.snippet?.resourceId?.videoId!));
    pageToken = data.nextPageToken ?? undefined;
    page++;
  } while (pageToken);
  return ids;
}

async function listVideos(youtube: YouTube, ids: string[]) {
  const { data } = await youtube.videos.list({
    part: ["statistics", "snippet", "contentDetails", "status"],
    id: ids,
  });
  if (data.items) return data.items;
  // A request with only deleted videos may get no `items`. That must not stop every run.
  if (data.pageInfo?.totalResults === 0) return [];
  throw new Error("YouTube sent no items for a list of videos");
}

/** The return type makes the type check refuse a field that the table does not have. */
function toRow(video: google.youtube_v3.Schema$Video, refreshedAt: Date): Row {
  return {
    id: video.id!,
    title: video.snippet?.title!,
    description: video.snippet?.description || "",
    publishedAt: new Date(video.snippet?.publishedAt!),
    viewCount: Number(video.statistics?.viewCount || 0),
    likeCount: Number(video.statistics?.likeCount || 0),
    favouriteCount: Number(video.statistics?.favoriteCount || 0),
    commentCount: Number(video.statistics?.commentCount || 0),
    duration: toSeconds(video.contentDetails?.duration || "PT0S"),
    // Shows when YouTube last returned the video. The page and the deletion in save.ts use it.
    updatedAt: refreshedAt,
  };
}

/** YouTube writes 1 hour and 5 seconds as "PT1H5S", and 1 day and 2 hours as "P1DT2H". */
function toSeconds(duration: string) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    duration,
  );
  if (!match) return 0;
  const [days, hours, minutes, seconds] = match
    .slice(1)
    .map((value) => Number(value ?? 0));
  return ((days * 24 + hours) * 60 + minutes) * 60 + seconds;
}
