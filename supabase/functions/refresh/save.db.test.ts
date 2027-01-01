import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";

import { isLocalDatabase } from "../../../scripts/tagger/safety.ts";
import {
  concerts,
  concertTags,
  videos,
} from "../../../src/server/db/schema.ts";
import { saveVideos } from "./save.ts";

// Never DATABASE_URL: on a developer's computer that is the production database.
const url = process.env.TEST_DATABASE_URL;
if (url && !isLocalDatabase(url)) {
  throw new Error("TEST_DATABASE_URL must be a local database");
}

const NOW = new Date("2026-06-01T12:00:00Z");

function daysAgo(days: number) {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
}

function videoId(n: number) {
  return `video-${String(n).padStart(5, "0")}`;
}

/** A row as youtube.ts makes it from a YouTube answer. */
function row(n: number, values: Partial<typeof videos.$inferInsert> = {}) {
  return {
    id: videoId(n),
    title: `Video ${n}`,
    publishedAt: new Date("2025-01-02T12:00:00Z"),
    updatedAt: NOW,
    ...values,
  };
}

/** The rows for the videos with the numbers 1 to `length`. */
function rowsUpTo(length: number) {
  return Array.from({ length }, (_, i) => row(i + 1));
}

describe.skipIf(!url)("saveVideos with a database", () => {
  let client: ReturnType<typeof postgres>;
  let db: PostgresJsDatabase;

  beforeAll(async () => {
    client = postgres(url!, { prepare: false });
    db = drizzle(client);
    await migrate(db, { migrationsFolder: "drizzle" });
  });
  afterAll(() => client.end());
  beforeEach(async () => {
    // eslint-disable-next-line drizzle/enforce-delete-with-where -- local test database
    await db.delete(videos);
  });

  async function store(numbers: number[], updatedAt: Date | null) {
    await db.insert(videos).values(numbers.map((n) => row(n, { updatedAt })));
  }

  async function addConcert(n: number) {
    await db.insert(concerts).values({
      videoId: videoId(n),
      type: "desk",
      typeSource: "manual",
      inputHash: "",
      taggedAt: NOW,
    });
    await db
      .insert(concertTags)
      .values({ videoId: videoId(n), tag: "cello", source: "manual" });
  }

  async function storedVideos() {
    const found = await db
      .select({
        id: videos.id,
        title: videos.title,
        updatedAt: videos.updatedAt,
      })
      .from(videos);
    return found.sort((a, b) => a.id.localeCompare(b.id));
  }

  async function storedIds() {
    return (await storedVideos()).map((video) => video.id);
  }

  test("updates a returned video and adds a new one", async () => {
    await store([1], daysAgo(1));
    const result = await saveVideos(
      db,
      [row(1, { title: "New title" }), row(2)],
      NOW,
    );
    expect(result).toEqual({ stored: 1, tooShort: false, deleted: 0 });
    expect(await storedVideos()).toEqual([
      { id: videoId(1), title: "New title", updatedAt: NOW },
      { id: videoId(2), title: "Video 2", updatedAt: NOW },
    ]);
  });

  test.each([
    ["31 days old", daysAgo(31), true],
    ["29 days old", daysAgo(29), false],
    ["never refreshed", null, true],
  ])(
    "a video that was not returned and is %s: deleted is %s",
    async (_age, updatedAt, gone) => {
      const returned = rowsUpTo(9);
      await db.insert(videos).values(returned);
      await store([10], updatedAt);
      await addConcert(10);

      const result = await saveVideos(db, returned, NOW);

      expect(result.deleted).toBe(gone ? 1 : 0);
      expect((await storedIds()).includes(videoId(10))).toBe(!gone);
      expect(await db.select().from(concerts)).toHaveLength(gone ? 0 : 1);
      expect(await db.select().from(concertTags)).toHaveLength(gone ? 0 : 1);
    },
  );

  test("after a stop of 40 days, deletes only the video that was not returned", async () => {
    await store([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], daysAgo(40));
    const result = await saveVideos(db, rowsUpTo(9), NOW);
    expect(result).toEqual({ stored: 10, tooShort: false, deleted: 1 });
    expect(await storedIds()).toEqual(rowsUpTo(9).map((video) => video.id));
  });

  test("changes nothing when fewer than 90% are returned", async () => {
    await store([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], daysAgo(40));
    const before = await storedVideos();
    const result = await saveVideos(db, rowsUpTo(8), NOW);
    expect(result).toEqual({ stored: 10, tooShort: true, deleted: 0 });
    expect(await storedVideos()).toEqual(before);
  });

  test("changes nothing when a later part of the upsert fails", async () => {
    // Video 1 would be updated by the first part, and video 2000 deleted.
    await store([1, 2000], daysAgo(40));
    const before = await storedVideos();
    const rows = [...rowsUpTo(1000), row(1001, { title: "x".repeat(256) })];

    await expect(saveVideos(db, rows, NOW)).rejects.toMatchObject({
      cause: { message: expect.stringContaining("value too long") },
    });
    expect(await storedVideos()).toEqual(before);
  });
});
