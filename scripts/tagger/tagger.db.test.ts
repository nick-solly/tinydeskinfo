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

import { concerts, concertTags, videos } from "../../src/server/db/schema.ts";
import type { Answer } from "./answer.ts";
import { TAGGING_MODEL } from "./config.ts";
import { importReview } from "./importReview.ts";
import type { ModelReply, ModelRequest } from "./model.ts";
import { fromKey, toKey } from "./requests.ts";
import { runTagger, type RunOptions } from "./run.ts";
import { isLocalDatabase } from "./safety.ts";
import type { Review } from "./score.ts";
import {
  connect,
  countTags,
  deleteTags,
  loadCandidates,
  requireConcert,
  saveCorrection,
} from "./store.ts";

// Never DATABASE_URL: on a developer's computer that is the production database.
const url = process.env.TEST_DATABASE_URL;
if (url && !isLocalDatabase(url)) {
  throw new Error("TEST_DATABASE_URL must be a local database");
}

const OPTIONS: RunOptions = {
  model: "claude-haiku-5-5",
  write: true,
  all: false,
  scheduled: false,
};

const ANSWER: Answer = {
  type: "desk",
  artist_name: null,
  performed_on: null,
  group_size: "small",
  instruments_complete: true,
  tags: [
    { tag: "cello", source: "text", evidence: "a cello" },
    { tag: "drums", source: "image", evidence: "still 1" },
  ],
};

function reply(
  key: string,
  answer: Partial<Answer> = {},
  model = "claude-haiku-5-5",
) {
  const text = JSON.stringify({ ...ANSWER, ...answer });
  return {
    key,
    message: {
      model,
      stop_reason: "end_turn",
      content: [{ type: "text", text }],
    },
  } as ModelReply;
}

/** The lines of one list in the report, with its title. */
function reportSection(report: string, title: string) {
  return report.split("\n\n").find((part) => part.startsWith(title)) ?? "";
}

