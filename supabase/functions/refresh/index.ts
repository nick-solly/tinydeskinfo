// Follow this setup guide to integrate the Deno language server with your editor:
// https://deno.land/manual/getting_started/setup_your_environment
// This enables autocomplete, go to definition, etc.

// Setup type definitions for built-in Supabase Runtime APIs
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import google from "@googleapis/youtube";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { videos } from "db/schema.ts";
import { saveVideos } from "./save.ts";

const connectionString = Deno.env.get("DATABASE_URL")!;

Deno.serve(async (req) => {
  console.log("Step 1 - Authenticating");

  const googleApiKey = Deno.env.get("GOOGLE_API_KEY");

  if (!googleApiKey) {
    return new Response(JSON.stringify({ error: "Missing GOOGLE_API_KEY" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const youtube = google.youtube({
    version: "v3",
    auth: googleApiKey,
  });

  console.log("Step 2 - Get Upload Playlist");

  const res = await youtube.channels.list({
    part: ["contentDetails"],
    forHandle: "@nprmusic",
  });

  const uploadPlaylistId =
    res.data.items?.[0].contentDetails?.relatedPlaylists?.uploads;

  if (!uploadPlaylistId) {
    return new Response(
      JSON.stringify({ error: "Could not find upload playlist" }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }

  console.log("Step 3 - Fetch Videos");

  async function fetchVideos(
    uploadPlaylistId: string,
    nextPageToken: string | null | undefined,
  ) {
    const resp = await youtube.playlistItems.list({
      part: ["snippet"],
      playlistId: uploadPlaylistId,
      maxResults: 50,
      ...(nextPageToken ? { pageToken: nextPageToken } : {}),
    });

    if (!resp.data.items) {
      throw new Error("YouTube sent no items for the upload playlist");
    }

    return {
      items: resp.data.items,
      nextPageToken: resp.data.nextPageToken,
    };
  }

  const playlistItems: google.youtube_v3.Schema$PlaylistItem[] = [];
  let nextPageToken = null;
  let items;
  let i = 0;

  do {
    console.log(`       - page ${i + 1}`);
    ({ items, nextPageToken } = await fetchVideos(
      uploadPlaylistId,
      nextPageToken,
    ));
    playlistItems.push(...items);
    i++;
  } while (nextPageToken);

  const playlistIds = playlistItems.map(
    (video) => video.snippet?.resourceId?.videoId!,
  );

  const client = postgres(connectionString, { prepare: false });
  try {
    return await refresh(youtube, drizzle(client), playlistIds);
  } finally {
    await client.end();
  }
});

/**
 * Fetches the playlist videos and the stored videos by their ids, and saves them. So a stored video
 * only counts as gone when YouTube does not return it by its own id.
 */
async function refresh(
  youtube: google.youtube_v3.Youtube,
  db: PostgresJsDatabase,
  playlistIds: string[],
) {
  console.log("Step 4 - Fetch Statistics");

  function chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }

  const stored = await db.select({ id: videos.id }).from(videos);
  const videoIds = [
    ...new Set([...playlistIds, ...stored.map((video) => video.id)]),
  ];
  const videoIdChunks = chunkArray(videoIds, 50);

  const videoStatsPromises = videoIdChunks.map((chunk) =>
    youtube.videos.list({
      part: ["statistics", "snippet", "contentDetails", "status"],
      id: chunk,
    }),
  );

  const videoStatsResponses = await Promise.all(videoStatsPromises);
  const videoStats = videoStatsResponses
    .map((response) => {
      if (response.data.items) return response.data.items;
      // A request with only deleted videos may get no `items`. That must not stop every run.
      if (response.data.pageInfo?.totalResults === 0) return [];
      throw new Error("YouTube sent no items for a list of videos");
    })
    .flat()
    // The playlist has only public videos, but a stored id can now be unlisted or private.
    .filter((video) => video.status?.privacyStatus === "public");

  const durationToSeconds = (duration: string) => {
    const match = duration.match(/PT(\d+H)?(\d+M)?(\d+S)?/);
    if (!match) return 0;
    const hours = parseInt(match[1] || "0");
    const minutes = parseInt(match[2] || "0");
    const seconds = parseInt(match[3] || "0");
    return hours * 3600 + minutes * 60 + seconds;
  };

  const refreshedAt = new Date();

  const dataForUpsert = videoStats.map((video) => ({
    id: video.id!,
    title: video.snippet?.title!,
    description: video.snippet?.description || "",
    publishedAt: new Date(video.snippet?.publishedAt!),
    viewCount: Number(video.statistics?.viewCount || 0),
    likeCount: Number(video.statistics?.likeCount || 0),
    favouriteCount: Number(video.statistics?.favoriteCount || 0),
    commentCount: Number(video.statistics?.commentCount || 0),
    duration: durationToSeconds(video.contentDetails?.duration || "PT0S"),
    // Shows when YouTube last returned the video. The page and the deletion below use it.
    updatedAt: refreshedAt,
  }));

  console.log("Step 5 - Save Data");

  const result = await saveVideos(db, dataForUpsert, refreshedAt);

  if (result.tooShort) {
    const error = `YouTube returned ${dataForUpsert.length} videos, but ${result.stored} are stored. Nothing was changed.`;
    console.error(error);
    return new Response(JSON.stringify({ error }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
  console.log(`       - deleted ${result.deleted} videos`);

  console.log("Step 6 - Revalidate Cache");

  const revalidateUrl = Deno.env.get("REVALIDATE_URL");
  const revalidateSecret = Deno.env.get("REVALIDATE_SECRET");

  if (revalidateUrl && revalidateSecret) {
    const revalidateResp = await fetch(revalidateUrl, {
      method: "POST",
      headers: { Authorization: `Bearer ${revalidateSecret}` },
    });
    if (!revalidateResp.ok) {
      console.error(
        `Revalidate failed: ${revalidateResp.status} ${await revalidateResp.text()}`,
      );
    }
  } else {
    console.warn("REVALIDATE_URL or REVALIDATE_SECRET not set — skipping");
  }

  console.log("Done");

  return new Response("SUCCESS", {
    headers: { "Content-Type": "application/json" },
  });
}
