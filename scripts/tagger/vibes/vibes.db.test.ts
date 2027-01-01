import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";

import {
  concerts,
  concertTags,
  videos,
  type ConcertType,
} from "../../../src/server/db/schema.ts";
import type { AnswerTag } from "../answer.ts";
import type { ModelReply, ModelRequest } from "../model.ts";
import { fromKey } from "../requests.ts";
import { isLocalDatabase } from "../safety.ts";
import { connect, saveCorrection } from "../store.ts";
import { findVibes, type VibeOptions } from "./run.ts";
import { loadVibeConcerts, vibeKey } from "./store.ts";

// Never DATABASE_URL: on a developer's computer that is the production database.
const url = process.env.TEST_DATABASE_URL;
if (url && !isLocalDatabase(url)) {
  throw new Error("TEST_DATABASE_URL must be a local database");
}

const OPTIONS: VibeOptions = {
  model: "claude-haiku-5-5",
  write: true,
  all: false,
  scheduled: false,
};
const ID = "video-00001";

const vibe = (tag: string, source: AnswerTag["source"] = "text") => ({
  tag,
  source,
  evidence: "evidence",
});

const reply = (key: string, vibes: AnswerTag[]) =>
  ({
    key,
    message: {
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify({ vibes }) }],
    },
  }) as ModelReply;