describe.skipIf(!url)("tagger with a database", () => {
  let connection: ReturnType<typeof connect>;
  let asked: string[];
  let pending: ModelReply[];
  let brokenImages: string | null;
  let beforeReply: () => Promise<unknown>;

  beforeAll(async () => {
    connection = connect(url!);
    await migrate(connection.db, { migrationsFolder: "drizzle" });
  });
  afterAll(() => connection.close());
  beforeEach(async () => {
    asked = [];
    pending = [];
    brokenImages = null;
    beforeReply = async () => undefined;
    // eslint-disable-next-line drizzle/enforce-delete-with-where -- local test database
    await connection.db.delete(videos);
  });

  function addVideo(id: string, title: string, values = {}) {
    return connection.db.insert(videos).values({
      id,
      title,
      duration: 900,
      publishedAt: new Date("2025-01-02T12:00:00Z"),
      ...values,
    });
  }

  function run(
    answers: Record<string, Partial<Answer> | "fail">,
    options: Partial<RunOptions> = {},
  ) {
    async function* ask(_count: number, requests: AsyncIterable<ModelRequest>) {
      for await (const { key } of requests) {
        const { videoId } = fromKey(key);
        asked.push(videoId);
        await beforeReply();
        const answer = answers[videoId];
        if (answer === "fail") {
          yield { key, error: "overloaded" };
          continue;
        }
        yield reply(key, answer);
      }
    }
    return runTagger(
      {
        db: connection.db,
        fetchImages: async (videoId) => {
          if (videoId === brokenImages) throw new Error("no images");
          return [];
        },
        collectPending: async function* () {
          yield* pending;
        },
        ask,
      },
      { ...OPTIONS, ...options },
    );
  }

  const loadConcert = async (id: string) =>
    (
      await connection.db
        .select()
        .from(concerts)
        .where(eq(concerts.videoId, id))
    )[0];
  const loadTags = async (id: string) =>
    (
      await connection.db
        .select()
        .from(concertTags)
        .where(eq(concertTags.videoId, id))
    )
      .map(({ tag, source, status }) => `${tag}/${source}/${status}`)
      .sort();

  test("saves the type, artist and tags, and tags a video only once", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    expect(await loadConcert("video-00001")).toMatchObject({
      type: "desk",
      typeSource: "rule",
      artistName: "Olivia Dean",
      groupSize: "small",
    });
    expect(await loadTags("video-00001")).toEqual([
      "cello/text/accepted",
      "drums/image/accepted",
    ]);

    await run({});
    expect(asked).toEqual(["video-00001"]);
  });

  test("tags a video again when its description changes", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    await connection.db
      .update(videos)
      .set({ description: "New" })
      .where(eq(videos.id, "video-00001"));
    await run({ "video-00001": { tags: [] } });
    expect(asked).toHaveLength(2);
    expect(await loadTags("video-00001")).toEqual([]);
  });

  test("a later run replaces the genres that the model knows", async () => {
    const known = (tag: string): Partial<Answer> => ({
      tags: [{ tag, source: "knowledge", evidence: "a known artist" }],
    });
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({ "video-00001": known("rock") });
    await run({ "video-00001": known("rock") }, { all: true });
    expect(await loadTags("video-00001")).toEqual(["rock/knowledge/accepted"]);

    await run({ "video-00001": known("pop") }, { all: true });
    expect(await loadTags("video-00001")).toEqual(["pop/knowledge/accepted"]);

    await run(
      {
        "video-00001": { tags: [...ANSWER.tags, ...known("pop").tags!] },
      },
      { all: true },
    );
    await saveCorrection(connection.db, "video-00001", {
      fields: {},
      accept: ["jazz"],
      reject: [],
    });
    await deleteTags(connection.db, "knowledge");
    expect(await loadTags("video-00001")).toEqual([
      "cello/text/accepted",
      "drums/image/accepted",
      "jazz/manual/accepted",
    ]);
  });

  test("a later run and delete-knowledge-tags keep the vibes", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    await connection.db.insert(concertTags).values([
      { videoId: "video-00001", tag: "calm", source: "knowledge" },
      { videoId: "video-00001", tag: "tender", source: "text" },
    ]);
    await run(
      {
        "video-00001": {
          tags: [{ tag: "rock", source: "knowledge", evidence: "a rock band" }],
        },
      },
      { all: true },
    );
    expect(await countTags(connection.db, "knowledge")).toBe(1);
    await deleteTags(connection.db, "knowledge");
    expect(await loadTags("video-00001")).toEqual([
      "calm/knowledge/accepted",
      "tender/text/accepted",
    ]);
  });

  test("a later run keeps corrections and rejected tags", async () => {
    await addVideo("video-00001", "Moby: Tiny Desk Concert", { duration: 225 });
    await run({ "video-00001": { type: "clip" } });
    await saveCorrection(connection.db, "video-00001", {
      fields: {
        type: "desk",
        groupSize: "duo",
        artistName: "Moby Hall",
        performedOn: "2024-05-01",
      },
      accept: ["piano"],
      reject: ["drums"],
    });
    await run({ "video-00001": { type: "clip" } }, { all: true });
    expect(await loadConcert("video-00001")).toMatchObject({
      type: "desk",
      typeSource: "manual",
      groupSize: "duo",
      artistName: "Moby Hall",
      performedOn: "2024-05-01",
    });
    expect(await loadTags("video-00001")).toEqual([
      "cello/text/accepted",
      "drums/image/accepted",
      "drums/manual/rejected",
      "piano/manual/accepted",
    ]);
  });

  test("does not ask the model about talk shows or videos without tiny desk in the title", async () => {
    await addVideo(
      "video-00001",
      "Tiny Desk Contest Top Shelf 2026: Episode 5",
    );
    await addVideo("video-00002", "Tom Brosseau: Tiny House Concert", {
      description: "Like a Tiny Desk concert",
    });
    await addVideo("video-00003", "Nina Simone: A Short Story", {
      description: "Before a Tiny Desk concert",
      duration: 299,
    });
    const { report } = await run({});
    expect(asked).toEqual([]);
    expect((await loadConcert("video-00001"))?.type).toBe("talk");
    expect(await loadConcert("video-00002")).toBeUndefined();
    expect(report).toContain("video-00002 Tom Brosseau");
    expect(report).not.toContain("video-00003");
  });

  test("tries a failed video once more, reports it, and leaves it for the next run", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    const { ok, report } = await run({ "video-00001": "fail" });
    expect(asked).toHaveLength(2);
    expect(ok).toBe(false);
    expect(report).toContain("overloaded");
    expect(await loadConcert("video-00001")).toBeUndefined();
  });

  test("does not ask the model about a video that a person set to a hidden type", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    await saveCorrection(connection.db, "video-00001", {
      fields: { type: "clip" },
      accept: [],
      reject: [],
    });
    await run({});
    expect(asked).toHaveLength(1);
    expect((await loadConcert("video-00001"))?.type).toBe("clip");
  });

  test.each([
    [1, true],
    [2, false],
  ])("with %i of 10 videos failed, ok is %s", async (failed, expected) => {
    const answers: Record<string, "fail"> = {};
    for (let i = 10; i < 20; i++) {
      await addVideo(`video-000${i}`, "Artist: Tiny Desk Concert");
      if (i < 10 + failed) answers[`video-000${i}`] = "fail";
    }
    const { ok } = await run(answers);
    expect(ok).toBe(expected);
  });

  test("a failed image download stops only that video", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await addVideo("video-00002", "Laura Mvula: Tiny Desk Concert");
    brokenImages = "video-00001";
    const { report } = await run({});
    expect(asked).toEqual(["video-00002"]);
    expect(await loadConcert("video-00001")).toBeUndefined();
    expect(await loadConcert("video-00002")).toBeDefined();
    expect(report).toContain("no images");
  });

  test("asks again when a reply from an interrupted run is an error", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    pending = [{ key: "video-00001_hash", error: "expired" }];
    await run({ "video-00001": { tags: [] } });
    expect(asked).toHaveLength(2);
    expect(await loadTags("video-00001")).toEqual([]);
  });

  test("a database error stops the run, so that a batch is not lost", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    beforeReply = () =>
      connection.db.delete(videos).where(eq(videos.id, "video-00001"));
    await expect(run({})).rejects.toThrow();
    expect(asked).toHaveLength(1);
  });

  test("a dry run asks and saves nothing", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    const { report } = await run({}, { write: false });
    expect(asked).toEqual([]);
    expect(report).toContain("1 need claude-haiku-5-5");
    expect(await loadConcert("video-00001")).toBeUndefined();
  });

  test("a scheduled run stops when refresh has stopped", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert", {
      updatedAt: new Date("2025-01-02T12:00:00Z"),
    });
    await expect(run({}, { scheduled: true })).rejects.toThrow("refresh");
  });

  test("a scheduled run stops when there is too much work", async () => {
    for (let i = 10; i < 31; i++) {
      await addVideo(`video-000${i}`, "Artist: Tiny Desk Concert", {
        updatedAt: new Date(),
      });
    }
    await expect(run({}, { scheduled: true })).rejects.toThrow("21 videos");
    expect(asked).toEqual([]);
  });

  const correctType = (id: string) =>
    saveCorrection(connection.db, id, {
      fields: { type: "desk" },
      accept: [],
      reject: [],
    });
  const storedKey = async () =>
    toKey((await loadCandidates(connection.db))[0]!);

  test("tags a concert again after its type is corrected", async () => {
    await addVideo("video-00001", "Moby: Tiny Desk Concert", { duration: 225 });
    await run({ "video-00001": { type: "clip" } });
    await correctType("video-00001");
    await run({});
    expect(asked).toHaveLength(2);
    expect(await loadConcert("video-00001")).toMatchObject({
      type: "desk",
      typeSource: "manual",
      artistName: "Moby",
    });
    expect(await loadTags("video-00001")).toEqual([
      "cello/text/accepted",
      "drums/image/accepted",
    ]);

    await run({});
    expect(asked).toHaveLength(2);
  });

  test("keeps a correction made during the wait, and tags the video next time", async () => {
    await addVideo("video-00001", "Moby: Tiny Desk Concert", { duration: 225 });
    await run({ "video-00001": { type: "clip" } });
    beforeReply = () => correctType("video-00001");
    await run({ "video-00001": { type: "clip" } }, { all: true });
    expect(await loadConcert("video-00001")).toMatchObject({
      type: "desk",
      typeSource: "manual",
    });

    beforeReply = async () => undefined;
    await run({});
    expect(asked).toHaveLength(3);
    expect((await loadConcert("video-00001"))?.artistName).toBe("Moby");
    expect(await loadTags("video-00001")).toEqual([
      "cello/text/accepted",
      "drums/image/accepted",
    ]);
  });

  test("saves a reply from an interrupted run and does not ask again", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    pending = [reply(await storedKey())];
    await run({}, { all: true });
    expect(asked).toEqual([]);
    expect(await loadConcert("video-00001")).toBeDefined();
  });

  test("asks again in the same run when a collected reply saw an old description", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    pending = [reply(await storedKey())];
    await connection.db
      .update(videos)
      .set({ description: "New" })
      .where(eq(videos.id, "video-00001"));
    await run({});
    expect(asked).toEqual(["video-00001"]);

    pending = [];
    await run({});
    expect(asked).toHaveLength(1);
  });

  test("asks again when a collected reply is older than a type correction", async () => {
    await addVideo("video-00001", "Moby: Tiny Desk Concert", { duration: 225 });
    await run({ "video-00001": { type: "clip" } });
    const key = await storedKey();
    await correctType("video-00001");
    pending = [reply(key, { type: "clip", tags: [] })];
    await run({});
    expect(asked).toHaveLength(2);
    expect((await loadConcert("video-00001"))?.artistName).toBe("Moby");
    expect(await loadTags("video-00001")).toEqual([
      "cello/text/accepted",
      "drums/image/accepted",
    ]);

    pending = [];
    await run({});
    expect(asked).toHaveLength(2);
  });

  test("keeps the type from a title rule when the model gives a hidden type and no tags", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    const { ok, report } = await run({
      "video-00001": { type: "compilation", tags: [] },
    });
    expect(ok).toBe(true);
    expect(report).toContain("0 failed");
    expect(reportSection(report, "Concerts without a genre")).toContain(
      "Olivia Dean",
    );
    expect((await loadConcert("video-00001"))?.type).toBe("desk");

    await run({});
    expect(asked).toHaveLength(1);
  });

  test("saves the name of the model that gave the reply", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    pending = [reply(await storedKey(), {}, "claude-sonnet-5-6")];
    await run({});
    expect((await loadConcert("video-00001"))?.model).toBe("claude-sonnet-5-6");
  });

  test("lists earlier videos in a run by hand, but not in a scheduled run", async () => {
    const values = { updatedAt: new Date() };
    await addVideo("video-00001", "Moby: Tiny Desk Concert", {
      ...values,
      duration: 225,
    });
    await addVideo("video-00002", "Olivia Dean: Tiny Desk Concert", values);
    await addVideo("video-00003", "Laura Mvula: Tiny Desk Concert", values);
    await run({
      "video-00003": {
        tags: [{ tag: "jazz", source: "text", evidence: "jazz" }],
      },
    });
    await saveCorrection(connection.db, "video-00002", {
      fields: {},
      accept: ["pop"],
      reject: [],
    });
    await saveCorrection(connection.db, "video-00003", {
      fields: {},
      accept: [],
      reject: ["jazz"],
    });

    const { report } = await run({});
    expect(reportSection(report, "Types that the model decided")).toContain(
      "desk: Moby: Tiny Desk Concert",
    );
    const withoutGenre = reportSection(report, "Concerts without a genre");
    expect(withoutGenre).toContain("Laura Mvula");
    expect(withoutGenre).not.toContain("Olivia Dean");

    const scheduled = await run({}, { scheduled: true });
    expect(scheduled.report).not.toContain("Moby");
    expect(scheduled.report).not.toContain("Laura Mvula");
  });

  test("deleting a video deletes its concert and tags", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    await connection.db.delete(videos).where(eq(videos.id, "video-00001"));
    expect(await loadConcert("video-00001")).toBeUndefined();
    expect(await loadTags("video-00001")).toEqual([]);
  });

  test("image tags can be deleted alone", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await run({});
    await deleteTags(connection.db, "image");
    expect(await loadTags("video-00001")).toEqual(["cello/text/accepted"]);
  });

  test("a correction needs a concert row", async () => {
    await addVideo("video-00001", "Olivia Dean: Tiny Desk Concert");
    await expect(requireConcert(connection.db, "video-00001")).rejects.toThrow(
      "video-00001 has no concert row",
    );
    await run({});
    await expect(
      requireConcert(connection.db, "video-00001"),
    ).resolves.toBeDefined();
  });

  describe("importReview", () => {
    const ID = "video-00001";
    const REVIEW: Review = {
      [ID]: {
        verdicts: { cello: "right", drums: "wrong" },
        missing: ["piano"],
      },
    };
    const TAGS_AFTER_IMPORT = [
      "cello/manual/accepted",
      "cello/text/accepted",
      "drums/image/accepted",
      "drums/manual/rejected",
      "piano/manual/accepted",
    ];
    const importTrial = async (
      review = REVIEW,
      answers: Record<string, Answer> = { [ID]: ANSWER },
    ) =>
      importReview(
        connection.db,
        await loadCandidates(connection.db),
        { [TAGGING_MODEL]: answers },
        review,
      );
    beforeEach(async () => {
      await addVideo(ID, "Olivia Dean: Tiny Desk Concert");
    });

    test("saves a new concert from the trial answer, and the next run tags it again", async () => {
      expect(await importTrial()).toMatchObject({
        videos: 1,
        right: 2,
        wrong: 1,
        noAnswer: [],
      });
      expect(await loadConcert(ID)).toMatchObject({
        type: "desk",
        groupSize: "small",
        inputHash: "",
      });
      expect(await loadTags(ID)).toEqual(TAGS_AFTER_IMPORT);

      await run({});
      expect(asked).toEqual([ID]);
      expect(await loadTags(ID)).toEqual(TAGS_AFTER_IMPORT);
    });

    test("keeps the fields of a concert and adds the manual tags", async () => {
      await run({});
      const before = await loadConcert(ID);
      await importTrial(REVIEW, {
        [ID]: { ...ANSWER, group_size: "large", tags: [] },
      });
      expect(await loadConcert(ID)).toEqual(before);
      expect(await loadTags(ID)).toEqual(TAGS_AFTER_IMPORT);
    });

    test("skips and reports a video without a trial answer", async () => {
      expect(await importTrial(REVIEW, {})).toMatchObject({
        videos: 0,
        right: 0,
        wrong: 0,
        noAnswer: [ID],
      });
      expect(await loadConcert(ID)).toBeUndefined();
    });

    test("counts a reviewed video that is not in the sample", async () => {
      expect(await importTrial({ "video-00009": REVIEW[ID]! })).toMatchObject({
        videos: 0,
        notInSample: ["video-00009"],
      });
    });

    test("gives the same rows when it runs twice", async () => {
      await importTrial();
      const concert = await loadConcert(ID);
      await importTrial();
      expect(await loadConcert(ID)).toEqual(concert);
      expect(await loadTags(ID)).toEqual(TAGS_AFTER_IMPORT);
    });

    test("ignores a tag that is not in the vocabulary any more", async () => {
      expect(
        await importTrial({
          [ID]: {
            verdicts: { "gone-right": "right", "gone-wrong": "wrong" },
            missing: ["gone-missing"],
          },
        }),
      ).toMatchObject({ videos: 1, right: 0, wrong: 0 });
      expect(await loadTags(ID)).toEqual([
        "cello/text/accepted",
        "drums/image/accepted",
      ]);
    });
  });
});
