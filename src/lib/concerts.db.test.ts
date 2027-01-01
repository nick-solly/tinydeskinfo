import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import {
  artistSites,
  concerts,
  concertTags,
  videos,
  type ConcertType,
} from "~/server/db/schema";
import { isLocalDatabase } from "../../scripts/tagger/safety";

// Never DATABASE_URL: on a developer's computer that is the production database.
const url = process.env.TEST_DATABASE_URL;
if (url && !isLocalDatabase(url)) {
  throw new Error("TEST_DATABASE_URL must be a local database");
}

let client: postgres.Sql;
const db = vi.hoisted((): { current: unknown } => ({ current: null }));
vi.mock("~/server/db", () => ({
  get db() {
    return db.current;
  },
}));

describe.skipIf(!url)("concerts", () => {
  beforeAll(async () => {
    client = postgres(url!);
    const database = drizzle(client, { schema: { concerts, videos } });
    db.current = database;
    await migrate(database, { migrationsFolder: "drizzle" });
    await database.delete(videos);
    await database.delete(artistSites);

    async function add(
      id: string,
      type: ConcertType | null,
      seen: string,
      performedOn?: string,
    ) {
      await database.insert(videos).values({
        id,
        title: `${id}: Tiny Desk Concert`,
        description: `About ${id}`,
        // Already 3 January in Berlin.
        publishedAt: new Date("2025-01-02T23:30:00Z"),
        updatedAt: new Date(seen),
      });
      if (!type) return;
      await database.insert(concerts).values({
        videoId: id,
        type,
        typeSource: "rule",
        artistName: `Artist ${id}`,
        performedOn,
        inputHash: "test",
        taggedAt: new Date(),
      });
    }
    // All dates are old, as if the refresh function had stopped.
    await add("desk", "desk", "2025-03-10T00:00:00Z");
    await add("archive", "archive", "2025-03-05T00:00:00Z", "2009-05-06");
    await add("not-seen", "desk", "2025-03-02T00:00:00Z");
    await add("clip", "clip", "2025-03-10T00:00:00Z");
    await add("duplicate", "duplicate", "2025-03-10T00:00:00Z");
    await add("untagged", null, "2025-03-10T00:00:00Z");

    await database.insert(concertTags).values([
      { videoId: "desk", tag: "piano", source: "text" },
      { videoId: "desk", tag: "piano", source: "image" },
      { videoId: "desk", tag: "jazz", source: "knowledge" },
      { videoId: "desk", tag: "rock", source: "knowledge" },
      { videoId: "desk", tag: "rock", source: "manual", status: "rejected" },
      { videoId: "desk", tag: "cello", source: "manual" },
    ]);
  });
  afterAll(() => client.end());

  test("returns only websites that are shown", async () => {
    const { getConcerts } = await import("~/lib/concerts");
    const values = { source: "model" as const, searchedAt: new Date() };
    await drizzle(client)
      .insert(artistSites)
      .values([
        {
          ...values,
          artistName: "Artist desk",
          url: "https://desk.example.com/",
          isShown: true,
        },
        {
          ...values,
          artistName: "Artist archive",
          url: "https://bets.example.com/",
          isShown: false,
        },
      ]);
    const rows = await getConcerts();
    expect(rows.map(({ id, website }) => [id, website])).toEqual([
      ["desk", "https://desk.example.com/"],
      ["archive", null],
    ]);
  });

  test("returns concerts that YouTube still returns, newest first", async () => {
    const { getConcerts } = await import("~/lib/concerts");
    const rows = await getConcerts();
    expect(rows.map(({ id, date }) => [id, date])).toEqual([
      ["desk", "2025-01-02"],
      ["archive", "2009-05-06"],
    ]);
  });

  test("returns each tag once, without the rejected ones", async () => {
    const { getConcerts } = await import("~/lib/concerts");
    const [desk, archive] = await getConcerts();
    expect(desk?.tags).toEqual(["cello", "jazz", "piano"]);
    expect(archive?.tags).toEqual([]);
  });

  test("returns the description of a visible concert only", async () => {
    const { getDescription } = await import("~/lib/concerts");
    expect(await getDescription("desk")).toBe("About desk");
    expect(await getDescription("clip")).toBeNull();
    expect(await getDescription("not-seen")).toBeNull();
    expect(await getDescription("missing")).toBeNull();
  });
});