describe.skipIf(!url)("vibes with a database", () => {
  let connection: ReturnType<typeof connect>;
  let asked: string[];
  let pending: ModelReply[];
  let beforeReply: () => Promise<unknown>;

  beforeAll(async () => {
    connection = connect(url!);
    await migrate(connection.db, { migrationsFolder: "drizzle" });
  });
  afterAll(() => connection.close());
  beforeEach(async () => {
    asked = [];
    pending = [];
    beforeReply = async () => undefined;
    // eslint-disable-next-line drizzle/enforce-delete-with-where -- local test database
    await connection.db.delete(videos);
  });

  async function addConcerts(ids: string[], type: ConcertType = "desk") {
    await connection.db.insert(videos).values(
      ids.map((id) => ({
        id,
        title: "Olivia Dean: Tiny Desk Concert",
        publishedAt: new Date("2025-01-02"),
      })),
    );
    await connection.db.insert(concerts).values(
      ids.map((videoId) => ({
        videoId,
        type,
        typeSource: "rule" as const,
        artistName: "Olivia Dean",
        inputHash: "hash",
        taggedAt: new Date(),
      })),
    );
  }

  /** A concert without an answer here gets "calm". */
  function run(
    answers: Record<string, AnswerTag[] | "fail"> = {},
    options: Partial<VibeOptions> = {},
  ) {
    async function* ask(_count: number, requests: AsyncIterable<ModelRequest>) {
      for await (const { key } of requests) {
        const { videoId } = fromKey(key);
        asked.push(videoId);
        await beforeReply();
        const answer = answers[videoId] ?? [vibe("calm")];
        yield answer === "fail"
          ? { key, error: "overloaded" }
          : reply(key, answer);
      }
    }
    return findVibes(
      {
        db: connection.db,
        collectPending: async function* () {
          yield* pending;
        },
        ask,
      },
      { ...OPTIONS, ...options },
    );
  }

  const loadTags = async () =>
    (await connection.db.select().from(concertTags))
      .map(({ tag, source, status }) => `${tag}/${source}/${status}`)
      .sort();

  test("saves the vibes, asks only once, and keeps the other tags", async () => {
    await addConcerts([ID]);
    await connection.db.insert(concertTags).values([
      { videoId: ID, tag: "rock", source: "knowledge" },
      { videoId: ID, tag: "cello", source: "image" },
    ]);
    const { report, ok } = await run({
      [ID]: [vibe("calm"), vibe("tender", "knowledge")],
    });
    expect(ok).toBe(true);
    expect(report).toContain(
      "Olivia Dean: Tiny Desk Concert: Calm (text: evidence), Tender (knowledge: evidence)",
    );
    const tags = [
      "calm/text/accepted",
      "cello/image/accepted",
      "rock/knowledge/accepted",
      "tender/knowledge/accepted",
    ];
    expect(await loadTags()).toEqual(tags);

    await run();
    expect(asked).toEqual([ID]);
    expect(await loadTags()).toEqual(tags);
  });

  test("a concert without a vibe is not asked again", async () => {
    await addConcerts([ID]);
    const { report } = await run({ [ID]: [] });
    expect(report).toContain("1 concerts have no vibe");
    await run();
    expect(asked).toEqual([ID]);
  });

  test("asks only for concerts that visitors can see", async () => {
    await addConcerts(["video-00002"], "clip");
    await addConcerts(["video-00003"], "duplicate");
    await connection.db.insert(videos).values({
      id: "video-00004",
      title: "New: Tiny Desk Concert",
      publishedAt: new Date(),
    });
    await run();
    expect(asked).toEqual([]);
  });

  test.each([
    [
      "description",
      () =>
        connection.db
          .update(videos)
          .set({ description: "New" })
          .where(eq(videos.id, ID)),
    ],
    [
      "title",
      () =>
        connection.db
          .update(videos)
          .set({ title: "New: Tiny Desk Concert" })
          .where(eq(videos.id, ID)),
    ],
    [
      "artist",
      () =>
        saveCorrection(connection.db, ID, {
          fields: { artistName: "Olivia" },
          accept: [],
          reject: [],
        }),
    ],
  ])("a new %s replaces the vibes", async (_name, change) => {
    await addConcerts([ID]);
    await run();
    await change();
    await run({ [ID]: [vibe("joyful")] });
    expect(asked).toEqual([ID, ID]);
    expect(await loadTags()).toEqual(["joyful/text/accepted"]);
  });

  test("--all asks again, and never changes what a person decided", async () => {
    await addConcerts([ID]);
    await run();
    await saveCorrection(connection.db, ID, {
      fields: {},
      accept: ["groovy"],
      reject: ["calm"],
    });
    await run({}, { all: true });
    expect(asked).toEqual([ID, ID]);
    expect(await loadTags()).toEqual([
      "calm/manual/rejected",
      "calm/text/accepted",
      "groovy/manual/accepted",
    ]);
  });

  test("tries a failed concert once more, and leaves it for the next run", async () => {
    await addConcerts([ID]);
    const { ok, report } = await run({ [ID]: "fail" });
    expect(ok).toBe(false);
    expect(report).toContain("overloaded");
    expect(asked).toEqual([ID, ID]);
    await run();
    expect(asked).toHaveLength(3);
    expect(await loadTags()).toEqual(["calm/text/accepted"]);
  });

  test("a concert that fails with --all is asked again by the next run", async () => {
    await addConcerts([ID]);
    await run();
    await run({ [ID]: "fail" }, { all: true });
    expect(await loadTags()).toEqual(["calm/text/accepted"]);
    await run({ [ID]: [vibe("joyful")] });
    expect(asked).toEqual([ID, ID, ID, ID]);
    expect(await loadTags()).toEqual(["joyful/text/accepted"]);
  });

  test("a run that stops after a failure with --all leaves the concert for the next run", async () => {
    await addConcerts([ID]);
    await run();
    beforeReply = async () => {
      if (asked.length === 3) throw new Error("stopped");
    };
    await expect(run({ [ID]: "fail" }, { all: true })).rejects.toThrow(
      "stopped",
    );
    beforeReply = async () => undefined;
    await run({ [ID]: [vibe("joyful")] });
    expect(asked).toEqual([ID, ID, ID, ID]);
    expect(await loadTags()).toEqual(["joyful/text/accepted"]);
  });

  test.each([
    { failed: 1, expected: true },
    { failed: 2, expected: false },
  ])(
    "$failed failures of 10 concerts give ok: $expected",
    async ({ failed, expected }) => {
      const ids = Array.from({ length: 10 }, (_, i) => `video-000${i + 10}`);
      await addConcerts(ids);
      const { ok } = await run(
        Object.fromEntries(ids.slice(0, failed).map((id) => [id, "fail"])),
      );
      expect(ok).toBe(expected);
    },
  );

  test("a concert that disappears during the run is not an error", async () => {
    await addConcerts([ID]);
    beforeReply = () => connection.db.delete(videos).where(eq(videos.id, ID));
    const { ok, report } = await run();
    expect(ok).toBe(true);
    expect(report).toContain("Saved 0 concerts");
    expect(await loadTags()).toEqual([]);
  });

  const storedKey = async () =>
    vibeKey((await loadVibeConcerts(connection.db))[0]!);

  test("uses the replies of an interrupted run, and does not pay again", async () => {
    await addConcerts([ID]);
    pending = [reply(await storedKey(), [vibe("dreamy")])];
    await run({}, { all: true });
    expect(asked).toEqual([]);
    expect(await loadTags()).toEqual(["dreamy/text/accepted"]);
  });

  test("asks again if the description changed during the interruption", async () => {
    await addConcerts([ID]);
    pending = [reply(await storedKey(), [vibe("dreamy")])];
    await connection.db
      .update(videos)
      .set({ description: "New" })
      .where(eq(videos.id, ID));
    await run();
    expect(asked).toEqual([ID]);
    expect(await loadTags()).toEqual(["calm/text/accepted"]);
  });

  test("asks again in the same run when a collected reply is an error", async () => {
    await addConcerts([ID]);
    await run();
    pending = [{ key: await storedKey(), error: "expired" }];
    await run({ [ID]: [vibe("joyful")] });
    expect(asked).toEqual([ID, ID]);
    expect(await loadTags()).toEqual(["joyful/text/accepted"]);
  });

  test("does not count a concert as saved and as failed", async () => {
    await addConcerts([ID]);
    pending = [reply(await storedKey(), [vibe("dreamy")])];
    await connection.db
      .update(videos)
      .set({ description: "New" })
      .where(eq(videos.id, ID));
    const { report } = await run({ [ID]: "fail" });
    expect(report).toContain(
      "Saved 0 concerts. 0 concerts have no vibe, and 1 failed.",
    );
  });

  test("a database error stops the run, and is not a failed concert", async () => {
    await addConcerts([ID]);
    // The hash is too long for its column, so that the database refuses to save.
    pending = [reply(`${ID}_${"x".repeat(41)}`, [vibe("calm")])];
    await expect(run()).rejects.toThrow();
    expect(asked).toEqual([]);
  });

  test("a dry run asks and saves nothing", async () => {
    await addConcerts([ID]);
    const { report } = await run({}, { write: false });
    expect(report).toContain("1 concerts need claude-haiku-5-5");
    expect(asked).toEqual([]);
    expect(await loadTags()).toEqual([]);
  });

  test("a scheduled run stops when there is too much work", async () => {
    await addConcerts(
      Array.from({ length: 21 }, (_, index) => `video-000${index + 10}`),
    );
    await expect(run({}, { scheduled: true })).rejects.toThrow("21 concerts");
    expect(asked).toEqual([]);
  });
});
