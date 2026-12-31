import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { concerts, videos, type ConcertType } from "~/server/db/schema";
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

describe.skipIf(!url)("getVideos", () => {
  beforeAll(async () => {
    client = postgres(url!);
    const database = drizzle(client, { schema: { concerts, videos } });
    db.current = database;
    await migrate(database, { migrationsFolder: "drizzle" });
    await database.delete(videos);

    async function add(id: string, type: ConcertType | null, seen: string) {
      await database.insert(videos).values({
        id,
        title: `${id}: Tiny Desk Concert`,
        publishedAt: new Date("2025-01-02T12:00:00Z"),
        updatedAt: new Date(seen),
      });
      if (!type) return;
      await database.insert(concerts).values({
        videoId: id,
        type,
        typeSource: "rule",
        inputHash: "test",
        taggedAt: new Date(),
      });
    }
    // All dates are old, as if the refresh function had stopped.
    await add("desk", "desk", "2025-03-10T00:00:00Z");
    await add("archive", "archive", "2025-03-05T00:00:00Z");
    await add("not-seen", "desk", "2025-03-02T00:00:00Z");
    await add("clip", "clip", "2025-03-10T00:00:00Z");
    await add("duplicate", "duplicate", "2025-03-10T00:00:00Z");
    await add("untagged", null, "2025-03-10T00:00:00Z");
  });
  afterAll(() => client.end());

  test("returns concerts that YouTube still returns", async () => {
    const { getVideos } = await import("~/lib/videos");
    const ids = (await getVideos()).map((video) => video.id);
    expect(ids.sort()).toEqual(["archive", "desk"]);
  });
});
