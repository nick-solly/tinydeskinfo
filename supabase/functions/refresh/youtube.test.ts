import { describe, expect, test } from "vitest";

import { fetchVideos } from "./youtube.ts";

const NOW = new Date("2026-06-01T12:00:00Z");

/** A public video as YouTube returns it. */
function video(id: string, values: Record<string, unknown> = {}) {
  return {
    id,
    snippet: { title: `Title of ${id}`, publishedAt: "2025-01-02T12:00:00Z" },
    status: { privacyStatus: "public" },
    ...values,
  };
}

/** A YouTube client for one channel. Like YouTube, it returns at most 50 items for each request. */
function fakeYouTube(
  playlist: string[],
  videos: ReturnType<typeof video>[],
): Parameters<typeof fetchVideos>[0] {
  const client = {
    channels: {
      list: async () => ({
        data: {
          items: [
            { contentDetails: { relatedPlaylists: { uploads: "uploads" } } },
          ],
        },
      }),
    },
    playlistItems: {
      list: async ({ pageToken = "0", maxResults = 5 }) => {
        const start = Number(pageToken);
        const end = start + Math.min(maxResults, 50);
        return {
          data: {
            items: playlist
              .slice(start, end)
              .map((videoId) => ({ snippet: { resourceId: { videoId } } })),
            nextPageToken: end < playlist.length ? String(end) : undefined,
          },
        };
      },
    },
    videos: {
      list: async ({ id }: { id: string[] }) => {
        if (id.length > 50) throw new Error("Too many ids in one request");
        const items = videos.filter((item) => id.includes(item.id));
        return items.length > 0
          ? { data: { items, pageInfo: { totalResults: items.length } } }
          : { data: { pageInfo: { totalResults: 0 } } };
      },
    },
  };
  return client as never;
}

async function fetchIds(
  playlist: string[],
  videos: ReturnType<typeof video>[],
  stored: string[] = [],
) {
  const rows = await fetchVideos(fakeYouTube(playlist, videos), stored, NOW);
  return rows.map(({ id }) => id);
}

describe("fetchVideos", () => {
  test("returns a complete row for each video", async () => {
    const full = video("a", {
      snippet: {
        title: "Mitski: Tiny Desk Concert",
        description: "Set list",
        publishedAt: "2025-01-02T12:00:00Z",
      },
      statistics: {
        viewCount: "1000",
        likeCount: "200",
        favoriteCount: "30",
        commentCount: "4",
      },
      contentDetails: { duration: "PT1H2M3S" },
    });
    expect(await fetchVideos(fakeYouTube(["a"], [full]), [], NOW)).toEqual([
      {
        id: "a",
        title: "Mitski: Tiny Desk Concert",
        description: "Set list",
        publishedAt: new Date("2025-01-02T12:00:00Z"),
        viewCount: 1000,
        likeCount: 200,
        favouriteCount: 30,
        commentCount: 4,
        duration: 3723,
        updatedAt: NOW,
      },
    ]);
  });

  test("uses 0 and an empty text for values that YouTube leaves out", async () => {
    const [row] = await fetchVideos(fakeYouTube(["a"], [video("a")]), [], NOW);
    expect(row).toMatchObject({
      description: "",
      viewCount: 0,
      likeCount: 0,
      favouriteCount: 0,
      commentCount: 0,
      duration: 0,
    });
  });

  test.each([
    ["PT45S", 45],
    ["PT13M", 780],
    ["PT1H0M5S", 3605],
    ["P1DT2H", 93_600],
    ["P2D", 172_800],
    ["P0D", 0],
  ])("reads the length %s as %i seconds", async (duration, seconds) => {
    const youtube = fakeYouTube(
      ["a"],
      [video("a", { contentDetails: { duration } })],
    );
    const [row] = await fetchVideos(youtube, [], NOW);
    expect(row?.duration).toBe(seconds);
  });

  test("reads every page of the playlist", async () => {
    const ids = Array.from({ length: 120 }, (_, index) => `video-${index}`);
    const videos = ids.map((id) => video(id));
    expect(await fetchIds(ids, videos)).toEqual(ids);
  });

  test("also asks for stored videos that are not in the playlist", async () => {
    const videos = [video("new"), video("stored"), video("both")];
    expect(await fetchIds(["new", "both"], videos, ["stored", "both"])).toEqual(
      ["new", "stored", "both"],
    );
  });

  test("returns a video once if the playlist has it twice", async () => {
    expect(await fetchIds(["a", "a"], [video("a")])).toEqual(["a"]);
  });

  test("leaves out videos that are not public", async () => {
    const videos = [
      video("public"),
      video("private", { status: { privacyStatus: "private" } }),
      video("unlisted", { status: { privacyStatus: "unlisted" } }),
    ];
    const ids = videos.map(({ id }) => id);
    expect(await fetchIds(["public"], videos, ids)).toEqual(["public"]);
  });

  test("accepts an answer without items when all its videos are deleted", async () => {
    const ids = Array.from({ length: 50 }, (_, index) => `video-${index}`);
    const videos = ids.map((id) => video(id));
    expect(await fetchIds(ids, videos, ["deleted"])).toEqual(ids);
  });

  test("stops if YouTube sends no items and does not say that there are none", async () => {
    const youtube = fakeYouTube(["a"], []);
    youtube.videos.list = (async () => ({ data: {} })) as never;
    await expect(fetchVideos(youtube, [], NOW)).rejects.toThrow(
      "YouTube sent no items for a list of videos",
    );
  });

  test("stops if the channel has no upload playlist", async () => {
    const youtube = fakeYouTube(["a"], [video("a")]);
    youtube.channels.list = (async () => ({ data: {} })) as never;
    await expect(fetchVideos(youtube, [], NOW)).rejects.toThrow(
      "Could not find the upload playlist",
    );
  });
});
